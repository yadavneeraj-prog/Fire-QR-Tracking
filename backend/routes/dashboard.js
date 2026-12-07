const router = require('express').Router();
const { plantStatuses } = require('../utils/status');

// Everything the live dashboard and the yellow / red pop-ups need, in one call.
router.get('/', async (req, res) => {
  const { plant, set, items } = await plantStatuses(req.user.plant);
  const act = items.filter((i) => i.status.active);
  const z = (zone, l = act) => l.filter((i) => i.status.zone === zone).length;
  const checked = act.filter((i) => i.status.checkedInCycle).length;
  const dueSoon = (k) => items.filter((i) => i[k].daysLeft != null && i[k].daysLeft <= 7).length;

  const shops = plant.shops.map((shop) => {
    const all = items.filter((i) => i.shop === shop), a = all.filter((i) => i.status.active);
    const c = a.filter((i) => i.status.checkedInCycle).length;
    return {
      shop, registered: all.length,
      inUse: all.filter((i) => i.alloc === 'use').length,
      spare: all.filter((i) => i.alloc === 'spare').length,
      green: z('green', a), yellow: z('yellow', a), red: z('red', a),
      ng: a.filter((i) => i.status.lastResult === 'NG').length,
      coverage: a.length ? Math.round((c / a.length) * 100) : 0,
    };
  }).filter((s) => s.registered);

  const attention = items
    .filter((i) => (i.status.active && (i.status.zone !== 'green' || i.status.lastResult === 'NG')) || ['refill', 'hpt'].some((k) => i[k].daysLeft != null && i[k].daysLeft <= 7) || i.vacant)
    .sort((a, b) => (b.status.age || 0) - (a.status.age || 0));

  res.json({
    plant: plant.name, set, serverTime: new Date(),
    kpis: {
      registered: items.length,
      inUse: items.filter((i) => i.alloc === 'use').length,
      spare: items.filter((i) => i.alloc === 'spare').length,
      refill: items.filter((i) => i.alloc === 'refill').length,
      vacant: items.filter((i) => i.alloc === 'refill' && i.vacant).length,
      green: z('green'), yellow: z('yellow'), red: z('red'),
      ng: act.filter((i) => i.status.lastResult === 'NG').length,
      refillDue: dueSoon('refill'), hptDue: dueSoon('hpt'),
      active: act.length, checked,
      coverage: act.length ? Math.round((checked / act.length) * 100) : 0,
    },
    shops,
    attention,
    red: items.filter((i) => i.status.overdue).map((i) => ({ eqId: i.eqId, shop: i.shop, location: i.location, age: i.status.age, lastCheckedAt: i.status.lastCheckedAt })),
    yellow: items.filter((i) => i.status.yellow).map((i) => ({ eqId: i.eqId, shop: i.shop, location: i.location, age: i.status.age, lastCheckedAt: i.status.lastCheckedAt })),
  });
});

module.exports = router;
