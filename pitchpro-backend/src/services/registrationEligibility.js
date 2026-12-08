// Registration dates are calendar dates; match times are in the team's zone.
function registrationIsValidOn(registration, date, timezone = 'Asia/Ho_Chi_Minh') {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(date));
  const value = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  const day = `${value.year}-${value.month}-${value.day}`;
  const calendarDate = (v) => v ? new Date(v).toISOString().slice(0, 10) : null;
  const joined = calendarDate(registration.joinedOn), left = calendarDate(registration.leftOn);
  return (!joined || joined <= day) && (!left || left >= day);
}
module.exports = { registrationIsValidOn };
