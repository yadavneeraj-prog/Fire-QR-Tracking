/*
 * Spare interchange.
 *  - send-refill: a cylinder goes for refill; a store spare takes its place (or the place stays vacant).
 *  - install:     a spare is installed at the place of an in-use cylinder (same as send-refill, started from the spare).
 *  - back:        a cylinder returns from refill -> back to its vacant place, or into the store as a spare.
 * The QR stays on its cylinder; only shop/location change, so each cylinder keeps its own check history.
 */
const router = require('express').Router();
const { Equipment, Move } = require('../models');
const { getPlant } = require('../utils/plant');
const { SPARE_STORE } = require('../config/plants');
const { isYmd } = require('../utils/time');

const REASONS = ['Sent for refill', 'Damaged / NG', 'Other'];
const plantEq = (req, id) => Equipment.findOne({ eqId: String(id || ''), plant: req.user.plant });

async function swap(req, res, old, spare, reason) {
  if (!old || old.alloc !== 'use') return res.status(400).json({ message: 'Select an in-use extinguisher.' });
  if (!spare) {
    old.alloc = 'refill'; old.vacant = true; old.origShop = old.shop; old.origLocation = old.location;
    await old.save();
    await Move.create({ plant: old.plant, action: 'Sent for refill', removed: old.eqId, place: `${old.shop} · ${old.location}`, movedTo: 'Refill (no spare)', reason, by: req.user.name });
    return res.json({ vacant: true, removed: old });
  }
  if (spare.alloc !== 'spare') return res.status(400).json({ message: 'The selected cylinder is not a spare.' });
  const place = { shop: old.shop, location: old.location }, store = { shop: spare.shop, location: spare.location };
  old.shop = store.shop; old.location = store.location; old.alloc = reason === 'Sent for refill' ? 'refill' : 'spare'; old.vacant = false;
  spare.shop = place.shop; spare.location = place.location; spare.alloc = 'use'; spare.vacant = false;
  await old.save(); await spare.save();
  await Move.create({ plant: old.plant, action: 'Swap', installed: spare.eqId, removed: old.eqId, place: `${place.shop} · ${place.location}`, movedTo: `${store.shop} · ${store.location}`, reason, by: req.user.name });
  res.json({ vacant: false, removed: old, installed: spare });
}

// { id (in-use cylinder), spareId? , reason? }
router.post('/send-refill', async (req, res) => {
  const reason = REASONS.includes(req.body.reason) ? req.body.reason : 'Sent for refill';
  const old = await plantEq(req, req.body.id);
  const spare = req.body.spareId ? await plantEq(req, req.body.spareId) : null;
  if (req.body.spareId && !spare) return res.status(404).json({ message: 'Spare not found.' });
  return swap(req, res, old, spare, reason);
});

// { spareId, id (in-use cylinder being replaced), reason }
router.post('/install', async (req, res) => {
  const reason = REASONS.includes(req.body.reason) ? req.body.reason : 'Sent for refill';
  const spare = await plantEq(req, req.body.spareId);
  if (!spare) return res.status(404).json({ message: 'Spare not found.' });
  return swap(req, res, await plantEq(req, req.body.id), spare, reason);
});

// { id, to: 'orig' | 'spare', refillDate? }
router.post('/back', async (req, res) => {
  const e = await plantEq(req, req.body.id);
  if (!e || e.alloc !== 'refill') return res.status(400).json({ message: 'This cylinder is not at refill.' });
  const toOrig = e.vacant && req.body.to === 'orig';
  if (toOrig) { e.alloc = 'use'; e.shop = e.origShop; e.location = e.origLocation; }
  else {
    e.alloc = 'spare';
    if (e.vacant) {
      const p = await getPlant(req.user.plant);
      if (!p.shops.includes(SPARE_STORE.shop)) p.shops.push(SPARE_STORE.shop);
      if (!p.locations.some((l) => l.shop === SPARE_STORE.shop && l.name === SPARE_STORE.name)) { p.locations.push(SPARE_STORE); await p.save(); }
      e.shop = SPARE_STORE.shop; e.location = SPARE_STORE.name;
    }
  }
  e.vacant = false; e.resetAt = new Date();
  if (isYmd(req.body.refillDate)) e.refillDone = req.body.refillDate;
  await e.save();
  await Move.create({ plant: e.plant, action: 'Back from refill', installed: e.eqId, place: `${e.shop} · ${e.location}`, reason: toOrig ? 'Refill done - returned to its place' : 'Refill done - kept as spare', by: req.user.name });
  res.json(e);
});

module.exports = router;
