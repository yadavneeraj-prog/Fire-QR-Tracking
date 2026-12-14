const { Equipment, Inspection } = require('../models');
const { getPlant } = require('./plant');
const { dayNum, dayStart, ymdNum, DAY } = require('./time');

/*
 * MONTHLY inspection cycle (Indian calendar).
 * Every extinguisher must be checked once in each calendar month.
 *   - On the 1st of the month every item that was checked last month starts again:
 *       day 1..Y          green   (Y = 5 by default)
 *       day Y+1..R-1      yellow  (in-app notification)
 *       day R onwards     red     (pop-up + one mail) - stays red until it is checked
 *   - Checked this month  -> green "Done this month" until the next 1st.
 *   - NOT checked in an earlier month -> red straight away on the 1st,
 *     showing "Pending N days" (counted from the month it was first missed).
 *   - A new / returned-from-refill item starts its first cycle on the day it was created / returned.
 *     If that first cycle is shorter than R days (made late in the month), it rolls into the next month.
 *   - Items at refill are paused.
 */
const ymd = (dn) => new Date(dn * DAY).toISOString().slice(0, 10);
const monthStart = (dn) => { const d = new Date(dn * DAY); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / DAY; };
const nextMonthStart = (dn) => { const d = new Date(dn * DAY); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / DAY; };

function computeStatus(eq, agg, set, now = new Date()) {
  const Y = set.yellowAfter ?? 5, R = set.redAt ?? 10;
  const today = dayNum(now), M = monthStart(today);
  const last = agg && agg.last, first = agg && agg.first;
  const origin = Math.max(...[eq.createdAt, eq.resetAt].filter(Boolean).map((d) => dayNum(d)), -Infinity);
  // a check made before the item came back from refill does not count for the new cycle
  const lastDay = last && dayNum(last.checkedAt) >= origin ? dayNum(last.checkedAt) : null;
  const common = {
    yellowAfter: Y, redAt: R,
    lastCheckedAt: last ? last.checkedAt : null, lastResult: last ? last.result : null, lastBy: last ? last.checkedBy : null,
    neverChecked: !last,
    firstAfterDays: first ? dayNum(first.checkedAt) - dayNum(eq.createdAt) : null,
  };
  if (eq.alloc === 'refill') {
    return { ...common, zone: 'none', active: false, overdue: false, yellow: false, checkedInCycle: false, done: false, carry: false,
      age: 0, day: 0, daysLeft: null, nextDue: null, pendingSince: null, baseDay: null,
      label: eq.vacant ? 'At refill · place vacant' : 'Sent for refill', tone: eq.vacant ? 'ng' : 'due' };
  }

  // Checked this month -> done until the next 1st
  if (lastDay != null && lastDay >= M) {
    const nm = nextMonthStart(today);
    const ng = last.result === 'NG';
    return { ...common, zone: 'green', active: true, overdue: false, yellow: false, checkedInCycle: true, done: true, carry: false,
      age: 0, day: 0, daysLeft: nm - today, nextDue: dayStart(nm), pendingSince: null, baseDay: nm,
      label: ng ? 'NG (checked this month)' : 'Done this month', tone: ng ? 'ng' : 'ok' };
  }

  // First cycle still open: the month after the last check, or the creation / return day
  let S = lastDay != null ? Math.max(nextMonthStart(lastDay), origin) : origin;
  while (S < M && nextMonthStart(S) - S < R) S = nextMonthStart(S);   // too short to count -> roll over
  // Created / returned late in this month: the first full check cycle is next month
  if (S >= M && nextMonthStart(today) - S < R) {
    const nm = nextMonthStart(today);
    return { ...common, zone: 'green', active: true, overdue: false, yellow: false, checkedInCycle: false, done: false, carry: false,
      age: today - S, day: today - S + 1, daysLeft: nm + R - 1 - today, nextDue: dayStart(nm + R - 1), pendingSince: null, baseDay: nm,
      label: `New · check by ${ymd(nm + R - 1).slice(8)}/${ymd(nm).slice(5, 7)}`, tone: 'new' };
  }
  const carry = S < M;                     // missed in an earlier month
  const cycleStart = carry ? S : Math.max(S, M);
  const age = today - cycleStart;          // days since this cycle started
  const day = age + 1;                     // 1 = first day of the cycle
  const zone = carry || day >= R ? 'red' : day > Y ? 'yellow' : 'green';
  let label, tone;
  if (zone === 'red') { label = `Pending ${day} days`; tone = 'ng'; }
  else if (zone === 'yellow') { label = `Yellow · Day ${day}`; tone = 'due'; }
  else { label = lastDay == null && !last ? `Not checked yet · Day ${day}` : `Due this month · Day ${day}`; tone = 'new'; }
  return { ...common, zone, active: true, overdue: zone === 'red', yellow: zone === 'yellow', checkedInCycle: false, done: false, carry,
    age, day, daysLeft: carry ? 0 : R - day, nextDue: dayStart(cycleStart + R - 1), pendingSince: ymd(cycleStart), baseDay: cycleStart,
    monthKey: ymd(M).slice(0, 7), label, tone };
}

