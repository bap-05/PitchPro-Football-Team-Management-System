import { Link } from 'react-router-dom';
import {
  Trophy,
  Target,
  CalendarDays,
  CheckCircle2,
  ArrowUpRight,
  Clock,
  MapPin,
  AlertCircle,
} from 'lucide-react';
import { usePitchPro } from '../context/contexts';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { Badge, ShirtBadge } from '../components/ui/Badge';
import { EmptyState, PlayerAvatar } from '../components/ui/Feedback';
import { formatDate, formatPercent, formatTime24 } from '../utils/format';

// FR-S05: Tie-rank same rank, sort alphabetically on tie
function buildLeaderboard(players, registrations, statsMap, seasonId, field) {
  const regMap = new Map(
    registrations.filter((r) => r.seasonId === seasonId).map((r) => [r.playerId, r])
  );

  const items = Object.values(statsMap)
    .filter((s) => s[field] > 0)
    .map((s) => {
      const player = players.find((p) => p._id === s.playerId);
      const reg = regMap.get(s.playerId);
      return {
        playerId: s.playerId,
        fullName: player?.fullName || 'Cầu thủ',
        avatarUrl: player?.avatarUrl || null,
        shirtNumber: reg?.shirtNumber ?? null,
        value: s[field],
      };
    })
    .sort((a, b) => {
      if (b.value !== a.value) return b.value - a.value;
      return a.fullName.localeCompare(b.fullName, 'vi');
    });

  let currentRank = 0;
  let lastVal = null;
  return items.slice(0, 6).map((item, idx) => {
    if (item.value !== lastVal) {
      currentRank = idx + 1;
      lastVal = item.value;
    }
    return { ...item, rank: currentRank };
  });
}

