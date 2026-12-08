const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { User, Plant } = require('../models');
const { PLANTS } = require('../config/plants');
const { sendMail } = require('../utils/mailer');
const auth = require('../middleware/auth');

const MAX_ATTEMPTS = 10;
const sign = (u) => jwt.sign({ id: String(u._id) }, process.env.JWT_SECRET, { expiresIn: '30d' });
const pub = (u) => ({ id: String(u._id), name: u.name, email: u.email, plant: u.plant });
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

// Built-in plants + any plant added from the signup page
const cleanPlant = (p) => String(p || '').replace(/\s+/g, ' ').trim();
async function allPlants() {
  const extra = (await Plant.find({}, { name: 1 }).lean()).map((p) => p.name);
  return [...new Set([...PLANTS, ...extra].filter(Boolean))];
}
router.get('/plants', async (req, res) => res.json(await allPlants()));

router.post('/signup', async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const plant = cleanPlant(req.body.plant);
  const password = String(req.body.password || '');
  if (!name || !emailOk(email)) return res.status(400).json({ message: 'Enter a valid name and email.' });
  if (!plant) return res.status(400).json({ message: 'Please select your plant.' });
  if (plant.length > 60 || !/^[\w .,()&\-]+$/.test(plant)) return res.status(400).json({ message: 'Plant name: max 60 characters, letters / numbers / - ( ) & only.' });
  if (password.length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters.' });
  if (await User.exists({ email })) return res.status(409).json({ message: 'This email is already registered. Please sign in instead.' });
  const user = await User.create({ name, email, plant, passwordHash: await bcrypt.hash(password, 10) });
  res.status(201).json({ token: sign(user), user: pub(user) });
});

router.post('/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const user = await User.findOne({ email });
  if (!user) return res.status(401).json({ message: 'Invalid email or password.' });
  if (user.failedAttempts >= MAX_ATTEMPTS) {
    return res.status(423).json({ message: 'Account locked after 10 failed attempts. Use Forgot password to unlock.' });
  }
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    user.failedAttempts += 1;
    await user.save();
    const left = MAX_ATTEMPTS - user.failedAttempts;
    return res.status(401).json({
      message: left > 0 ? `Invalid email or password. ${left} attempt${left > 1 ? 's' : ''} left.` : 'Account locked after 10 failed attempts. Use Forgot password to unlock.',
    });
  }
  if (user.failedAttempts) { user.failedAttempts = 0; await user.save(); }
  res.json({ token: sign(user), user: pub(user) });
});

router.post('/forgot', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const user = await User.findOne({ email });
  if (!user) return res.status(404).json({ message: 'No account found with this email.' });
  const token = crypto.randomBytes(32).toString('hex');
  user.resetTokenHash = crypto.createHash('sha256').update(token).digest('hex');
  user.resetExpires = new Date(Date.now() + 30 * 60 * 1000);
  await user.save();
  const base = (process.env.FRONTEND_URL || '').split(',')[0].trim();
  const link = `${base}/?reset=${token}`;
  const log = await sendMail({
    plant: user.plant, type: 'Password reset', to: [user.email],
    subject: 'Fire Extinguisher Tracking - Reset your password',
    text: `Dear ${user.name},\n\nClick the link below to set a new password (valid for 30 minutes):\n${link}\n\nIf you did not ask for this, ignore this mail.\n\nRegards,\nFire Extinguisher Tracking System`,
  });
  if (log.status !== 'sent') return res.status(502).json({ message: 'Could not send the reset mail. Please contact admin.' });
  res.json({ message: `A reset link has been sent to ${email}.` });
});

router.post('/reset', async (req, res) => {
  const token = String(req.body.token || '');
  const password = String(req.body.password || '');
  if (password.length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters.' });
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const user = await User.findOne({ resetTokenHash: hash, resetExpires: { $gt: new Date() } });
  if (!user) return res.status(400).json({ message: 'Reset link is invalid or expired. Please request a new one.' });
  user.passwordHash = await bcrypt.hash(password, 10);
  user.failedAttempts = 0;
  user.resetTokenHash = undefined;
  user.resetExpires = undefined;
  await user.save();
  res.json({ message: 'Password updated. Please sign in.' });
});

router.get('/me', auth, (req, res) => res.json(req.user));

module.exports = router;
