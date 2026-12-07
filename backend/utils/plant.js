const { Plant, Equipment } = require('../models');
const { DEFAULT_SHOPS, DEFAULT_TYPES, DEFAULT_CAPS, SPARE_STORE, DEFAULT_YELLOW_AFTER, DEFAULT_RED_AT, unitNo } = require('../config/plants');

// Returns the plant document, creating it with default masters the first time.
async function getPlant(name) {
  let p = await Plant.findOne({ name });
  if (!p) {
    try {
      p = await Plant.create({
        name, shops: DEFAULT_SHOPS, types: DEFAULT_TYPES, caps: DEFAULT_CAPS, locations: [SPARE_STORE],
        settings: { yellowAfter: DEFAULT_YELLOW_AFTER, redAt: DEFAULT_RED_AT },
      });
    } catch (e) {
      if (e.code === 11000) p = await Plant.findOne({ name });
      else throw e;
    }
  }
  if (!p.caps || !p.caps.length) { p.caps = DEFAULT_CAPS; await p.save(); } // plants created by older versions
  return p;
}

// Adds shop / location / type / capacity to the plant lists if missing (used by import and register).
function ensureMasters(p, { shop, location, type, cap }) {
  if (shop && !p.shops.includes(shop)) p.shops.push(shop);
  if (shop && location && !p.locations.some((l) => l.shop === shop && l.name === location)) p.locations.push({ shop, name: location });
  if (type && !p.types.includes(type)) p.types.push(type);
  if (cap && !p.caps.includes(cap)) p.caps.push(cap);
}

// ID in the plant's own format: AMB/U1/ABC/10/121 (unit / type / capacity / running number)
async function nextEquipmentId(plantName, type, cap) {
  const t = String(type || 'FE').split(/\s+/)[0].toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'FE';
  const c = String(cap || '').replace(/[^0-9.]/g, '') || '0';
  const all = await Equipment.find({ plant: plantName }).select('eqId').lean();
  let n = 0;
  all.forEach((e) => { const m = String(e.eqId).match(/(\d+)$/); if (m) n = Math.max(n, Number(m[1])); });
  for (let k = n + 1; ; k++) {
    const id = `AMB/U${unitNo(plantName)}/${t}/${c}/${String(k).padStart(3, '0')}`;
    if (!(await Equipment.exists({ eqId: id }))) return id;
  }
}

module.exports = { getPlant, ensureMasters, nextEquipmentId };
