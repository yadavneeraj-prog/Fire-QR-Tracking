const { Plant, Equipment } = require('../models');
const { DEFAULT_SHOPS, DEFAULT_TYPES, DEFAULT_CAPS, SPARE_STORE, DEFAULT_YELLOW_AFTER, DEFAULT_RED_AT, unitNo } = require('../config/plants');

/*
 * Master data (shops, types, capacities, locations) belongs to ONE plant.
 * A new plant starts empty - only the spare store, needed for "Send for refill".
 * Each plant fills its own lists by bulk import, register, or the ⋮ add menu.
 */
async function getPlant(name) {
  let p = await Plant.findOne({ name });
  if (!p) {
    try {
      p = await Plant.create({
        name, shops: [SPARE_STORE.shop], types: [], caps: [], locations: [SPARE_STORE], cleanedV2: true,
        settings: { yellowAfter: DEFAULT_YELLOW_AFTER, redAt: DEFAULT_RED_AT },
      });
    } catch (e) {
      if (e.code === 11000) p = await Plant.findOne({ name });
      else throw e;
    }
  }
  if (!p.cleanedV2) await removeUnusedStarters(p);
  return p;
}

// Plants created by older versions got a starter list (same for every plant).
// Remove the starter entries this plant's equipment does not use; keep everything the plant added itself.
async function removeUnusedStarters(p) {
  const eqs = await Equipment.find({ plant: p.name }).select('shop type cap origShop').lean();
  const used = (k) => new Set(eqs.flatMap((e) => (k === 'shop' ? [e.shop, e.origShop] : [e[k]])).filter(Boolean));
  const uShop = used('shop'), uType = used('type'), uCap = used('cap');
  p.shops = (p.shops || []).filter((x) => !DEFAULT_SHOPS.includes(x) || uShop.has(x) || x === SPARE_STORE.shop);
  p.types = (p.types || []).filter((x) => !DEFAULT_TYPES.includes(x) || uType.has(x));
  p.caps = (p.caps || []).filter((x) => !DEFAULT_CAPS.includes(x) || uCap.has(x));
  if (!p.shops.includes(SPARE_STORE.shop)) p.shops.push(SPARE_STORE.shop);
  if (!p.locations.some((l) => l.shop === SPARE_STORE.shop && l.name === SPARE_STORE.name)) p.locations.push(SPARE_STORE);
  p.cleanedV2 = true;
  p.markModified('locations');
  await p.save();
}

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
