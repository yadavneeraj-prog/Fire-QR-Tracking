// Equipment register. IDs contain "/" (AMB/U1/ABC/10/002), so single items are addressed with ?id= or { id }.
const router = require('express').Router();
const { Equipment, QrLog, Inspection } = require('../models');
const { getPlant, ensureMasters, nextEquipmentId } = require('../utils/plant');
const { plantStatuses, inspectionMap, decorate, typeDefault } = require('../utils/status');
const { isYmd, todayKey } = require('../utils/time');

const REASONS = ['Tag damaged', 'Tag faded / unreadable', 'Tag lost', 'Equipment relocated', 'Other'];
const INTERVALS = ['', '10d', '15d', '1m', '3m', '6m', '1y', '3y', '5y', 'custom'];

// Reads and checks the editable fields of the register form
async function readBody(plantName, b, isNew) {
  const d = {
    type: String(b.type || ''), cap: String(b.cap || ''), shop: String(b.shop || ''), location: String(b.location || ''),
  };
  if (['use', 'spare', 'refill'].includes(b.alloc)) d.alloc = b.alloc;
  if (isNew && d.alloc === 'refill') d.alloc = 'use';
  for (const k of ['refill', 'hpt']) {
    const done = String(b[k + 'Done'] || ''), iv = String(b[k + 'Int'] || ''), cu = String(b[k + 'Custom'] || '');
    if (done && !isYmd(done)) return { err: `Invalid ${k} date.` };
    if (!INTERVALS.includes(iv)) return { err: `Invalid ${k} interval.` };
    if (iv === 'custom' && !isYmd(cu)) return { err: `Pick the next ${k === 'hpt' ? 'HPT' : 'refill'} date.` };
    Object.assign(d, { [k + 'Done']: done, [k + 'Int']: iv, [k + 'Custom']: iv === 'custom' ? cu : '' });
  }
  const p = await getPlant(plantName);
  if (!p.types.includes(d.type)) return { err: 'Select a valid type.' };
  if (!p.caps.includes(d.cap)) return { err: 'Select a valid capacity.' };
  if (!p.shops.includes(d.shop)) return { err: 'Select a valid shop.' };
  if (!p.locations.some((l) => l.shop === d.shop && l.name === d.location)) return { err: 'Select a valid location.' };
  return { d };
}

const find = (req, id) => Equipment.findOne({ eqId: String(id || ''), plant: req.user.plant });

// List with status. Optional ?shop=&type=&alloc=
router.get('/', async (req, res) => {
  const filter = {};
  for (const k of ['shop', 'type', 'alloc']) if (req.query[k]) filter[k] = String(req.query[k]);
  const { items, set } = await plantStatuses(req.user.plant, filter);
  res.json({ set, items, total: await Equipment.countDocuments({ plant: req.user.plant }) });
});

// One item (after scanning a QR): /api/equipment/item?id=AMB/U1/ABC/10/002
router.get('/item', async (req, res) => {
  const id = String(req.query.id || '').trim().toUpperCase();
  const eq = await Equipment.findOne({ eqId: id }).lean();
  if (!eq) return res.status(404).json({ message: `No equipment "${id}" is registered.` });
  if (eq.plant !== req.user.plant) return res.status(403).json({ message: `${id} belongs to ${eq.plant}, not your plant.` });
  const p = await getPlant(req.user.plant);
  const map = await inspectionMap(eq.plant, [id]);
  res.json(decorate(eq, map[id], p.settings, new Date()));
});

// Register -> new ID + QR, the check timer starts now
router.post('/', async (req, res) => {
  const { d, err } = await readBody(req.user.plant, req.body, true);
  if (err) return res.status(400).json({ message: err });
  const eqId = await nextEquipmentId(req.user.plant, d.type, d.cap);
  const eq = await Equipment.create({ eqId, plant: req.user.plant, ...d, createdBy: req.user.name });
  await QrLog.create({ eqId, plant: req.user.plant, action: 'Printed', reason: 'New registration', by: req.user.name });
  res.status(201).json(eq);
});

router.put('/', async (req, res) => {
  const eq = await find(req, req.body.id);
  if (!eq) return res.status(404).json({ message: 'Equipment not found.' });
  const { d, err } = await readBody(req.user.plant, req.body, false);
  if (err) return res.status(400).json({ message: err });
  Object.assign(eq, d);
  if (eq.alloc !== 'refill') eq.vacant = false;
  await eq.save();
  res.json(eq);
});

// Delete keeps inspection history for audit
router.delete('/', async (req, res) => {
  const eq = await Equipment.findOneAndDelete({ eqId: String(req.query.id || ''), plant: req.user.plant });
  if (!eq) return res.status(404).json({ message: 'Equipment not found.' });
  await QrLog.create({ eqId: eq.eqId, plant: eq.plant, action: 'Deleted', reason: 'Removed from register', by: req.user.name });
  res.json({ ok: true });
});

