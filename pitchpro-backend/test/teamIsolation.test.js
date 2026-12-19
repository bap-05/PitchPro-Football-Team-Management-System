const test = require('node:test');
const assert = require('node:assert/strict');
const { requireTeamMembership } = require('../src/middleware/teamIsolation');

function response() { return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } }; }

test('missing and malformed team headers are rejected before querying membership', async () => {
  const guard = requireTeamMembership({ findOne: () => { throw new Error('Must not query'); } });
  for (const value of [undefined, '', 'invalid']) {
    const res = response(); let called = false;
    await guard({ get: () => value, user: { _id: 'user' } }, res, () => { called = true; });
    assert.equal(called, false); assert.equal(res.statusCode, 400);
  }
});

test('a team header does not grant access without active membership', async () => {
  const teamId = '507f1f77bcf86cd799439011';
  let query;
  const guard = requireTeamMembership({ findOne: (value) => { query = value; return { lean: async () => null }; } });
  const res = response(); let called = false;
  await guard({ get: () => teamId, user: { _id: 'user' } }, res, () => { called = true; });
  assert.deepEqual(query, { teamId, userId: 'user', status: 'ACTIVE' });
  assert.equal(called, false); assert.equal(res.statusCode, 403);
});

test('valid membership provides the verified team context', async () => {
  const teamId = '507f1f77bcf86cd799439011';
  const member = { teamId, role: 'MANAGER' };
  const req = { get: () => teamId, user: { _id: 'user', role: 'ADMIN' } }; let called = false;
  await requireTeamMembership({ findOne: () => ({ lean: async () => member }) })(req, response(), () => { called = true; });
  assert.equal(called, true); assert.equal(req.teamId, teamId); assert.equal(req.teamMembership.role, 'MANAGER'); assert.equal(req.user.role, 'MANAGER');
});
