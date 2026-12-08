const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

test('older confirmed lineups count missing appearances and preserve historical shirt numbers', async () => {
  const { missingLineupAppearances, lineupSnapshotPlayers } = await import(pathToFileURL(path.resolve(__dirname, '../../pitchpro-frontend/src/utils/matchHistory.js')).href);
  const lineup = { matchId: 'match1', status: 'PUBLISHED', starters: [{ playerId: 'p1', shirtNumber: 8, position: 'CM' }, { playerId: 'p2', shirtNumber: 9, position: 'ST' }], substitutes: [{ playerId: 'p3', shirtNumber: 10, position: 'CM' }] };
  const events = [{ matchId: 'match1', side: 'TEAM', eventType: 'SUBSTITUTION', playerInId: 'p3' }];
  const missing = missingLineupAppearances([lineup], events, new Set(['match1']), new Set(['match1:p2']));
  assert.deepEqual(missing, [{ playerId: 'p1', started: true }, { playerId: 'p3', started: false }]);
  assert.deepEqual(missingLineupAppearances([lineup], events, new Set(), new Set()), []);
  const display = lineupSnapshotPlayers(lineup, [{ _id: 'p1', fullName: 'Cầu thủ cũ', shirtNumber: 42, archivedAt: '2026-01-01' }]);
  assert.equal(display[0].fullName, 'Cầu thủ cũ');
  assert.equal(display[0].shirtNumber, 8);
  assert.equal(display[2].shirtNumber, 10);
});
