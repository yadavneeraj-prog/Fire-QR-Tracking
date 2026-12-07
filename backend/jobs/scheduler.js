// In-process daily trigger. Works only while the Render service is awake,
// so cron-job.org calling /api/cron/daily is the main trigger (see README).
const cron = require('node-cron');
const { runDailyAlerts } = require('../utils/alerts');

function start() {
  const expr = process.env.DAILY_MAIL_CRON || '0 9 * * *';
  cron.schedule(expr, async () => {
    try {
      const r = await runDailyAlerts();
      console.log('[daily alerts]', JSON.stringify(r));
    } catch (e) {
      console.error('[daily alerts] failed', e);
    }
  }, { timezone: 'Asia/Kolkata' });
  console.log(`Daily alert scheduler set: "${expr}" IST`);
}

module.exports = { start };
