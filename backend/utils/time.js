// All day calculations are done on Indian calendar days (IST), not UTC.
const DAY = 24 * 60 * 60 * 1000;
const IST = 5.5 * 60 * 60 * 1000;

const dayNum = (d) => Math.floor((new Date(d).getTime() + IST) / DAY);
const dayStart = (n) => new Date(n * DAY - IST);
const todayKey = (d = new Date()) => new Date(new Date(d).getTime() + IST).toISOString().slice(0, 10);
// 'YYYY-MM-DD' -> day number
const ymdNum = (s) => Math.floor(Date.parse(s + 'T00:00:00Z') / DAY);

const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }) : '-';
const fmtDateTime = (d) => d ? new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
const isYmd = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

module.exports = { DAY, dayNum, dayStart, todayKey, ymdNum, fmtDate, fmtDateTime, isYmd };
