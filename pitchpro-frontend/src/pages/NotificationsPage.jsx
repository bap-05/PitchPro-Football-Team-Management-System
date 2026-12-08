import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, ExternalLink } from 'lucide-react';
import { usePitchPro } from '../context/contexts';
import { Button } from '../components/ui/Button';
import { Card, CardContent } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/Feedback';
import { Modal } from '../components/ui/Modal';
import { formatDateTime } from '../utils/format';

export function NotificationsPage() {
  const {
    team,
    notifications,
    currentUser,
    markNotificationRead,
    markAllNotificationsRead,
    refreshNotificationTarget,
    unreadNotificationCount,
    notificationCursor,
    loadingNotifications,
    loadMoreNotifications,
  } = usePitchPro();
  const navigate = useNavigate();
  const [openingId, setOpeningId] = useState(null);
  const [trainingDetails, setTrainingDetails] = useState(null);

  const [filter, setFilter] = useState('ALL');

  const myNotis = useMemo(() => {
    return notifications
      .filter((n) => n.recipientId === currentUser?._id)
      .filter((n) => (filter === 'UNREAD' ? !n.readAt : true))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [notifications, currentUser?._id, filter]);

  const unreadCount = unreadNotificationCount;

  const getTargetLink = (noti) => {
    if (noti.entityType === 'MATCH') return `/matches/${noti.entityId}`;
    if (noti.entityType === 'TRAINING') return `/trainings?session=${encodeURIComponent(noti.entityId)}`;
    return '/';
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
            Thông báo cá nhân
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Bạn có <strong className="font-mono">{unreadCount}</strong> thông báo chưa đọc
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className={`rounded-md px-3 py-1.5 font-semibold cursor-pointer ${
                filter === 'ALL'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                  : 'text-slate-500'
              }`}
            >
              Tất cả
            </button>
            <button
              type="button"
              onClick={() => setFilter('UNREAD')}
              className={`rounded-md px-3 py-1.5 font-semibold cursor-pointer ${
                filter === 'UNREAD'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                  : 'text-slate-500'
              }`}
            >
              Chưa đọc ({unreadCount})
            </button>
          </div>

          {unreadCount > 0 && (
            <Button variant="secondary" size="sm" onClick={markAllNotificationsRead}>
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              Đọc tất cả
            </Button>
          )}
        </div>
      </div>

      {myNotis.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="Không có thông báo"
          description="Khi có lịch đấu, đội hình hoặc buổi tập mới được công bố, thông báo sẽ xuất hiện tại đây."
        />
      ) : (
        <div className="space-y-2.5">
          {myNotis.map((n) => {
            const isUnread = !n.readAt;
            return (
              <Card
                key={n._id}
                className={
                  isUnread
                    ? 'notification-card border-emerald-300 bg-emerald-50/30 dark:border-emerald-800/70 dark:bg-emerald-950/20'
                    : 'notification-card'
                }
              >
                <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {isUnread && <span className="notification-dot h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />}
                      <Badge tone="slate">{n.entityType}</Badge>
                      <span className="font-mono text-[11px] text-slate-400">
                        {formatDateTime(n.createdAt, team.timezone)}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{n.title}</p>
                    {n.content && (
                      <p className="text-xs text-slate-600 dark:text-slate-400">{n.content}</p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {isUnread && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => markNotificationRead(n._id)}
                      >
                        Đánh dấu đã đọc
                      </Button>
                    )}
                    <Link
                      to={getTargetLink(n)}
                      onClick={async (event) => { event.preventDefault(); if (openingId) return; setOpeningId(n._id); try { const target = await refreshNotificationTarget(n); if (target) { await markNotificationRead(n._id); if (target.training) setTrainingDetails(target.training); else navigate(getTargetLink(n)); } } finally { setOpeningId(null); } }}
                      aria-busy={openingId === n._id}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-emerald-400"
                    >
                      {openingId === n._id ? 'Đang tải...' : 'Xem chi tiết'}
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
      {notificationCursor && <div className="flex justify-center"><Button variant="secondary" onClick={loadMoreNotifications} loading={loadingNotifications}>Tải thêm thông báo</Button></div>}
      <Modal open={Boolean(trainingDetails)} onClose={() => setTrainingDetails(null)} title="Thông tin buổi tập">
        {trainingDetails && <div className="space-y-2 text-sm text-slate-700 dark:text-slate-300"><p className="font-semibold">{trainingDetails.title}</p><p>Thời gian: {formatDateTime(trainingDetails.startsAt, team.timezone)} – {formatDateTime(trainingDetails.endsAt, team.timezone)}</p><p>Địa điểm: {trainingDetails.venue}</p><p>Trạng thái: {trainingDetails.status === 'CANCELLED' ? 'Đã hủy' : 'Đã cập nhật danh sách tham gia'}</p></div>}
      </Modal>
    </div>
  );
}

