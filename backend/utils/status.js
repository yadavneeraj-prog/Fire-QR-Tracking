const { Equipment, Inspection } = require('../models');
const { getPlant } = require('./plant');
const { dayNum, dayStart, ymdNum, DAY } = require('./time');

/*
 * Inspection zones, counted in days from the latest of:
 *   QR generation (createdAt), return from refill (resetAt), last check.
 *   day 0..Y        green  - no notification
 *   day Y+1..R-1    yellow - in-app notification
 *   day R+          red    - pop-up + daily mail to Plant Head & EHS
 * Cylinders sent for refill are paused.
 */
function computeStatus(eq, agg, set, now = new Date()) {
  const Y = set.yellowAfter ?? 5, R = set.redAt ?? 10;
  const last = agg && agg.last, first = agg && agg.first;
  const base = [eq.createdAt, eq.resetAt, last && last.checkedAt].filter(Boolean).map((d) => new Date(d)).sort((a, b) => a - b).pop();
  const age = dayNum(now) - dayNum(base);
  const common = {
    yellowAfter: Y, redAt: R, age,
    lastCheckedAt: last ? last.checkedAt : null, lastResult: last ? last.result : null, lastBy: last ? last.checkedBy : null,
    neverChecked: !last,
    firstAfterDays: first ? dayNum(first.checkedAt) - dayNum(eq.createdAt) : null,
  };
  if (eq.alloc === 'refill') {
    return { ...common, zone: 'none', active: false, overdue: false, yellow: false, checkedInCycle: false, daysLeft: null, nextDue: null,
      label: eq.vacant ? 'At refill · place vacant' : 'Sent for refill', tone: eq.vacant ? 'ng' : 'due' };
  }
  const zone = age >= R ? 'red' : age > Y ? 'yellow' : 'green';
  let label, tone;
  if (zone === 'red') { label = `Red · Day ${age}`; tone = 'ng'; }
  else if (last && last.result === 'NG') { label = 'NG'; tone = 'ng'; }
  else if (zone === 'yellow') { label = `Yellow · Day ${age}`; tone = 'due'; }
  else if (!last) { label = 'Not checked yet'; tone = 'new'; }
  else { label = 'Green · OK'; tone = 'ok'; }
  return { ...common, zone, active: true, overdue: zone === 'red', yellow: zone === 'yellow', checkedInCycle: !!last && zone !== 'red',
    daysLeft: R - age, nextDue: dayStart(dayNum(base) + R), label, tone };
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
function dueInfo(eq, kind, now = new Date()) {
  const done = eq[kind + 'Done'], k = eq[kind + 'Int'];
  const next = k === 'custom' ? (eq[kind + 'Custom'] || null) : (done && k ? addInterval(done, k) : null);
  if (!next) return { last: done || '', interval: k || '', next: null, daysLeft: null };
  return { last: done || '', interval: k, next, daysLeft: ymdNum(next) - dayNum(now) };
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
  return { ...eq, status: computeStatus(eq, agg, set, now), refill: dueInfo(eq, 'refill', now), hpt: dueInfo(eq, 'hpt', now) };
}

async function plantStatuses(plantName, filter = {}) {
  const plant = await getPlant(plantName);
  const list = await Equipment.find({ plant: plantName, ...filter }).sort({ eqId: 1 }).lean();
  const map = await inspectionMap(plantName);
  const now = new Date();
  return { plant, set: plant.settings, items: list.map((eq) => decorate(eq, map[eq.eqId], plant.settings, now)) };
}

module.exports = { computeStatus, dueInfo, addInterval, inspectionMap, decorate, plantStatuses, DAY };
