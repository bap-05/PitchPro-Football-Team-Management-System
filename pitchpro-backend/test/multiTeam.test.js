const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(32).toString('hex');
const app = require('../src/app');
const { User, Team, Player, Match, Season, TrainingSession, Notification, NotificationJob, AuditLog, TacticTemplate } = require('../src/models');
const Membership = require('../src/models/TeamMembership');
const Invitation = require('../src/models/TeamInvitation');
const { processNotificationJobs } = require('../src/services/notificationQueue');

test('multi-team lifecycle through real authentication and mounted APIs', async (t) => {
  const dbName = `pitchpro_test_${crypto.randomBytes(8).toString('hex')}`;
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27180/?replicaSet=tenantTestRs', { dbName, serverSelectionTimeoutMS: 5000 });
  t.after(async () => { assert.match(mongoose.connection.name, /^pitchpro_test_[a-f0-9]{16}$/); await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });
  await Promise.all([Membership.init(), Invitation.init(), Notification.init(), User.init()]);
  const server = app.listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r));
  t.after(() => new Promise((r) => server.close(r)));
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const password = 'TestPassword12345';
  const hash = await User.hashPassword(password);
  const [a, b, shared] = await User.create(['a', 'b', 'shared'].map((name) => ({ email: `${name}@test.local`, fullName: `User ${name}`, passwordHash: hash, role: 'ADMIN', systemRole: name === 'shared' ? 'USER' : 'ADMIN' })));
  async function call(token, teamId, path, method = 'GET', body) {
    const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(teamId ? { 'X-Team-Id': String(teamId) } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  }
  const login = async (email) => (await call(null, null, '/auth/login', 'POST', { email, password })).data.accessToken;
  const ta = await login(a.email), tb = await login(b.email), ts = await login(shared.email);
  let A, B, pa, pb, sa, sb, ma, mb, trainingB;
  await t.test('create/select teams and reject forged or absent selection', async () => {
    let r = await call(ta, null, '/teams', 'POST', { name: 'Team Alpha' }); assert.equal(r.status, 201); A = r.data.team;
    r = await call(tb, null, '/teams', 'POST', { name: 'Team Beta' }); assert.equal(r.status, 201); B = r.data.team;
    assert.deepEqual((await call(ta, null, '/teams')).data.teams.map((x) => x._id), [A._id, B._id]);
    assert.equal((await call(ta, B._id, '/bootstrap')).status, 200);
    assert.equal((await call(ta, null, '/bootstrap')).status, 400);
    assert.equal((await call(null, A._id, '/bootstrap')).status, 401);
    assert.equal((await call(ta, A._id, '/bootstrap')).data.users.length, 1);
    assert.equal((await call(tb, B._id, '/bootstrap')).data.tactics.length, 1);
  });
  await t.test('create isolated seasons and players with the same shirt number', async () => {
    const season = { name: '2029', startDate: '2029-01-01', endDate: '2029-12-31' };
    sa = (await call(ta, A._id, '/admin/seasons', 'POST', season)).data.season;
    sb = (await call(tb, B._id, '/admin/seasons', 'POST', season)).data.season;
    const player = { fullName: 'Player Alpha', dob: '2000-01-01', primaryPosition: 'ST', preferredFoot: 'RIGHT', shirtNumber: 9 };
    let r = await call(ta, A._id, '/players', 'POST', { ...player, seasonId: sa._id }); assert.equal(r.status, 201); pa = r.data.player;
    r = await call(tb, B._id, '/players', 'POST', { ...player, fullName: 'Player Beta', seasonId: sb._id }); assert.equal(r.status, 201); pb = r.data.player;
    assert.equal((await call(ta, A._id, '/bootstrap')).data.players[0]._id, pa._id);
    assert.equal((await call(ta, A._id, `/players/${pb._id}`, 'PUT', { profileRevision: 0, profile: { fullName: 'Changed' } })).status, 404);
    assert.equal((await call(ta, A._id, `/players/${pb._id}/registrations`, 'POST', { seasonId: sa._id, shirtNumber: 8 })).status, 404);
    assert.equal((await call(ta, A._id, `/players?seasonId=${sb._id}`)).status, 404);
    assert.equal((await Player.findById(pb._id)).fullName, 'Player Beta');
  });
  await t.test('invitation requires consent; team membership cannot grant platform ADMIN', async () => {
    for (const [token, team, role, playerId] of [[ta, A, 'MANAGER', null], [tb, B, 'PLAYER', pb._id]]) {
      const r = await call(token, team._id, '/teams/members/invitations', 'POST', { email: shared.email, role, playerId }); assert.equal(r.status, 201);
      assert.equal((await call(ts, team._id, '/bootstrap')).status, 403);
    }
    const invites = (await call(ts, null, '/teams/invitations')).data.invitations;
    assert.equal(invites.length, 2);
    assert.equal((await call(ta, null, `/teams/invitations/${invites[0]._id}/respond`, 'POST', { action: 'accept' })).status, 404);
    for (const invite of invites) assert.equal((await call(ts, null, `/teams/invitations/${invite._id}/respond`, 'POST', { action: 'accept' })).status, 204);
    assert.equal((await call(ts, null, '/teams')).data.teams.length, 2);
    assert.equal((await call(ts, A._id, '/bootstrap')).data.currentUser.role, 'MANAGER');
    const playerView = (await call(ts, B._id, '/bootstrap')).data;
    assert.equal(playerView.currentUser.role, 'PLAYER'); assert.equal(playerView.users.length, 0); assert.equal(playerView.auditLogs.length, 0);
    assert.equal((await call(ts, A._id, '/admin/audit-logs')).status, 200);
    assert.equal((await call(ts, B._id, '/players', 'POST', {})).status, 403);
  });
  await t.test('foreign IDs cannot change matches, lineup, training, templates or seasons', async () => {
    const matchInput = { opponent: 'Rival', competition: 'Friendly', venue: 'Pitch', scheduledAt: '2029-02-01T10:00:00Z', expectedEndsAt: '2029-02-01T12:00:00Z', venueType: 'HOME', maxSubstitutes: 9, maxSubstitutions: 5, regulationMinutes: 90 };
    ma = (await call(ta, A._id, '/matches', 'POST', { ...matchInput, seasonId: sa._id })).data.match;
    mb = (await call(tb, B._id, '/matches', 'POST', { ...matchInput, seasonId: sb._id })).data.match;
    trainingB = (await call(tb, B._id, '/trainings', 'POST', { seasonId: sb._id, title: 'Beta training', startsAt: '2029-02-03T10:00:00Z', endsAt: '2029-02-03T12:00:00Z', venue: 'Beta pitch', participantIds: [pb._id] })).data.training;
    assert.equal((await call(ta, A._id, `/matches/${mb._id}/publish`, 'POST')).status, 404);
    assert.equal((await call(ta, A._id, `/matches/${mb._id}/lineup`)).status, 404);
    assert.equal((await call(ta, A._id, `/matches/${mb._id}/status`, 'POST', { status: 'CANCELLED', reason: 'Changed plan' })).status, 404);
    assert.equal((await call(ta, A._id, `/trainings/${trainingB._id}/status`, 'POST', { status: 'CANCELLED', reason: 'Changed plan' })).status, 409);
    assert.equal((await call(ta, A._id, `/admin/seasons/${sb._id}/status`, 'POST', { action: 'activate' })).status, 404);
    const tacticB = await TacticTemplate.findOne({ teamId: B._id });
    assert.equal((await call(ta, A._id, `/tactics/${tacticB._id}`, 'DELETE', { editRevision: 0 })).status, 404);
    assert.equal((await Match.findById(mb._id)).status, 'SCHEDULED');
    assert.equal((await TrainingSession.findById(trainingB._id)).status, 'DRAFT');
  });
  await t.test('queue, unread counts, cursor and read-all are isolated by team', async () => {
    assert.equal((await call(tb, B._id, `/matches/${mb._id}/publish`, 'POST')).status, 200);
    await processNotificationJobs(); await processNotificationJobs();
    let r = await call(ts, B._id, '/notifications'); assert.equal(r.data.notifications.length, 1); assert.equal(r.data.unreadCount, 1);
    const noticeB = r.data.notifications[0];
    assert.equal((await call(ts, A._id, '/notifications')).data.unreadCount, 0);
    assert.equal((await call(ts, A._id, `/notifications/${noticeB._id}/read`, 'PATCH')).status, 404);
    assert.equal((await call(ts, A._id, `/notifications?before=${noticeB._id}`)).status, 404);
    await call(ts, A._id, '/notifications/read-all', 'PATCH');
    assert.equal((await Notification.findById(noticeB._id)).readAt, null);
    assert.equal((await call(ts, B._id, `/notifications/${noticeB._id}/read`, 'PATCH')).status, 200);
    assert.equal((await call(ts, B._id, '/notifications')).data.unreadCount, 0);
    const foreignJob = await NotificationJob.create({ teamId: A._id, recipientIds: [b._id], type: 'TEST', entityType: 'MATCH', entityId: ma._id, title: 'Do not leak' });
    await processNotificationJobs(); assert.equal(await Notification.countDocuments({ deduplicationKey: `job:${foreignJob._id}` }), 0);
  });
  await t.test('members, logs, locks, removal and password resets never affect another team', async () => {
    let r = await call(ta, A._id, `/admin/users/${b._id}/toggle-lock`, 'POST', { membershipVersion: 0 }); assert.equal(r.status, 404);
    r = await call(ta, A._id, `/admin/users/${shared._id}/reset-password`, 'POST', { membershipVersion: 0 }); assert.equal(r.status, 409);
    r = await call(ta, A._id, `/admin/users/${a._id}`, 'DELETE', { membershipVersion: 0 }); assert.equal(r.status, 409);
    r = await call(ta, A._id, `/admin/users/${shared._id}/toggle-lock`, 'POST', { membershipVersion: 0 }); assert.equal(r.status, 200);
    assert.equal((await call(ts, A._id, '/bootstrap')).status, 403);
    assert.equal((await call(ts, B._id, '/bootstrap')).status, 200);
    r = await call(ta, A._id, `/admin/users/${shared._id}/toggle-lock`, 'POST', { membershipVersion: 0 }); assert.equal(r.status, 409);
    r = await call(ta, A._id, `/admin/users/${shared._id}/toggle-lock`, 'POST', { membershipVersion: 1 }); assert.equal(r.status, 200);
    r = await call(ta, A._id, `/admin/users/${shared._id}`, 'DELETE', { membershipVersion: 2 }); assert.equal(r.status, 204);
    assert.equal((await call(ts, A._id, '/bootstrap')).status, 403); assert.equal((await call(ts, B._id, '/bootstrap')).status, 200);
    assert.equal((await User.findById(shared._id)).status, 'ACTIVE');
    const logsA = (await call(ta, A._id, '/admin/audit-logs')).data.auditLogs;
    assert.ok(logsA.length); assert.ok(logsA.every((log) => log.teamId === A._id));
    assert.ok((await call(tb, B._id, '/bootstrap')).data.users.every((u) => [String(b._id), String(shared._id)].includes(u._id)));
    assert.equal(await AuditLog.countDocuments({ teamId: null }), 0);
  });
  await t.test('worker rechecks membership after queueing and skips locked recipient', async () => {
    const job = await NotificationJob.create({ teamId: B._id, recipientIds: [shared._id], type: 'TEST', entityType: 'MATCH', entityId: mb._id, title: 'Queued before lock' });
    assert.equal((await call(tb, B._id, `/admin/users/${shared._id}/toggle-lock`, 'POST', { membershipVersion: 0 })).status, 200);
    await processNotificationJobs(); assert.equal(await Notification.countDocuments({ deduplicationKey: `job:${job._id}` }), 0);
  });
});