// Reprint needs a reason
router.post('/reprint', async (req, res) => {
  const reason = String(req.body.reason || ''), remarks = String(req.body.remarks || '').trim();
  if (!REASONS.includes(reason)) return res.status(400).json({ message: 'Select a reason.' });
  if (reason === 'Other' && !remarks) return res.status(400).json({ message: 'Write the reason in remarks.' });
  const eq = await Equipment.findOneAndUpdate({ eqId: String(req.body.id || ''), plant: req.user.plant }, { $inc: { prints: 1 } }, { returnDocument: 'after' });
  if (!eq) return res.status(404).json({ message: 'Equipment not found.' });
  await QrLog.create({ eqId: eq.eqId, plant: eq.plant, action: 'Reprinted', reason: reason + (remarks ? ` - ${remarks}` : ''), by: req.user.name });
  res.json(eq);
});

// Set refill / HPT interval for many items at once: { ids:[], kind:'refill'|'hpt', interval, lastDate? }
router.post('/bulk-interval', async (req, res) => {
  const { kind, interval, lastDate } = req.body;
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map(String) : [];
  if (!['refill', 'hpt'].includes(kind)) return res.status(400).json({ message: 'Choose refill or HPT.' });
  if (!INTERVALS.includes(interval) || !interval || interval === 'custom') return res.status(400).json({ message: 'Choose an interval.' });
  if (lastDate && !isYmd(lastDate)) return res.status(400).json({ message: 'Invalid date.' });
  const list = await Equipment.find({ plant: req.user.plant, eqId: { $in: ids } });
  let n = 0, skip = 0;
  for (const e of list) {
    if (!e[kind + 'Done'] && lastDate) e[kind + 'Done'] = lastDate;
    if (!e[kind + 'Done']) { skip++; continue; }
    e[kind + 'Int'] = interval; e[kind + 'Custom'] = '';
    await e.save(); n++;
  }
  res.json({ updated: n, skipped: skip });
});

// Default refill / HPT interval per type (applies to items without their own interval)
router.get('/type-intervals', async (req, res) => {
  const p = await getPlant(req.user.plant);
  res.json(p.types.map((type) => ({ type, refill: typeDefault(type, 'refill', p.settings), hpt: typeDefault(type, 'hpt', p.settings) })));
});
router.put('/type-intervals', async (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
  const p = await getPlant(req.user.plant);
  const ok = INTERVALS.filter((x) => x && x !== 'custom');
  for (const r of rows) {
    if (!p.types.includes(r.type)) return res.status(400).json({ message: `Unknown type ${r.type}` });
    if ((r.refill && !ok.includes(r.refill)) || (r.hpt && !ok.includes(r.hpt))) return res.status(400).json({ message: `Invalid interval for ${r.type}` });
  }
  p.settings.typeIntervals = rows.map((r) => ({ type: r.type, refill: r.refill || '', hpt: r.hpt || '' }));
  p.markModified('settings');
  await p.save();
  res.json({ ok: true });
});

// Bulk: mark selected items as checked OK on a date (records an inspection without photo, marked as bulk)
router.post('/bulk-check', async (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map(String) : [];
  const date = String(req.body.date || '');
  const remark = String(req.body.remark || '').trim().slice(0, 200);
  if (!ids.length) return res.status(400).json({ message: 'Select at least one item.' });
  if (!isYmd(date) || date > todayKey()) return res.status(400).json({ message: 'Pick a valid date (not in the future).' });
  const list = await Equipment.find({ plant: req.user.plant, eqId: { $in: ids } }).lean();
  const at = new Date(date + 'T04:30:00Z');
  let n = 0, skip = 0;
  for (const eq of list) {
    if (eq.alloc === 'refill') { skip++; continue; }
    await Inspection.create({ eqId: eq.eqId, plant: eq.plant, result: 'OK', remark: remark || 'Bulk marked checked', checkedBy: `${req.user.name} (bulk)`,
      checkedAt: at, imported: true, snapshot: { type: eq.type, cap: eq.cap, shop: eq.shop, location: eq.location } });
    n++;
  }
  res.json({ updated: n, skipped: skip });
});