export function DashboardPage() {
  const {
    team,
    selectedSeason,
    selectedSeasonId,
    players,
    registrations,
    matches,
    trainings,
    seasonStats,
    isPlayer,
  } = usePitchPro();

  const {
    confirmedMatches,
    totalConfirmed,
    wins,
    draws,
    losses,
    goalsFor,
    goalsAgainst,
    playerStatsMap,
    attPresentLate,
    attTotalDenom,
  } = seasonStats;

  const winRate = formatPercent(wins, totalConfirmed);
  const attendanceRate = formatPercent(attPresentLate, attTotalDenom);

  const topScorers = buildLeaderboard(players, registrations, playerStatsMap, selectedSeasonId, 'goals');
  const topAssists = buildLeaderboard(players, registrations, playerStatsMap, selectedSeasonId, 'assists');

  const seasonMatches = matches.filter((m) => m.seasonId === selectedSeasonId);
  const upcomingMatches = seasonMatches
    .filter((m) => m.status === 'SCHEDULED' && (!isPlayer || m.publicationState === 'PUBLISHED'))
    .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));

  const reopenedMatches = seasonMatches.filter(
    (m) => m.status === 'COMPLETED' && m.resultState === 'DRAFT'
  );

  const upcomingTrainings = trainings
    .filter(
      (t) =>
        t.seasonId === selectedSeasonId &&
        t.status === 'PUBLISHED' &&
        new Date(t.startsAt) >= new Date('2026-12-01T00:00:00Z')
    )
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));

  const totalBar = totalConfirmed || 1;
  const winPct = (wins / totalBar) * 100;
  const drawPct = (draws / totalBar) * 100;
  const lossPct = (losses / totalBar) * 100;

  return (
    <div className="space-y-6">
      {/* Header & Active Filter Banner (FR-S04) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
              Tổng quan đội bóng
            </h1>
            <Badge tone={selectedSeason?.status === 'ACTIVE' ? 'emerald' : 'slate'}>
              {selectedSeason?.name}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Số liệu thống kê chỉ tổng hợp từ trận <span className="font-semibold">COMPLETED</span> đã xác nhận (<span className="font-mono">CONFIRMED</span>) • Múi giờ {team.timezone}
          </p>
        </div>

        <Link
          to="/matches"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300"
        >
          Xem toàn bộ lịch đấu
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {/* Notice for reopened matches excluded from stats */}
      {reopenedMatches.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Có <strong>{reopenedMatches.length}</strong> trận đã đá xong nhưng kết quả đang được điều chỉnh (<span className="font-mono">DRAFT</span>) nên tạm chưa tính vào bảng thống kê này (FR-M07).
          </span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Trận đã xác nhận
              </p>
              <p className="mt-1.5 font-mono text-3xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {totalConfirmed}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {wins} Thắng · {draws} Hòa · {losses} Thua
              </p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <Trophy className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Tỷ lệ thắng
              </p>
              <p className="mt-1.5 font-mono text-3xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {winRate ?? '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {winRate ? 'Trên tổng trận xác nhận' : 'Chưa có dữ liệu'}
              </p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Bàn thắng / Thua
              </p>
              <p className="mt-1.5 font-mono text-3xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {goalsFor} <span className="text-slate-400">:</span> {goalsAgainst}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Hiệu số: {goalsFor - goalsAgainst >= 0 ? `+${goalsFor - goalsAgainst}` : goalsFor - goalsAgainst}
              </p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <Target className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Chuyên cần tập luyện
              </p>
              <p className="mt-1.5 font-mono text-3xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {attendanceRate ?? '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {attendanceRate ? 'Buổi tập đã chốt (loại Có phép)' : 'Chưa có dữ liệu'}
              </p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <CalendarDays className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* W/D/L Breakdown & Upcoming Matches */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Phong độ & Tỷ lệ kết quả mùa giải</CardTitle>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {totalConfirmed} trận xác nhận
            </span>
          </CardHeader>
          <CardContent className="space-y-5">
            {totalConfirmed === 0 ? (
              <EmptyState
                icon={Trophy}
                title="Chưa có dữ liệu trận đấu xác nhận"
                description="Khi HLV xác nhận kết quả trận đấu COMPLETED, biểu đồ phong độ sẽ tự động cập nhật."
              />
            ) : (
              <>
                {/* Stacked horizontal bar */}
                <div className="space-y-2">
                  <div className="flex h-4 w-full overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
                    {wins > 0 && (
                      <div
                        style={{ width: `${winPct}%` }}
                        className="bg-emerald-500 transition-all"
                        title={`Thắng: ${wins}`}
                      />
                    )}
                    {draws > 0 && (
                      <div
                        style={{ width: `${drawPct}%` }}
                        className="bg-amber-400 transition-all"
                        title={`Hòa: ${draws}`}
                      />
                    )}
                    {losses > 0 && (
                      <div
                        style={{ width: `${lossPct}%` }}
                        className="bg-rose-500 transition-all"
                        title={`Thua: ${losses}`}
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-5 pt-1 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" aria-hidden="true" />
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        Thắng: <strong className="font-mono tabular-nums">{wins}</strong> ({formatPercent(wins, totalConfirmed)})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" aria-hidden="true" />
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        Hòa: <strong className="font-mono tabular-nums">{draws}</strong> ({formatPercent(draws, totalConfirmed)})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" aria-hidden="true" />
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        Thua: <strong className="font-mono tabular-nums">{losses}</strong> ({formatPercent(losses, totalConfirmed)})
                      </span>
                    </div>
                  </div>
                </div>

                {/* Recent Confirmed Results */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Kết quả các trận đã xác nhận
                  </p>
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                    {confirmedMatches.map((m) => {
                      const outcome =
                        m.scoreFor > m.scoreAgainst ? 'W' : m.scoreFor === m.scoreAgainst ? 'D' : 'L';
                      const tone = outcome === 'W' ? 'emerald' : outcome === 'D' ? 'amber' : 'rose';
                      return (
                        <Link
                          key={m._id}
                          to={`/matches/${m._id}`}
                          className="flex items-center justify-between gap-3 px-4 py-3 text-sm transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                              {team.name} vs {m.opponent}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {formatDate(m.scheduledAt, team.timezone)} · {m.competition}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono text-base font-bold text-slate-900 tabular-nums dark:text-slate-100">
                              {m.scoreFor} - {m.scoreAgainst}
                            </span>
                            <Badge tone={tone}>{outcome}</Badge>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Upcoming Activity */}
        <Card>
          <CardHeader>
            <CardTitle>Lịch hoạt động sắp tới</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {upcomingMatches.length === 0 && upcomingTrainings.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="Chưa có lịch sắp tới"
                description="Các trận đấu và buổi tập được công bố sẽ hiển thị tại đây."
              />
            ) : (
              <div className="space-y-3">
                {upcomingMatches.map((m) => (
                  <Link
                    key={m._id}
                    to={`/matches/${m._id}`}
                    className="block rounded-xl border border-slate-200 p-3.5 transition-colors hover:border-emerald-400 hover:bg-emerald-50/30 dark:border-slate-800 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/20"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="emerald">Trận đấu</Badge>
                      <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {formatDate(m.scheduledAt, team.timezone)} · {formatTime24(m.scheduledAt, team.timezone)}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                      vs {m.opponent}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{m.venue}</span>
                    </p>
                  </Link>
                ))}

                {upcomingTrainings.map((t) => (
                  <Link
                    key={t._id}
                    to="/trainings"
                    className="block rounded-xl border border-slate-200 p-3.5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="slate">Buổi tập</Badge>
                      <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {formatDate(t.startsAt, team.timezone)} · {formatTime24(t.startsAt, team.timezone)}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t.title}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{t.venue}</span>
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Leaderboards (Goals & Assists - accessible to all roles per Section 2.1 exception) */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <LeaderboardCard
          title="Top Ghi bàn"
          unit="Bàn thắng"
          rows={topScorers}
          emptyText="Chưa có dữ liệu ghi bàn được xác nhận trong mùa giải."
        />
        <LeaderboardCard
          title="Top Kiến tạo"
          unit="Kiến tạo"
          rows={topAssists}
          emptyText="Chưa có dữ liệu kiến tạo được xác nhận trong mùa giải."
        />
      </div>
    </div>
  );
}

function LeaderboardCard({ title, unit, rows, emptyText }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{unit}</span>
      </CardHeader>
      <CardContent className="p-0">
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState title="Chưa có dữ liệu" description={emptyText} />
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((row) => (
              <li key={row.playerId} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="w-5 font-mono text-xs font-bold text-slate-400 tabular-nums">
                    #{row.rank}
                  </span>
                  <PlayerAvatar src={row.avatarUrl} name={row.fullName} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {row.fullName}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  {row.shirtNumber != null && <ShirtBadge number={row.shirtNumber} size="sm" />}
                  <span className="min-w-7 text-right font-mono text-base font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                    {row.value}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