// Refill / HPT next due date from last date + interval (or a picked date)
function addInterval(ymd, k) {
  const m = String(k || '').match(/^(\d+)([dmy])$/);
  if (!m) return null;
  const d = new Date(ymd + 'T00:00:00Z'), n = Number(m[1]);
  if (m[2] === 'd') d.setUTCDate(d.getUTCDate() + n);
  else if (m[2] === 'm') d.setUTCMonth(d.getUTCMonth() + n);
  else d.setUTCFullYear(d.getUTCFullYear() + n);
  return d.toISOString().slice(0, 10);
}
/*
 * Default refill / HPT interval by type (used when the item has no interval of its own).
 * Built-in: ABC / DCP 5 years, CO2 5 years, Foam / AFFF 3 years. Each plant can change them.
 */
const BUILTIN_IV = [[/CO2|CARBON/i, '5y'], [/FOAM|AFFF/i, '3y'], [/ABC|DCP|POWDER|BC\b/i, '5y']];
// Fixed groups always shown in "Defaults by type", even if the plant has no such type yet
const GROUPS = [['ABC', /ABC|DCP|POWDER|BC\b/i], ['CO2', /CO2|CARBON/i], ['Foam', /FOAM|AFFF/i]];
function typeDefault(type, kind, set) {
  const rows = (set && set.typeIntervals) || [];
  const exact = rows.find((r) => r.type === type);           // a row for this exact type
  if (exact && exact[kind]) return exact[kind];
  const g = GROUPS.find(([, re]) => re.test(String(type || '')));  // else its group row (ABC / CO2 / Foam)
  const grp = g && rows.find((r) => r.type === g[0]);
  if (grp && grp[kind]) return grp[kind];
  const hit = BUILTIN_IV.find(([re]) => re.test(String(type || '')));
  return hit ? hit[1] : '';
}
function dueInfo(eq, kind, now = new Date(), set) {
  const done = eq[kind + 'Done'], own = eq[kind + 'Int'];
  const k = own || typeDefault(eq.type, kind, set);
  const next = k === 'custom' ? (eq[kind + 'Custom'] || null) : (done && k ? addInterval(done, k) : null);
  const fromType = !own && !!k;
  if (!next) return { last: done || '', interval: k || '', fromType, next: null, daysLeft: null };
  return { last: done || '', interval: k, fromType, next, daysLeft: ymdNum(next) - dayNum(now) };
}

async function inspectionMap(plant, eqIds) {
  const match = { plant };
  if (eqIds) match.eqId = { $in: eqIds };
  const rows = await Inspection.aggregate([
    { $match: match },
    { $project: { photo: 0 } },
    { $sort: { checkedAt: 1 } },
    { $group: { _id: '$eqId', first: { $first: '$$ROOT' }, last: { $last: '$$ROOT' } } },
  ]);
  return Object.fromEntries(rows.map((r) => [r._id, r]));
}

function decorate(eq, agg, set, now) {
  return { ...eq, status: computeStatus(eq, agg, set, now), refill: dueInfo(eq, 'refill', now, set), hpt: dueInfo(eq, 'hpt', now, set) };
}

async function plantStatuses(plantName, filter = {}) {
  const plant = await getPlant(plantName);
  const list = await Equipment.find({ plant: plantName, ...filter }).sort({ eqId: 1 }).lean();
  const map = await inspectionMap(plantName);
  const now = new Date();
  const st = plant.settings;
  // only what the screens need - never the panel password hash or recipient emails
  const set = { yellowAfter: st.yellowAfter, redAt: st.redAt, typeIntervals: st.typeIntervals || [] };
  return { plant, set, items: list.map((eq) => decorate(eq, map[eq.eqId], st, now)) };
}

module.exports = { computeStatus, dueInfo, typeDefault, GROUPS, addInterval, inspectionMap, decorate, plantStatuses, DAY };
