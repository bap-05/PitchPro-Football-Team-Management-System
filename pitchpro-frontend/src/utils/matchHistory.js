// Historical results may predate the creation of a stats record for every player.
export function missingLineupAppearances(lineups, events, confirmedIds, recordedAppearances) {
  const missing = [];
  for (const lineup of lineups) {
    if (!confirmedIds.has(lineup.matchId) || lineup.status !== 'PUBLISHED') continue;
    const starters = new Set(lineup.starters.map((member) => member.playerId));
    const played = new Set(starters);
    for (const event of events) if (event.matchId === lineup.matchId && event.side === 'TEAM' && event.eventType === 'SUBSTITUTION' && event.playerInId) played.add(event.playerInId);
    for (const playerId of played) if (!recordedAppearances.has(`${lineup.matchId}:${playerId}`)) missing.push({ playerId, started: starters.has(playerId) });
  }
  return missing;
}

export function lineupSnapshotPlayers(lineup, players) {
  const known = new Map(players.map((player) => [player._id, player]));
  return [...lineup.starters, ...lineup.substitutes].map((member) => ({
    ...known.get(member.playerId), _id: member.playerId,
    fullName: known.get(member.playerId)?.fullName || 'Cầu thủ',
    shirtNumber: member.shirtNumber, primaryPosition: member.position, eligible: true,
  }));
}
