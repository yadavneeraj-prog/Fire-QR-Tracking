const IST = { timeZone: 'Asia/Kolkata' };
export const fd = (d) => (d ? new Date(d.length === 10 ? d + 'T00:00:00' : d).toLocaleDateString('en-GB', { ...IST, day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const ft = (d) => (d ? new Date(d).toLocaleString('en-GB', { ...IST, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
export const fts = (d) => (d ? new Date(d).toLocaleTimeString('en-GB', IST) : '—');
export const todayYmd = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
export const dur = (s) => {
  if (s == null) return '—';
  s = Math.max(0, Math.round(s));
  const m = Math.floor(s / 60), x = s % 60;
  return m ? `${m}m ${String(x).padStart(2, '0')}s` : `${x}s`;
};
export const ALLOC = { use: 'In use', spare: 'Spare', refill: 'Sent for refill' };
export const INTERVALS = [['', 'Default for type'], ['10d', '10 days'], ['15d', '15 days'], ['1m', '1 month'], ['3m', '3 months'], ['6m', '6 months'], ['1y', '1 year'], ['3y', '3 years'], ['5y', '5 years'], ['custom', 'Pick date']];

// Same rule as the backend: last date + interval, or the picked date
export function nextDueYmd(done, k, custom) {
  if (k === 'custom') return custom || null;
  const m = String(k || '').match(/^(\d+)([dmy])$/);
  if (!done || !m) return null;
  const d = new Date(done + 'T00:00:00Z'), n = Number(m[1]);
  if (m[2] === 'd') d.setUTCDate(d.getUTCDate() + n); else if (m[2] === 'm') d.setUTCMonth(d.getUTCMonth() + n); else d.setUTCFullYear(d.getUTCFullYear() + n);
  return d.toISOString().slice(0, 10);
}
export const daysUntil = (ymd) => Math.round((Date.parse(ymd + 'T00:00:00Z') - Date.parse(todayYmd() + 'T00:00:00Z')) / 864e5);

// The QR holds a link like https://fire.dailysafetycheck.app/scan/AMB%2FU1%2FABC%2F10%2F002
// so a normal phone camera also opens the app. Here we pull the ID out of it.
export const qrLink = (eqId) => `${window.location.origin}/scan/${encodeURIComponent(eqId)}`;
export function idFromQr(text) {
  const t = String(text || '').trim();
  const i = t.indexOf('/scan/');
  return (i >= 0 ? decodeURIComponent(t.slice(i + 6)) : t).toUpperCase();
}

/* ---------- time-stamped photo ---------- */
// Draws the frame (video or image) and burns ID, date, time, user and place into the bottom strip.
export function stampImage(src, { eqId, user, place, plant }) {
  const w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height;
  const k = Math.min(1, 960 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const x = c.getContext('2d');
  x.drawImage(src, 0, 0, c.width, c.height);
  const t = new Date(), fs = Math.max(14, Math.round(c.width / 34)), bh = Math.round(fs * 2.7);
  x.fillStyle = 'rgba(0,0,0,.65)'; x.fillRect(0, c.height - bh, c.width, bh);
  x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.font = `700 ${fs}px Inter, Arial, sans-serif`;
  x.fillText(`${eqId}  ·  ${t.toLocaleDateString('en-GB', { ...IST, day: '2-digit', month: 'short', year: 'numeric' })}  ${t.toLocaleTimeString('en-GB', IST)}`, Math.round(fs * 0.6), c.height - bh * 0.68);
  x.fillStyle = '#ffd58a'; x.font = `${Math.round(fs * 0.78)}px Inter, Arial, sans-serif`;
  x.fillText(`${user} · ${place} · ${plant}`, Math.round(fs * 0.6), c.height - bh * 0.27);
  return { photo: c.toDataURL('image/jpeg', 0.72), photoAt: t.toISOString() };
}
// Fallback only (camera permission refused): phone camera via file input, and old pictures are rejected.
export function freshPhotoFile(file) {
  const age = Date.now() - file.lastModified;
  return age > -60000 && age < 120000;
}
export function loadImage(file) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = URL.createObjectURL(file);
  });
}

/* ---------- bulk import helpers (same columns as the plant Excel sheet) ---------- */
export const IMPORT_HEADER = ['S.No', 'FE Location', 'FE S.No.', 'Unit Name', 'FE Type', 'Capacity', 'Last Inspection Date', 'Refill Done Date', 'HPT Done Date', 'Shop'];

export function guessShop(loc) {
  const l = ' ' + String(loc).toLowerCase() + ' ';
  if (l.includes('moulding') || (/\d+-?t\b/.test(l) && l.includes('machine')) || l.includes('granding') || l.includes('grinding')) return 'Moulding Shop';
  if (/\bhe\b/.test(l) || l.includes('coil area') || l.includes('hex')) return 'HEX Shop';
  if (l.includes('press')) return 'Press Shop';
  if (l.includes('paint')) return 'Paint Shop';
  if (l.includes('copper')) return 'Copper Shop';
  if (l.includes('tool room')) return 'Tool Room';
  if (['asambly', 'assembly', 'assy', 'line1', 'line2', 'line-', 'ac testing', 'breging', 'brazing', 'compresor', 'cuttar', 'pansasonic'].some((k) => l.includes(k))) return 'Assembly';
  if (['store', 'eps', 'iqc'].some((k) => l.includes(k))) return 'Stores';
  if (['dispatch', ' fg ', 'fg storage', 'forklift', 'fg area'].some((k) => l.includes(k))) return 'Dispatch & FG';
  if (['lpg', 'n2', 'stp', 'd.g', 'lt room', 'transform', 'fire pump', 'solar', 'helium', 'pdp', 'panel'].some((k) => l.includes(k))) return 'Utility';
  if (['admin', 'office', 'canteen', 'pantry', 'gate', 'gallery', 'maintenance'].some((k) => l.includes(k))) return 'Admin & Offices';
  return 'Unassigned';
}

// Accepts Date objects (Excel cells), Excel serial numbers, dd.mm.yyyy, dd/mm/yyyy, dd-mm-yyyy, yyyy-mm-dd
export function parseDate(v) {
  if (v == null || v === '') return '';
  if (v instanceof Date) return isNaN(v) ? '!' : `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, '0')}-${String(v.getUTCDate()).padStart(2, '0')}`;
  if (typeof v === 'number' && v > 20000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5).toISOString().slice(0, 10);
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[0];
  const d = Date.parse(s);
  return isNaN(d) ? '!' : new Date(d + 19800000).toISOString().slice(0, 10);
}

// Pasted Excel rows are tab-separated; CSV files are comma-separated (quotes supported)
export function splitText(t) {
  const lines = String(t).replace(/\r/g, '').split('\n').filter((l) => l.trim());
  const tab = lines.some((l) => l.includes('\t'));
  return lines.map((l) => {
    if (tab) return l.split('\t');
    const out = []; let cur = '', q = false;
    for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; }
    out.push(cur);
    return out;
  });
}

export function mapRows(grid, existingIds) {
  const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const hi = grid.findIndex((r) => r.some((c) => /location/i.test(String(c ?? ''))) && r.some((c) => /type|s\.?\s*no/i.test(String(c ?? ''))));
  if (hi < 0) return { err: 'Header row not found. The first row must have column names like FE Location, FE S.No., FE Type, Capacity…' };
  const H = grid[hi].map(norm), col = (...keys) => H.findIndex((h) => keys.some((k) => h === k || h.includes(k)));
  const c = {
    id: col('fesno', 'feid', 'equipmentid', 'qrid'), loc: col('felocation', 'location'), unit: col('unitname', 'unit'), type: col('fetype', 'type'),
    cap: col('capacity'), insp: col('lastinspection', 'inspection'), refill: col('refilldone', 'reffildone', 'refill', 'reffil'), hpt: col('hpt', 'hydro'), shop: col('shop', 'department'),
  };
  if (c.loc < 0 || c.type < 0) return { err: 'Need at least the FE Location and FE Type columns.' };
  const g = (r, k) => (c[k] >= 0 ? r[c[k]] : '');
  const today = todayYmd();
  const rows = grid.slice(hi + 1).filter((r) => r.some((x) => String(x ?? '').trim())).map((r, i) => {
    const location = String(g(r, 'loc') ?? '').replace(/\s+/g, ' ').trim() || 'Location not given';
    const o = {
      line: hi + i + 2, id: String(g(r, 'id') ?? '').trim(), location, type: String(g(r, 'type') ?? '').trim(),
      cap: String(g(r, 'cap') ?? '').toUpperCase().replace(/\s/g, '').replace(/^0+(\d)/, '$1'), unit: String(g(r, 'unit') ?? '').trim(),
      insp: parseDate(g(r, 'insp')), refill: parseDate(g(r, 'refill')), hpt: parseDate(g(r, 'hpt')), shop: String(g(r, 'shop') ?? '').trim(),
      errs: [], warn: '',
    };
    if (!o.shop) o.shop = guessShop(o.location);
    if (!o.type) o.errs.push('type missing');
    ['insp', 'refill', 'hpt'].forEach((k) => { if (o[k] === '!') { o.errs.push(`${k} date not readable`); o[k] = ''; } });
    if (o.refill && o.refill > today) o.warn = 'refill date in the future';
    o.exists = !!(o.id && existingIds.has(o.id));
    return o;
  });
  return { rows };
}

export function downloadCsv(filename, rows) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = rows.map((r) => r.map(q).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
