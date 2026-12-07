const { Plant, MailLog } = require('../models');
const { plantStatuses } = require('./status');
const { sendMail } = require('./mailer');
const { todayKey, fmtDate, fmtDateTime } = require('./time');

const recipientsOf = (plant) => [plant.settings.plantHead?.email, plant.settings.ehs?.email].filter(Boolean);

// Daily: one mail per plant with RED items and overdue refill / HPT. Safe to call many times a day.
async function runDailyAlerts() {
  const plants = await Plant.find().lean();
  const summary = [];
  for (const p of plants) {
    const key = `daily-${todayKey()}`;
    if (await MailLog.findOne({ plant: p.name, key, status: 'sent' })) { summary.push({ plant: p.name, skipped: 'already sent today' }); continue; }

    const { set, items } = await plantStatuses(p.name);
    const red = items.filter((i) => i.status.overdue);
    const due = [];
    items.forEach((i) => ['refill', 'hpt'].forEach((k) => {
      if (i[k].daysLeft != null && i[k].daysLeft < 0) due.push({ i, k });
    }));
    if (!red.length && !due.length) { summary.push({ plant: p.name, red: 0, due: 0 }); continue; }

    const rows = [
      ...red.map((i) => ({ 'Issue': `Not checked (day ${i.status.age})`, 'ID': i.eqId, 'Type': `${i.type} ${i.cap || ''}`, 'Shop': i.shop, 'Location': i.location, 'Last check': i.status.lastCheckedAt ? fmtDate(i.status.lastCheckedAt) : 'Never' })),
      ...due.map(({ i, k }) => ({ 'Issue': `${k === 'hpt' ? 'HPT' : 'Refill'} overdue ${-i[k].daysLeft}d`, 'ID': i.eqId, 'Type': `${i.type} ${i.cap || ''}`, 'Shop': i.shop, 'Location': i.location, 'Last check': `Due ${fmtDate(i[k].next)}` })),
    ];

    const log = await sendMail({
      plant: p.name, type: 'Daily alert', key, to: recipientsOf(p),
      subject: `Fire Safety Alert - ${p.name}: ${red.length} not checked in ${set.redAt} days, ${due.length} refill/HPT overdue`,
      text: `Dear Sir/Madam,

Greetings..!

The following fire extinguishers at ${p.name} need action:
{{TABLE}}
Kindly take action today.

Regards,
Fire Extinguisher Tracking System
Amber Enterprises India Ltd. - ${p.name}`,
      tableRows: rows,
    });
    summary.push({ plant: p.name, red: red.length, due: due.length, mail: log.status });
  }
  return summary;
}

// Immediate mail when an inspection is marked NG (time-stamped photo attached).
async function sendNgMail(plant, eq, insp) {
  const attachments = [];
  if (insp.photo && insp.photo.startsWith('data:image')) {
    attachments.push({ filename: `${eq.eqId.replace(/\//g, '-')}-NG.jpg`, content: insp.photo.split(',')[1] });
  }
  return sendMail({
    plant: plant.name, type: 'NG reported', key: `ng-${insp._id}`, to: recipientsOf(plant),
    subject: `NG Found - ${eq.eqId} - ${eq.shop} (${plant.name})`,
    text: `Dear Sir/Madam,

An NG has been reported during fire extinguisher inspection.

Equipment : ${eq.eqId} (${eq.type} ${eq.cap || ''})
Location  : ${eq.shop} - ${eq.location}
Issue     : ${insp.remark}
Checked by: ${insp.checkedBy} on ${fmtDateTime(insp.checkedAt)}${attachments.length ? '\n\nThe time-stamped photo of the NG point is attached.' : ''}

Kindly arrange corrective action.

Regards,
Fire Extinguisher Tracking System
Amber Enterprises India Ltd. - ${plant.name}`,
    attachments,
  });
}

module.exports = { runDailyAlerts, sendNgMail, recipientsOf };
