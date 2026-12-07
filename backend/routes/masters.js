// Type / Capacity / Shop / Exact location lists with add, rename and delete (the 3-dot menus).
const router = require('express').Router();
const { Equipment } = require('../models');
const { getPlant } = require('../utils/plant');

const FIELD = { type: 'type', cap: 'cap', shop: 'shop', location: 'location' };
const LIST = { type: 'types', cap: 'caps', shop: 'shops' };
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const out = (p) => ({ shops: p.shops, types: p.types, caps: p.caps, locations: p.locations });

function listOf(p, kind, shop) {
  if (kind === 'location') return p.locations.filter((l) => l.shop === shop).map((l) => l.name);
  return p[LIST[kind]];
}

router.get('/', async (req, res) => res.json(out(await getPlant(req.user.plant))));

// Add: { value, shop? }
router.post('/:kind', async (req, res) => {
  const { kind } = req.params;
  if (!FIELD[kind]) return res.status(404).json({ message: 'Unknown list.' });
  const value = String(req.body.value || '').trim();
  const shop = String(req.body.shop || '');
  if (!value) return res.status(400).json({ message: 'Enter a name.' });
  const p = await getPlant(req.user.plant);
  if (kind === 'location' && !p.shops.includes(shop)) return res.status(400).json({ message: 'Select shop first.' });
  if (listOf(p, kind, shop).some((x) => same(x, value))) return res.status(409).json({ message: 'Already exists.' });
  if (kind === 'location') p.locations.push({ shop, name: value });
  else p[LIST[kind]].push(value);
  await p.save();
  res.status(201).json(out(p));
});

// Rename: { old, value, shop? } - also updates every equipment using the old name
router.put('/:kind', async (req, res) => {
  const { kind } = req.params;
  if (!FIELD[kind]) return res.status(404).json({ message: 'Unknown list.' });
  const old = String(req.body.old || '');
  const value = String(req.body.value || '').trim();
  const shop = String(req.body.shop || '');
  if (!value) return res.status(400).json({ message: 'Enter a name.' });
  const p = await getPlant(req.user.plant);
  const list = listOf(p, kind, shop);
  if (!list.includes(old)) return res.status(404).json({ message: 'Item not found.' });
  if (list.some((x) => x !== old && same(x, value))) return res.status(409).json({ message: 'Already exists.' });
  const plant = req.user.plant;
  if (kind === 'location') {
    p.locations.forEach((l) => { if (l.shop === shop && l.name === old) l.name = value; });
    await Equipment.updateMany({ plant, shop, location: old }, { location: value });
    await Equipment.updateMany({ plant, origShop: shop, origLocation: old }, { origLocation: value });
  } else {
    p[LIST[kind]] = p[LIST[kind]].map((x) => (x === old ? value : x));
    await Equipment.updateMany({ plant, [FIELD[kind]]: old }, { [FIELD[kind]]: value });
    if (kind === 'shop') {
      p.locations.forEach((l) => { if (l.shop === old) l.shop = value; });
      await Equipment.updateMany({ plant, origShop: old }, { origShop: value });
    }
  }
  p.markModified('locations');
  await p.save();
  res.json(out(p));
});

// Delete: ?value=..&shop=.. - blocked while equipment still uses it
router.delete('/:kind', async (req, res) => {
  const { kind } = req.params;
  if (!FIELD[kind]) return res.status(404).json({ message: 'Unknown list.' });
  const value = String(req.query.value || '');
  const shop = String(req.query.shop || '');
  const plant = req.user.plant;
  const q = { plant, [FIELD[kind]]: value };
  if (kind === 'location') q.shop = shop;
  const used = await Equipment.countDocuments(q);
  if (used) return res.status(409).json({ message: `"${value}" is used by ${used} equipment - change them first.` });
  const p = await getPlant(plant);
  if (kind === 'location') p.locations = p.locations.filter((l) => !(l.shop === shop && l.name === value));
  else {
    p[LIST[kind]] = p[LIST[kind]].filter((x) => x !== value);
    if (kind === 'shop') p.locations = p.locations.filter((l) => l.shop !== value);
  }
  await p.save();
  res.json(out(p));
});

module.exports = router;
