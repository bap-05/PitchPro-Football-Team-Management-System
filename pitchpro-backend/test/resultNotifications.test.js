const TeamMembership = require('../src/models/TeamMembership');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
require('dotenv').config({ quiet: true });
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(32).toString('hex');
const app = require('../src/app');
const { User, Team, Season, Match } = require('../src/models');

test('completed draft results produce one personal reminder and reopening makes it unread again', async (t) => {
  const dbName = `pitchpro_test_${crypto.randomBytes(8).toString('hex')}`;
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/pitchpro', { dbName, serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    if (!/^pitchpro_test_[a-f0-9]{16}$/.test(mongoose.connection.name)) throw new Error('Unsafe test database name');
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const password = 'initialPassword123';
  const hash = await User.hashPassword(password);
  await User.create([{ email: 'admin@test.local', passwordHash: hash, role: 'ADMIN', systemRole: 'ADMIN' }, { email: 'player@test.local', passwordHash: hash, role: 'PLAYER' }]);
  async function login(email) {
    const response = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    assert.equal(response.status, 200);
    return { Authorization: `Bearer ${(await response.json()).accessToken}`, 'Content-Type': 'application/json' };
  }
  const admin = await login('admin@test.local');
  const player = await login('player@test.local');
  const team = await Team.create({ name: 'Test FC', tenantSchemaVersion: 1 });
  for (const user of await User.find()) await TeamMembership.create({ teamId: team._id, userId: user._id, role: user.role });
  admin['X-Team-Id'] = String(team._id); player['X-Team-Id'] = String(team._id);
  const season = await Season.create({ teamId: team._id, name: 'Test season', startDate: new Date('2026-01-01'), endDate: new Date('2026-12-31'), status: 'ACTIVE' });
  const match = await Match.create({ teamId: team._id, seasonId: season._id, opponent: 'Test opponent', competition: 'Friendly', scheduledAt: new Date(), venue: 'Test field', status: 'COMPLETED', resultState: 'DRAFT' });
  async function notifications(headers) {
    const response = await fetch(`${base}/notifications`, { headers });
    assert.equal(response.status, 200);
    return response.json();
  }
  let result = await notifications(admin);
  assert.equal(result.unreadCount, 1);
  assert.equal(result.notifications[0].type, 'MATCH_RESULT_DRAFT');
  assert.equal(String(result.notifications[0].entityId), String(match._id));
  const id = result.notifications[0]._id;
  assert.equal((await notifications(player)).unreadCount, 0);
  assert.equal((await fetch(`${base}/notifications/${id}/read`, { method: 'PATCH', headers: admin })).status, 200);
  result = await notifications(admin);
  assert.equal(result.unreadCount, 0);
  assert.equal(result.notifications.length, 1);
  await Match.updateOne({ _id: match._id }, { $set: { resultState: 'CONFIRMED' } });
  const reopen = await fetch(`${base}/matches/${match._id}/result/reopen`, { method: 'POST', headers: admin, body: JSON.stringify({ reason: 'Correction needed' }) });
  assert.equal(reopen.status, 200);
  result = await notifications(admin);
  assert.equal(result.unreadCount, 1);
  assert.equal(result.notifications.length, 1);
  assert.equal(result.notifications[0]._id, id);
});
