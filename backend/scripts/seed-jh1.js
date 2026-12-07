/*
 * One-time load of the Jhajjar Plant-1 extinguisher list (from the plant Excel sheet) into MongoDB.
 *   cd backend
 *   npm run seed:jh1          (uses MONGO_URI from .env)
 * Safe to run again: existing IDs are skipped.
 * Shops were guessed from the location names - correct them later in the app (Edit) if needed.
 */
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const { Equipment, Inspection } = require('../models');
const { getPlant, ensureMasters } = require('../utils/plant');
const rows = require('../data/jh1-fire-extinguishers.json');

const PLANT = 'Jhajjar Plant-1';

(async () => {
  if (!process.env.MONGO_URI) { console.error('Set MONGO_URI in backend/.env first'); process.exit(1); }
  await mongoose.connect(process.env.MONGO_URI);
  const p = await getPlant(PLANT);
  let added = 0, skipped = 0;
  for (const r of rows) {
    if (await Equipment.exists({ eqId: r.id })) { skipped++; continue; }
    ensureMasters(p, r);
    const eq = await Equipment.create({
      eqId: r.id, plant: PLANT, type: r.type, cap: r.cap, shop: r.shop, location: r.location,
      alloc: 'use', refillDone: r.refill || '', prints: 0, imported: true, createdBy: 'Imported from Excel',
    });
    const at = new Date(r.insp + 'T04:30:00Z');
    await Equipment.collection.updateOne({ _id: eq._id }, { $set: { createdAt: at } }); // timer base = last inspection
    await Inspection.create({ eqId: r.id, plant: PLANT, result: 'OK', checkedBy: 'Imported from Excel', checkedAt: at, imported: true,
      snapshot: { type: r.type, cap: r.cap, shop: r.shop, location: r.location } });
    added++;
  }
  p.markModified('locations');
  await p.save();
  console.log(`Done: ${added} added, ${skipped} already existed (plant: ${PLANT})`);
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
