const jwt = require('jsonwebtoken');
const { User } = require('../models');

// Checks the "Authorization: Bearer <token>" header and puts the user on req.user.
module.exports = async function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Please sign in.' });
  try {
    const { id } = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(id).lean();
    if (!user) return res.status(401).json({ message: 'Account not found. Please sign in again.' });
    req.user = { id: String(user._id), name: user.name, email: user.email, plant: user.plant };
    next();
  } catch {
    return res.status(401).json({ message: 'Session expired. Please sign in again.' });
  }
};
