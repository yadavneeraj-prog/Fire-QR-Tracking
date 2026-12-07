const { Resend } = require('resend');
const { MailLog } = require('../models');

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
const FROM = process.env.MAIL_FROM || 'Fire Extinguisher Tracking <alerts@dailysafetycheck.app>';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Wraps a plain-text body into a simple, Outlook-friendly HTML mail.
function htmlMail(title, bodyText, tableRows) {
  const table = tableRows && tableRows.length
    ? `<table cellpadding="6" cellspacing="0" border="1" style="border-collapse:collapse;font-family:Arial;font-size:13px;margin:10px 0">
        <tr style="background:#e2231a;color:#fff">${Object.keys(tableRows[0]).map((k) => `<th align="left">${esc(k)}</th>`).join('')}</tr>
        ${tableRows.map((r) => `<tr>${Object.values(r).map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}
      </table>`
    : '';
  const [before, after = ''] = bodyText.split('{{TABLE}}');
  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222">
    <div style="border-left:4px solid #e2231a;padding-left:10px;margin-bottom:12px"><b>${esc(title)}</b></div>
    <div style="white-space:pre-wrap">${esc(before)}</div>${table}<div style="white-space:pre-wrap">${esc(after)}</div>
  </div>`;
}

/**
 * Sends a mail through Resend and records it in MailLog.
 * attachments: [{ filename, content (base64 string) }]
 */
async function sendMail({ plant, type, key, to, subject, text, tableRows, attachments }) {
  const recipients = (to || []).filter(Boolean);
  const plain = text.replace('{{TABLE}}', (tableRows || []).map((r) => '- ' + Object.values(r).join(' | ')).join('\n'));
  const log = { plant, type, key, to: recipients, subject, body: plain };

  if (!recipients.length) return MailLog.create({ ...log, status: 'skipped', error: 'No recipients set' });
  if (!resend) return MailLog.create({ ...log, status: 'failed', error: 'RESEND_API_KEY not set' });

  try {
    const { error } = await resend.emails.send({
      from: FROM, to: recipients, subject, text: plain,
      html: htmlMail(subject, text, tableRows),
      attachments,
    });
    if (error) return MailLog.create({ ...log, status: 'failed', error: error.message || String(error) });
    return MailLog.create({ ...log, status: 'sent' });
  } catch (e) {
    return MailLog.create({ ...log, status: 'failed', error: e.message });
  }
}

module.exports = { sendMail };
