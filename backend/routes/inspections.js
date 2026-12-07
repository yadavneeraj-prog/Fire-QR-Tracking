const router = require('express').Router();
const { Equipment, Inspection, QrLog, Move } = require('../models');
const { getPlant } = require('../utils/plant');
const { inspectionMap } = require('../utils/status');
const { sendNgMail } = require('../utils/alerts');
const { dayNum } = require('../utils/time');

const MAX_PHOTO = 1.5 * 1024 * 1024; // ~1.5 MB data URL (frontend sends ~100-200 KB)
const rx = (q) => new RegExp(String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

/*
 * Submit OK / NG after scanning.
 * { eqId, result, remark, photo, photoAt, startedAt }
 * Photo is mandatory for OK and NG. It is taken with the live camera and stamped (ID, date, time) in the app.
 */
router.post('/', async (req, res) => {
  const eqId = String(req.body.eqId || '').toUpperCase();
  const { result } = req.body;
  const remark = String(req.body.remark || '').trim();
  const photo = String(req.body.photo || '');
  if (!['OK', 'NG'].includes(result)) return res.status(400).json({ message: 'Select OK or NG.' });
  if (result === 'NG' && !remark) return res.status(400).json({ message: 'Remark is mandatory for NG.' });
  if (!photo.startsWith('data:image/') || photo.length > MAX_PHOTO) return res.status(400).json({ message: 'A camera photo is mandatory.' });

  const eq = await Equipment.findOne({ eqId, plant: req.user.plant }).lean();
  if (!eq) return res.status(404).json({ message: 'Equipment not found in your plant.' });
  if (eq.alloc === 'refill') return res.status(400).json({ message: 'This cylinder is at refill. Mark it back first.' });

  const now = new Date();
  // Photo must be taken during this scan (within the last 10 minutes)
  const photoAt = req.body.photoAt ? new Date(req.body.photoAt) : null;
  if (!photoAt || isNaN(photoAt) || now - photoAt > 10 * 60 * 1000 || photoAt - now > 2 * 60 * 1000) {
    return res.status(400).json({ message: 'The photo must be taken now, during this scan.' });
  }
  let startedAt = req.body.startedAt ? new Date(req.body.startedAt) : null;
  if (!startedAt || isNaN(startedAt) || startedAt > now || now - startedAt > 12 * 3600 * 1000) startedAt = null;

  const prev = (await inspectionMap(eq.plant, [eqId]))[eqId];
  const base = [eq.createdAt, eq.resetAt, prev && prev.last.checkedAt].filter(Boolean).map((d) => new Date(d)).sort((a, b) => a - b).pop();
  const insp = await Inspection.create({
    eqId, plant: eq.plant, result,
    remark: result === 'NG' ? remark : '',
    photo, photoAt,
    checkedBy: req.user.name, checkedAt: now, startedAt,
    durationSec: startedAt ? Math.round((now - startedAt) / 1000) : null,
    gapDays: dayNum(now) - dayNum(base),
    first: !prev,
    snapshot: { type: eq.type, cap: eq.cap, shop: eq.shop, location: eq.location },
  });

  const plant = await getPlant(eq.plant);
  let mail = null;
  if (result === 'NG') mail = (await sendNgMail(plant, eq, insp)).status;
  res.status(201).json({ id: insp._id, result, startedAt, checkedAt: now, durationSec: insp.durationSec,
    nextDue: new Date(now.getTime() + (plant.settings.redAt || 10) * 864e5), mail });
});

// History list (no photos - fetch one with /photo?id=). ?q=&result=&limit=
router.get('/', async (req, res) => {
  const filter = { plant: req.user.plant };
  if (['OK', 'NG'].includes(req.query.result)) filter.result = req.query.result;
  const q = String(req.query.q || '').trim();
  if (q) filter.$or = [{ eqId: rx(q) }, { checkedBy: rx(q) }, { remark: rx(q) }, { 'snapshot.shop': rx(q) }, { 'snapshot.location': rx(q) }];
  const limit = Math.min(2000, Number(req.query.limit) || 500);
  const rows = await Inspection.find(filter).sort({ checkedAt: -1 }).limit(limit).select('-photo').lean();
  const withPhoto = new Set((await Inspection.find({ _id: { $in: rows.map((r) => r._id) }, photo: { $ne: '' } }).select('_id').lean()).map((r) => String(r._id)));
  res.json(rows.map((r) => ({ ...r, hasPhoto: withPhoto.has(String(r._id)) })));
});

router.get('/photo', async (req, res) => {
  const r = await Inspection.findOne({ _id: req.query.id, plant: req.user.plant }).select('photo').lean();
  if (!r || !r.photo) return res.status(404).json({ message: 'No photo.' });
  res.json({ photo: r.photo });
});

router.get('/qrlog', async (req, res) => {
  const filter = { plant: req.user.plant };
  if (req.query.q) filter.eqId = rx(req.query.q);
  res.json(await QrLog.find(filter).sort({ at: -1 }).limit(500).lean());
});

router.get('/moves', async (req, res) => {
  const filter = { plant: req.user.plant };
  if (req.query.q) filter.$or = [{ installed: rx(req.query.q) }, { removed: rx(req.query.q) }, { place: rx(req.query.q) }];
  res.json(await Move.find(filter).sort({ at: -1 }).limit(500).lean());
});

module.exports = router;
