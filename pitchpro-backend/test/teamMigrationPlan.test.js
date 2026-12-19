const test = require('node:test');
const assert = require('node:assert/strict');
const { planMembershipMigration } = require('../src/services/teamMigrationPlan');

test('plans one-team migration and preserves each user role and status', () => {
  const users = [{ _id: 'a', role: 'ADMIN', status: 'ACTIVE' }, { _id: 'b', role: 'PLAYER', status: 'LOCKED', playerId: 'p' }, { _id: 'c', role: 'PLAYER', status: 'DELETED' }];
  const plan = planMembershipMigration([{ _id: 't' }], users, ['p'], []);
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(plan.memberships.map((item) => [item.userId, item.role, item.status]), [['a', 'ADMIN', 'ACTIVE'], ['b', 'PLAYER', 'LOCKED']]);
});

test('blocks ambiguous teams, existing memberships and dangling player links', () => {
  const plan = planMembershipMigration([{ _id: 'a' }, { _id: 'b' }], [{ _id: 'u', role: 'PLAYER', status: 'ACTIVE', playerId: 'missing' }], [], [{ _id: 'm' }]);
  assert.ok(plan.errors.length >= 4);
  assert.deepEqual(plan.memberships, []);
});

test('blocks a missing active administrator and duplicate player links', () => {
  const plan = planMembershipMigration([{ _id: 't' }], [{ _id: 'a', role: 'ADMIN', status: 'LOCKED' }, { _id: 'b', role: 'PLAYER', status: 'ACTIVE', playerId: 'p' }, { _id: 'c', role: 'PLAYER', status: 'ACTIVE', playerId: 'p' }], ['p'], []);
  assert.equal(plan.errors.length, 2);
  assert.deepEqual(plan.memberships, []);
});
