const { test } = require('node:test');
const assert = require('node:assert/strict');
const { registrationIsValidOn } = require('../src/services/registrationEligibility');

test('registration dates include both boundary days in the team timezone', () => {
  const registration = { joinedOn: new Date('2026-12-10T00:00:00Z'), leftOn: new Date('2026-12-12T00:00:00Z') };
  assert.equal(registrationIsValidOn(registration, '2026-12-09T16:59:00Z', 'Asia/Ho_Chi_Minh'), false);
  assert.equal(registrationIsValidOn(registration, '2026-12-09T17:00:00Z', 'Asia/Ho_Chi_Minh'), true);
  assert.equal(registrationIsValidOn(registration, '2026-12-12T16:59:00Z', 'Asia/Ho_Chi_Minh'), true);
  assert.equal(registrationIsValidOn(registration, '2026-12-12T17:00:00Z', 'Asia/Ho_Chi_Minh'), false);
  assert.equal(registrationIsValidOn(registration, '2026-12-09T17:00:00Z', 'UTC'), false);
});
