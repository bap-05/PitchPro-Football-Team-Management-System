// Utility helpers following PitchPro README rules (Section 1.3, 5.1, 5.3, 9.2)

export const POSITIONS = ['GK', 'CB', 'LB', 'RB', 'LWB', 'RWB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'];

export const POSITION_LABELS = {
  GK: 'Thủ môn',
  CB: 'Trung vệ',
  LB: 'Hậu vệ trái',
  RB: 'Hậu vệ phải',
  LWB: 'Hậu vệ biên trái',
  RWB: 'Hậu vệ biên phải',
  DM: 'Tiền vệ phòng ngự',
  CM: 'Tiền vệ trung tâm',
  AM: 'Tiền vệ tấn công',
  LW: 'Tiền đạo cánh trái',
  RW: 'Tiền đạo cánh phải',
  ST: 'Tiền đạo cắm',
};

export const FOOT_LABELS = {
  LEFT: 'Chân trái',
  RIGHT: 'Chân phải',
  BOTH: 'Hai chân',
};

export const MATCH_STATUS_META = {
  SCHEDULED: { label: 'Sắp diễn ra', tone: 'slate' },
  POSTPONED: { label: 'Tạm hoãn', tone: 'amber' },
  IN_PROGRESS: { label: 'Đang diễn ra', tone: 'emerald' },
  COMPLETED: { label: 'Đã kết thúc', tone: 'slate' },
  CANCELLED: { label: 'Đã hủy', tone: 'rose' },
};

export const TRAINING_STATUS_META = {
  DRAFT: { label: 'Bản nháp', tone: 'slate' },
  PUBLISHED: { label: 'Đã công bố', tone: 'emerald' },
  COMPLETED: { label: 'Hoàn tất', tone: 'slate' },
  CANCELLED: { label: 'Đã hủy', tone: 'rose' },
};

export const ATTENDANCE_META = {
  UNMARKED: { label: 'Chưa điểm danh', tone: 'slate' },
  PRESENT: { label: 'Có mặt', tone: 'emerald' },
  LATE: { label: 'Đi muộn', tone: 'amber' },
  EXCUSED: { label: 'Có phép', tone: 'sky' },
  ABSENT: { label: 'Vắng mặt', tone: 'rose' },
};

// Interpret a wall-clock date and time in the team's configured IANA timezone.
export function dateTimeInZone(date, time, timeZone = 'Asia/Ho_Chi_Minh') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return new Date(NaN);
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const desired = Date.UTC(year, month - 1, day, hour, minute);
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const wallTime = (timestamp) => { const p = Object.fromEntries(formatter.formatToParts(new Date(timestamp)).map(({ type, value }) => [type, value])); return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second)); };
  let result = desired;
  for (let i = 0; i < 3; i += 1) result += desired - wallTime(result);
  return wallTime(result) === desired ? new Date(result) : new Date(NaN);
}

// Format ISO timestamp to dd/MM/yyyy in team timezone (default Asia/Ho_Chi_Minh)
export function formatDate(dateInput, timeZone = 'Asia/Ho_Chi_Minh', isCalendarDate = false) {
  if (!dateInput) return '—';
  if (isCalendarDate && typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateInput)) {
    const [y, m, d] = dateInput.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(d);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.day}/${map.month}/${map.year}`;
}

export function formatTime24(dateInput, timeZone = 'Asia/Ho_Chi_Minh') {
  if (!dateInput) return '—';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

export function formatDateTime(dateInput, timeZone = 'Asia/Ho_Chi_Minh') {
  if (!dateInput) return '—';
  return `${formatDate(dateInput, timeZone)} ${formatTime24(dateInput, timeZone)}`;
}

// BR-22: Overlap when startA < endB && startB < endA (touching boundaries do NOT overlap)
export function hasTimeOverlap(startA, endA, startB, endB) {
  const a1 = new Date(startA).getTime();
  const a2 = new Date(endA).getTime();
  const b1 = new Date(startB).getTime();
  const b2 = new Date(endB).getTime();
  if ([a1, a2, b1, b2].some(Number.isNaN)) return false;
  return a1 < b2 && b1 < a2;
}

// Section 5.3: Format percentage with 1 decimal place, null -> "Chưa có dữ liệu"
export function formatPercent(numerator, denominator) {
  if (!denominator || denominator <= 0) return null;
  return `${((numerator / denominator) * 100).toFixed(1)}%`;
}

// Format elapsedSeconds as cumulative minute (BR-27)
export function formatMinute(elapsedSeconds) {
  if (elapsedSeconds == null) return "0'";
  return `${Math.ceil(elapsedSeconds / 60)}'`;
}

export function getInitials(fullName = '') {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export function cn(...classes) {
  return classes.filter(Boolean).join(' ');
}

