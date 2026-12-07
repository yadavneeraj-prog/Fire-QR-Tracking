// Mail recipients (Plant Head + EHS) and check cycle. Protected by a panel password.
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { MailLog } = require('../models');
const { getPlant } = require('../utils/plant');
const { sendMail } = require('../utils/mailer');
const { recipientsOf } = require('../utils/alerts');

const mask = (e) => (e ? e.replace(/^(.{2}).*(@.*)$/, '$1***$2') : '');
const emailOk = (e) => !e || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

async function pinOk(p, pin) {
  if (!p.settings.pinHash) return true;
  return bcrypt.compare(String(pin || ''), p.settings.pinHash);
}

// Visible to everyone: names + masked mails
router.get('/summary', async (req, res) => {
  const p = await getPlant(req.user.plant);
  const s = p.settings;
  res.json({
    yellowAfter: s.yellowAfter, redAt: s.redAt,
    hasPin: !!s.pinHash,
    plantHead: { name: s.plantHead?.name || '', email: mask(s.plantHead?.email) },
    ehs: { name: s.ehs?.name || '', email: mask(s.ehs?.email) },
  });
});

// Unlock with panel password -> full values
router.post('/unlock', async (req, res) => {
  const p = await getPlant(req.user.plant);
  if (!(await pinOk(p, req.body.pin))) return res.status(403).json({ message: 'Wrong password.' });
  const s = p.settings;
  res.json({ yellowAfter: s.yellowAfter, redAt: s.redAt, plantHead: s.plantHead, ehs: s.ehs, hasPin: !!s.pinHash });
});

router.put('/', async (req, res) => {
  const p = await getPlant(req.user.plant);
  if (!(await pinOk(p, req.body.pin))) return res.status(403).json({ message: 'Wrong password.' });
  const { plantHead = {}, ehs = {}, newPin } = req.body;
  if (!p.settings.pinHash && !newPin) return res.status(400).json({ message: "Set a panel password so others can't change the recipients." });
  if (!emailOk(plantHead.email) || !emailOk(ehs.email)) return res.status(400).json({ message: 'Enter valid email IDs.' });
  const Y = Math.round(Number(req.body.yellowAfter)), R = Math.round(Number(req.body.redAt));
  if (!(Y >= 1 && R >= Y + 2 && R <= 365)) return res.status(400).json({ message: 'Red day must be at least 2 more than the green day (e.g. green 5, red 10).' });

  p.settings.plantHead = { name: String(plantHead.name || '').trim(), email: String(plantHead.email || '').trim().toLowerCase() };
  p.settings.ehs = { name: String(ehs.name || '').trim(), email: String(ehs.email || '').trim().toLowerCase() };
  p.settings.yellowAfter = Y;
  p.settings.redAt = R;
  if (newPin) {
    if (String(newPin).length < 4) return res.status(400).json({ message: 'Panel password must be at least 4 characters.' });
    p.settings.pinHash = await bcrypt.hash(String(newPin), 10);
  }
  await p.save();
  res.json({ ok: true });
});

// Send a test mail to check that company mail accepts our domain
router.post('/test-mail', async (req, res) => {
  const p = await getPlant(req.user.plant);
  if (!(await pinOk(p, req.body.pin))) return res.status(403).json({ message: 'Wrong password.' });
  const log = await sendMail({
    plant: p.name, type: 'Test mail', to: recipientsOf(p),
    subject: `Test mail - Fire Extinguisher Tracking (${p.name})`,
    text: `Dear Sir/Madam,\n\nThis is a test mail from the Fire Extinguisher Tracking System. If you received it, red-zone, refill/HPT and NG alerts will reach you.\n\nRegards,\nFire Extinguisher Tracking System`,
  });
  res.json({ status: log.status, error: log.error || null });
});

router.get('/maillog', async (req, res) => {
  const rows = await MailLog.find({ plant: req.user.plant, type: { $ne: 'Password reset' } }).sort({ at: -1 }).limit(200).lean();
  res.json(rows.map((r) => ({ ...r, to: r.to.map(mask) })));
});

module.exports = router;
