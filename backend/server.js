require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const auth = require('./middleware/auth');
const { runDailyAlerts } = require('./utils/alerts');

for (const k of ['MONGO_URI', 'JWT_SECRET']) {
  if (!process.env[k]) { console.error(`Missing ${k} in environment`); process.exit(1); }
}

const app = express();
// The app logs in with a token in the request header (no cookies), so any site may call the API.
// The data is still protected by login. FRONTEND_URL is only used for password-reset links.
app.use(cors());
app.use(express.json({ limit: '8mb' })); // photos + bulk import

app.get('/', (req, res) => res.send('Fire Extinguisher QR Tracking API is running'));
app.get('/api/health', (req, res) => res.json({ ok: true, db: mongoose.connection.readyState === 1, time: new Date() }));

// Overdue check, called by cron-job.org: GET /api/cron/daily?key=CRON_SECRET
// Mails only items that NEWLY became overdue (red / refill / HPT); nothing new = no mail.
app.get('/api/cron/daily', async (req, res) => {
  if (!process.env.CRON_SECRET || req.query.key !== process.env.CRON_SECRET) return res.status(403).json({ message: 'Forbidden' });
  res.json({ ok: true, result: await runDailyAlerts() });
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/masters', auth, require('./routes/masters'));
app.use('/api/equipment', auth, require('./routes/equipment'));
app.use('/api/inspections', auth, require('./routes/inspections'));
app.use('/api/dashboard', auth, require('./routes/dashboard'));
app.use('/api/settings', auth, require('./routes/settings'));
app.use('/api/moves', auth, require('./routes/moves'));

app.use((req, res) => res.status(404).json({ message: 'Not found' }));
// Express 5 forwards rejected promises here
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ message: err.status ? err.message : 'Server error. Please try again.' });
});

const PORT = process.env.PORT || 5000;
mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB connected');
    app.listen(PORT, () => console.log(`API on port ${PORT}`));
    require('./jobs/scheduler').start();
  })
  .catch((e) => { console.error('MongoDB connection failed:', e.message); process.exit(1); });
