const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

test('team wall time is converted using the configured zone', async () => {
  const file = path.resolve(__dirname, '../../pitchpro-frontend/src/utils/format.js');
  const { dateTimeInZone } = await import(pathToFileURL(file).href);
  assert.equal(dateTimeInZone('2029-02-04', '17:00', 'Asia/Ho_Chi_Minh').toISOString(), '2029-02-04T10:00:00.000Z');
  assert.equal(dateTimeInZone('2029-02-04', '17:00', 'UTC').toISOString(), '2029-02-04T17:00:00.000Z');
  assert.equal(Number.isNaN(+dateTimeInZone('2029-03-11', '02:30', 'America/New_York')), true);
});