// Bulk: delete selected items from the register (history stays)
router.post('/bulk-delete', async (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map(String) : [];
  if (!ids.length) return res.status(400).json({ message: 'Select at least one item.' });
  if (String(req.body.confirm || '').trim().toUpperCase() !== 'DELETE') return res.status(400).json({ message: 'Type DELETE to confirm.' });
  const list = await Equipment.find({ plant: req.user.plant, eqId: { $in: ids } }).select('eqId').lean();
  await Equipment.deleteMany({ plant: req.user.plant, eqId: { $in: list.map((e) => e.eqId) } });
  if (list.length) await QrLog.insertMany(list.map((e) => ({ eqId: e.eqId, plant: req.user.plant, action: 'Deleted', reason: 'Bulk delete', by: req.user.name })));
  res.json({ deleted: list.length });
});

/*
 * Bulk import from the plant sheet (parsed in the browser).
 * rows: [{ id?, location, shop, type, cap, insp?, refill?, hpt? }]  dates as YYYY-MM-DD
 * update: update dates / type / capacity of existing IDs; overwriteLocation: also location + shop
 */
router.post('/import', async (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows.slice(0, 5000) : [];
  const update = !!req.body.update, overwriteLocation = !!req.body.overwriteLocation;
  const plant = req.user.plant, p = await getPlant(plant);
  let added = 0, updated = 0, skipped = 0, dated = 0; const errors = [];
  for (const [i, r] of rows.entries()) {
    const row = {
      id: String(r.id || '').trim(), location: String(r.location || '').replace(/\s+/g, ' ').trim() || 'Location not given',
      shop: String(r.shop || '').trim() || 'Unassigned', type: String(r.type || '').trim(), cap: String(r.cap || '').trim().toUpperCase(),
      insp: isYmd(r.insp) ? r.insp : '', refill: isYmd(r.refill) ? r.refill : '', hpt: isYmd(r.hpt) ? r.hpt : '',
    };
    if (!row.type) { errors.push(`Row ${i + 1}: type missing`); continue; }
    let eq = row.id ? await Equipment.findOne({ eqId: row.id }) : null;
    if (eq && eq.plant !== plant) { errors.push(`Row ${i + 1}: ${row.id} belongs to ${eq.plant}`); continue; }
    if (eq && !update) {
      // Not updating details, but newer dates from the sheet are always taken
      let touched = false;
      for (const k of ['refill', 'hpt']) if (row[k] && (!eq[k + 'Done'] || row[k] > eq[k + 'Done'])) { eq[k + 'Done'] = row[k]; touched = true; }
      if (touched) await eq.save();
      if (row.insp) {
        const last = await Inspection.findOne({ eqId: eq.eqId }).sort({ checkedAt: -1 }).select('checkedAt').lean();
        const at = new Date(row.insp + 'T04:30:00Z');
        if (!last || last.checkedAt < at) {
          await Inspection.create({ eqId: eq.eqId, plant, result: 'OK', checkedBy: 'Imported (bulk)', checkedAt: at, imported: true,
            snapshot: { type: eq.type, cap: eq.cap, shop: eq.shop, location: eq.location } });
          touched = true;
        }
      }
      if (touched) dated++; else skipped++;
      continue;
    }
    if (!eq || overwriteLocation) ensureMasters(p, row); else ensureMasters(p, { type: row.type, cap: row.cap });
    if (eq) {
      eq.type = row.type; if (row.cap) eq.cap = row.cap;
      if (overwriteLocation && eq.alloc === 'use' && !eq.vacant) { eq.shop = row.shop; eq.location = row.location; }
      if (row.refill) eq.refillDone = row.refill;
      if (row.hpt) eq.hptDone = row.hpt;
      await eq.save(); updated++;
    } else {
      const eqId = row.id || await nextEquipmentId(plant, row.type, row.cap);
      eq = await Equipment.create({
        eqId, plant, type: row.type, cap: row.cap, shop: row.shop, location: row.location, alloc: 'use',
        refillDone: row.refill, hptDone: row.hpt, prints: 0, imported: true, createdBy: `${req.user.name} (bulk import)`,
      });
      // Timer base for imported items = their last inspection date (written straight to the collection)
      if (row.insp) await Equipment.collection.updateOne({ _id: eq._id }, { $set: { createdAt: new Date(row.insp + 'T04:30:00Z') } });
      added++;
    }
    if (row.insp) {
      const last = await Inspection.findOne({ eqId: eq.eqId }).sort({ checkedAt: -1 }).select('checkedAt').lean();
      const at = new Date(row.insp + 'T04:30:00Z');
      if (!last || last.checkedAt < at) {
        await Inspection.create({ eqId: eq.eqId, plant, result: 'OK', checkedBy: 'Imported (bulk)', checkedAt: at, imported: true,
          snapshot: { type: eq.type, cap: eq.cap, shop: eq.shop, location: eq.location } });
      }
    }
  }
  p.markModified('locations');
  await p.save();
  res.json({ added, updated, dated, skipped, errors });
});

module.exports = router;
