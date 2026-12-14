import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { readSheet } from 'read-excel-file/browser';
import api, { errMsg } from '../api';
import { AllocTag, Dots, Due, Modal, QrImage, Tag, Timer } from '../components/ui';
import { ALLOC, INTERVALS, IMPORT_HEADER, qrLink, daysUntil, fd, mapRows, nextDueYmd, splitText } from '../utils';
import { SendRefill, InstallSpare, BackFromRefill } from './Moves';
import { AMBER_LOGO } from '../brand';

const REASONS = ['Tag damaged', 'Tag faded / unreadable', 'Tag lost', 'Equipment relocated', 'Other'];

export default function Equipment({ masters, setMasters, onOpen, onHistory, notify, refreshKey, onChanged }) {
  const [list, setList] = useState(null);
  const [total, setTotal] = useState(0);
  const [set, setSet] = useState({ redAt: 10 });
  const [shop, setShop] = useState('');
  const [type, setType] = useState('');
  const [alloc, setAlloc] = useState('');
  const [modal, setModal] = useState(null);
  const [err, setErr] = useState('');
  const [sel, setSel] = useState(() => new Set());

  async function load() {
    try {
      const r = await api.get('/equipment', { params: { shop: shop || undefined, type: type || undefined, alloc: alloc || undefined } });
      setList(r.data.items); setTotal(r.data.total); setSet(r.data.set); setErr('');
      setSel((old) => new Set([...old].filter((id) => r.data.items.some((i) => i.eqId === id))));
    } catch (e) { setErr(errMsg(e)); }
  }
  useEffect(() => { load(); }, [shop, type, alloc, refreshKey]);

  const changed = (m) => { if (m) notify(m); load(); onChanged(); };
  const close = () => setModal(null);
  const move = (e) => setModal({ kind: e.alloc === 'use' ? 'refill' : e.alloc === 'spare' ? 'install' : 'back', eq: e });

  return (
    <div>
      <div className="row">
        <span className="mut sm">Filter list:</span>
        <select value={shop} onChange={(e) => setShop(e.target.value)} style={{ width: 'min(200px,100%)' }}>
          <option value="">All shops</option>{masters.shops.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)} style={{ width: 'min(180px,100%)' }}>
          <option value="">All types</option>{masters.types.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={alloc} onChange={(e) => setAlloc(e.target.value)} style={{ width: 'min(180px,100%)' }}>
          <option value="">All allocations</option>{Object.entries(ALLOC).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <span className="mut sm" style={{ marginLeft: 'auto' }}>{list ? `${list.length} of ${total} items` : ''}</span>
        <button className="btn" onClick={() => setModal({ kind: 'refill' })}>🧯 Send for refill</button>
        <button className="btn" onClick={() => setModal({ kind: 'import' })}>⬆ Bulk import</button>
        {list?.some((e) => !e.prints) && <button className="btn" onClick={() => { setSel(new Set(list.filter((e) => !e.prints).map((e) => e.eqId))); setModal({ kind: 'bprint' }); }}>🖨 Print new QRs ({list.filter((e) => !e.prints).length})</button>}
        <button className="btn" onClick={() => setModal({ kind: 'interval' })} disabled={!list?.length}>Set refill / HPT interval</button>
        <button className="btn" onClick={() => setModal({ kind: 'typeiv' })}>Defaults by type</button>
        <button className="btn p" onClick={() => setModal({ kind: 'form' })}>+ Register (manual)</button>
      </div>
      {err && <p className="err">{err}</p>}
      {sel.size > 0 && (
        <div className="row warnbox" style={{ alignItems: 'center' }}>
          <b>{sel.size} selected</b>
          <button className="btn p" onClick={() => setModal({ kind: 'bprint' })}>🖨 Print QR labels</button>
          <button className="btn" onClick={() => setModal({ kind: 'bcheck' })}>✓ Mark checked (OK)</button>
          <button className="btn" onClick={() => setModal({ kind: 'bdel' })}>🗑 Delete selected</button>
          <button className="btn" onClick={() => setSel(new Set())}>Clear selection</button>
        </div>
      )}

      <div className="panel glass">
        <div className="scroll">
          <table className="stack">
            <thead><tr><th><input type="checkbox" aria-label="Select all" checked={!!list?.length && list.every((e) => sel.has(e.eqId))} onChange={(ev) => setSel(ev.target.checked ? new Set((list || []).map((e) => e.eqId)) : new Set())} style={{ width: 18, height: 18 }} /></th><th>QR</th><th>ID</th><th>Type</th><th>Cap.</th><th>Allocation</th><th>Shop</th><th>Location</th><th>Monthly check</th><th>Next refill</th><th>Next HPT</th><th>Status</th><th></th><th></th></tr></thead>
            <tbody>
              {!list ? <tr><td colSpan={14} className="empty">Loading…</td></tr>
                : list.length ? list.map((e) => (
                  <tr key={e.eqId}>
                    <td data-l="Select"><input type="checkbox" aria-label={`Select ${e.eqId}`} checked={sel.has(e.eqId)} onChange={() => setSel((o) => { const n = new Set(o); n.has(e.eqId) ? n.delete(e.eqId) : n.add(e.eqId); return n; })} style={{ width: 18, height: 18 }} /></td>
                    <td data-l="QR"><div style={{ background: '#fff', borderRadius: 6, padding: 2, width: 48 }}><QrImage eqId={e.eqId} size={44} scale={3} /></div></td>
                    <td data-l="ID"><b>{e.eqId}</b></td>
                    <td data-l="Type">{e.type}</td>
                    <td data-l="Cap.">{e.cap || '—'}</td>
                    <td data-l="Allocation"><AllocTag e={e} /></td>
                    <td data-l="Shop">{e.shop}</td>
                    <td data-l="Location">{e.location}</td>
                    <td data-l="Check"><Timer s={e.status} /></td>
                    <td data-l="Next refill"><Due d={e.refill} /></td>
                    <td data-l="Next HPT"><Due d={e.hpt} /></td>
                    <td data-l="Status"><Tag tone={e.status.tone}>{e.status.label}</Tag></td>
                    <td><button className="btn sm" style={{ whiteSpace: 'nowrap' }} onClick={() => move(e)}>{e.alloc === 'use' ? '🧯 Send for refill' : e.alloc === 'spare' ? '🔁 Install' : '✅ Back'}</button></td>
                    <td>
                      <Dots items={[['open', 'Open / inspect'], ['move', e.alloc === 'use' ? 'Send for refill / interchange' : e.alloc === 'spare' ? 'Install this spare' : 'Back from refill'], ['qr', 'View / print QR'], ['re', 'Reprint QR'], ['his', 'History'], ['add', 'Add new'], ['edit', 'Edit'], ['del', 'Delete', true]]}
                        onPick={(a) => {
                          if (a === 'open') onOpen(e.eqId); else if (a === 'move') move(e); else if (a === 'qr') setModal({ kind: 'qr', eq: e });
                          else if (a === 're') setModal({ kind: 'reprint', eq: e }); else if (a === 'his') onHistory(e.eqId);
                          else if (a === 'add') setModal({ kind: 'form' }); else if (a === 'edit') setModal({ kind: 'form', eq: e }); else setModal({ kind: 'delete', eq: e });
                        }} />
                    </td>
                  </tr>
                )) : <tr><td colSpan={14} className="empty">{shop || type || alloc ? 'No equipment matches the filter.' : 'No equipment yet. Use “Bulk import” or “+ Register (manual)”.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {modal?.kind === 'form' && <EqForm eq={modal.eq} masters={masters} setMasters={setMasters} onClose={close}
        onSaved={(eq, isNew) => { changed(isNew ? '' : `${eq.eqId} updated`); if (isNew) setModal({ kind: 'qr', eq }); else close(); }} />}
      {modal?.kind === 'qr' && <QrModal eq={modal.eq} onClose={close} onReprint={() => setModal({ kind: 'reprint', eq: modal.eq })} />}
      {modal?.kind === 'reprint' && <Reprint eq={modal.eq} onClose={close} onDone={(eq) => { changed('Reprint logged'); setModal({ kind: 'qr', eq }); }} />}
      {modal?.kind === 'delete' && <DeleteEq eq={modal.eq} onClose={close} onDone={() => { changed(`${modal.eq.eqId} deleted`); close(); }} />}
      {modal?.kind === 'refill' && <SendRefill prefId={modal.eq?.eqId} onClose={close} onDone={(m) => { close(); changed(m); }} />}
      {modal?.kind === 'install' && <InstallSpare spare={modal.eq} onClose={close} onDone={(m) => { close(); changed(m); }} />}
      {modal?.kind === 'back' && <BackFromRefill eq={modal.eq} onClose={close} onDone={(m) => { close(); changed(m); }} />}
      {modal?.kind === 'interval' && <BulkInterval list={list || []} filterText={[shop || 'all shops', type || 'all types', alloc ? ALLOC[alloc] : ''].filter(Boolean).join(', ')} onClose={close} onDone={(m) => { close(); changed(m); }} />}
      {modal?.kind === 'bprint' && <BulkPrint items={(list || []).filter((e) => sel.has(e.eqId))} onClose={close} onDone={(m) => { close(); setSel(new Set()); changed(m); }} />}
      {modal?.kind === 'bcheck' && <BulkCheck ids={[...sel]} onClose={close} onDone={(m) => { close(); setSel(new Set()); changed(m); }} />}
      {modal?.kind === 'bdel' && <BulkDelete ids={[...sel]} onClose={close} onDone={(m) => { close(); setSel(new Set()); changed(m); }} />}
      {modal?.kind === 'typeiv' && <TypeIntervals setMasters={setMasters} onClose={close} onDone={(m) => { close(); changed(m); }} />}
      {modal?.kind === 'import' && <BulkImport onClose={close} onDone={(m) => { close(); api.get('/masters').then((r) => setMasters(r.data)); changed(m); }} />}
    </div>
  );
}

/* ---------- dropdown with 3-dot Add / Edit / Delete ---------- */
function MasterSelect({ kind, label, value, onChange, options, shop, setMasters }) {
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const lower = label.toLowerCase();
  function pick(mode) {
    setErr('');
    if (kind === 'location' && !shop) return setEdit({ mode: 'msg', text: 'Select shop first.' });
    if (mode !== 'add' && !value) return setEdit({ mode: 'msg', text: `Select a ${lower} in the dropdown first.` });
    setEdit({ mode, text: mode === 'edit' ? value : '' });
  }
  async function save() {
    setBusy(true); setErr('');
    try {
      let r;
      if (edit.mode === 'add') r = await api.post(`/masters/${kind}`, { value: edit.text, shop });
      else if (edit.mode === 'edit') r = await api.put(`/masters/${kind}`, { old: value, value: edit.text, shop });
      else r = await api.delete(`/masters/${kind}`, { params: { value, shop } });
      setMasters(r.data); onChange(edit.mode === 'del' ? '' : edit.text.trim()); setEdit(null);
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }
  return (
    <div>
      <label htmlFor={`m-${kind}`}>{label}</label>
      <div className="sel">
        <select id={`m-${kind}`} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Select {lower}</option>{options.map((o) => <option key={o}>{o}</option>)}
        </select>
        <Dots label={`${label} options`} items={[['add', 'Add new'], ['edit', 'Edit selected'], ['del', 'Delete selected', true]]} onPick={pick} />
      </div>
      {edit && (
        <div className="inl">
          {edit.mode === 'msg' ? <><span className="err">{edit.text}</span> <button type="button" className="btn sm" onClick={() => setEdit(null)}>OK</button></>
            : edit.mode === 'del' ? <>Delete {lower} “<b>{value}</b>”?<div className="row" style={{ marginTop: 8 }}><button type="button" className="btn sm" onClick={() => setEdit(null)}>Cancel</button><button type="button" className="btn sm p" onClick={save} disabled={busy}>Delete</button></div></>
              : <div className="row">
                <input autoFocus value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} placeholder={`${edit.mode === 'add' ? 'New' : 'Rename'} ${lower}${kind === 'location' ? ' (e.g. Pillar P-4)' : ''}`} style={{ flex: 1 }} />
                <button type="button" className="btn sm" onClick={() => setEdit(null)}>Cancel</button>
                <button type="button" className="btn sm p" onClick={save} disabled={busy}>Save</button>
              </div>}
          {err && <div className="err" style={{ minHeight: 0 }}>{err}</div>}
        </div>
      )}
    </div>
  );
}

function DueBlock({ k, label, f, setF }) {
  const lw = label === 'HPT' ? 'HPT' : label.toLowerCase();
  const next = nextDueYmd(f[k + 'Done'], f[k + 'Int'], f[k + 'Custom']);
  const set = (key) => (e) => setF({ ...f, [key]: e.target.value });
  return (
    <div className="inl" style={{ marginTop: 14 }}>
      <b>{label}</b>
      <div className="f2">
        <div><label htmlFor={k + 'Done'}>Last {lw} date</label><input type="date" id={k + 'Done'} value={f[k + 'Done']} onChange={set(k + 'Done')} /></div>
        <div><label htmlFor={k + 'Int'}>Next {lw} after</label>
          <select id={k + 'Int'} value={f[k + 'Int']} onChange={set(k + 'Int')}>{INTERVALS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        {f[k + 'Int'] === 'custom' && <div><label htmlFor={k + 'Custom'}>Next {lw} date</label><input type="date" id={k + 'Custom'} value={f[k + 'Custom']} onChange={set(k + 'Custom')} /></div>}
      </div>
      <p className="sm" style={{ margin: '8px 0 0' }}>{next ? <>Next {lw} due: <b>{fd(next)}</b> ({daysUntil(next) < 0 ? <span style={{ color: '#ff8a80' }}>overdue {-daysUntil(next)} days</span> : `in ${daysUntil(next)} days`})</> : <span className="mut">Enter the last date and choose the interval to get the next due date.</span>}</p>
    </div>
  );
}

function EqForm({ eq, masters, setMasters, onClose, onSaved }) {
  const [f, setF] = useState({
    type: eq?.type || '', cap: eq?.cap || '', alloc: eq?.alloc || 'use', shop: eq?.shop || '', location: eq?.location || '',
    refillDone: eq?.refillDone || '', refillInt: eq?.refillInt || '', refillCustom: eq?.refillCustom || '',
    hptDone: eq?.hptDone || '', hptInt: eq?.hptInt || '', hptCustom: eq?.hptCustom || '',
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const locs = masters.locations.filter((l) => l.shop === f.shop).map((l) => l.name);
  const setAlloc = (a) => {
    const spareStore = a === 'spare' && masters.locations.some((l) => l.shop === 'Stores' && l.name === 'Fire spare rack');
    setF({ ...f, alloc: a, ...(spareStore ? { shop: 'Stores', location: 'Fire spare rack' } : {}) });
  };
  async function submit(e) {
    e.preventDefault();
    if (!f.type || !f.cap || !f.shop || !f.location) return setErr('Select type, capacity, shop and location (use ⋮ → Add new if missing).');
    setBusy(true); setErr('');
    try {
      const r = eq ? await api.put('/equipment', { id: eq.eqId, ...f }) : await api.post('/equipment', f);
      onSaved(r.data, !eq);
    } catch (ex) { setErr(errMsg(ex)); } finally { setBusy(false); }
  }
  return (
    <Modal onClose={onClose} wide>
      <h2>{eq ? `Edit ${eq.eqId}` : 'Register new equipment'}</h2>
      {!eq && <p className="mut sm" style={{ margin: 0 }}>ID & QR are generated in the plant format (e.g. AMB/U1/ABC/10/121). The check timer starts today.</p>}
      <form onSubmit={submit}>
        <div className="f2">
          <MasterSelect kind="type" label="Type" value={f.type} onChange={(v) => setF({ ...f, type: v })} options={masters.types} setMasters={setMasters} />
          <MasterSelect kind="cap" label="Capacity" value={f.cap} onChange={(v) => setF({ ...f, cap: v })} options={masters.caps} setMasters={setMasters} />
        </div>
        <label htmlFor="alloc">Allocation</label>
        <select id="alloc" value={f.alloc} onChange={(e) => setAlloc(e.target.value)}>
          <option value="use">In use — fixed at a location</option>
          <option value="spare">Spare — kept in store for replacement</option>
          {eq?.alloc === 'refill' && <option value="refill">Sent for refill</option>}
        </select>
        <MasterSelect kind="shop" label="Shop" value={f.shop} onChange={(v) => setF({ ...f, shop: v, location: '' })} options={masters.shops} setMasters={setMasters} />
        <MasterSelect kind="location" label="Exact location" value={f.location} onChange={(v) => setF({ ...f, location: v })} options={locs} shop={f.shop} setMasters={setMasters} />
        <p className="mut sm" style={{ margin: '8px 0 0' }}>{f.alloc === 'spare' ? 'Spare: choose the store where it is kept, e.g. Stores → Fire spare rack.' : 'In use: choose the exact place where it is installed.'}</p>
        <DueBlock k="refill" label="Refill" f={f} setF={setF} />
        <DueBlock k="hpt" label="HPT" f={f} setF={setF} />
        <div className="err">{err}</div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn p" disabled={busy}>{eq ? 'Save changes' : 'Register & generate QR'}</button>
        </div>
      </form>
    </Modal>
  );
}

function QrModal({ eq, onClose, onReprint }) {
  return (
    <Modal onClose={onClose}>
      <h2>QR tag · {eq.eqId}</h2>
      <div style={{ display: 'grid', placeItems: 'center', margin: '10px 0' }}>
        <div className="label print-area">
          <img className="lblogo" src={AMBER_LOGO} alt="Amber" />
          <h3>FIRE SAFETY EQUIPMENT</h3>
          <div style={{ display: 'flex', justifyContent: 'center', margin: '6px 0' }}><QrImage eqId={eq.eqId} size={170} /></div>
          <div className="id">{eq.eqId}</div>
          <div style={{ fontSize: 13 }}>{eq.type} {eq.cap}</div>
          <div style={{ fontSize: 12, color: '#555' }}>{eq.shop} — {eq.location}</div>
          <div style={{ fontSize: 11, marginTop: 6, color: '#777' }}>Scan to inspect · Amber {eq.plant}</div>
        </div>
      </div>
      <p className="mut sm">Printed {eq.prints || 0} time{eq.prints === 1 ? '' : 's'}. The first print is free; any further print is a reprint and needs a reason.</p>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={onClose}>Close</button>
        <button className="btn" onClick={onReprint}>Reprint…</button>
        {(eq.prints || 0) <= 1 && <button className="btn p" onClick={() => window.print()}>Print label</button>}
      </div>
    </Modal>
  );
}

function Reprint({ eq, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [err, setErr] = useState('');
  async function submit(e) {
    e.preventDefault();
    if (!reason) return setErr('Select a reason.');
    if (reason === 'Other' && !remarks.trim()) return setErr('Write the reason in remarks.');
    try { const r = await api.post('/equipment/reprint', { id: eq.eqId, reason, remarks }); onDone(r.data); setTimeout(() => window.print(), 300); } catch (ex) { setErr(errMsg(ex)); }
  }
  return (
    <Modal onClose={onClose}>
      <h2>Reprint QR · {eq.eqId}</h2>
      <p className="mut sm">Reason is required. Every reprint is logged with your name and time.</p>
      <form onSubmit={submit}>
        <label htmlFor="rw">Reason</label>
        <select id="rw" value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Select reason</option>{REASONS.map((r) => <option key={r}>{r}</option>)}</select>
        <label htmlFor="rt">Remarks</label>
        <textarea id="rt" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        <div className="err">{err}</div>
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn p">Log reprint & print</button></div>
      </form>
    </Modal>
  );
}

function DeleteEq({ eq, onClose, onDone }) {
  const [err, setErr] = useState('');
  return (
    <Modal onClose={onClose}>
      <h2>Delete {eq.eqId}?</h2>
      <p className="mut">Removes the equipment and its QR from the register. Inspection history is kept for audit.</p>
      <div className="err">{err}</div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn p" onClick={async () => { try { await api.delete('/equipment', { params: { id: eq.eqId } }); onDone(); } catch (e) { setErr(errMsg(e)); } }}>Delete</button>
      </div>
    </Modal>
  );
}

/* ---------- bulk QR labels: A4 sheet, 3 x 4 labels per page ---------- */
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
async function printLabels(items) {
  const qrs = await Promise.all(items.map((e) => QRCode.toDataURL(qrLink(e.eqId), { errorCorrectionLevel: 'M', margin: 1, scale: 8 })));
  const logo = AMBER_LOGO;
  const cells = items.map((e, i) => `<div class="lb"><img class="logo" src="${logo}" alt="Amber"><h3>FIRE SAFETY EQUIPMENT</h3><img src="${qrs[i]}"><div class="id">${esc(e.eqId)}</div><div class="t">${esc(e.type)} ${esc(e.cap)}</div><div class="l">${esc(e.shop)} — ${esc(e.location)}</div><div class="f">Scan to inspect · Amber ${esc(e.plant)}</div></div>`).join('');
  const html = `<!doctype html><html><head><title>QR labels</title><style>
    @page{size:A4;margin:8mm}*{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;color:#111}
    .g{display:grid;grid-template-columns:repeat(3,1fr);gap:4mm}
    .lb{border:2px solid #d0211a;border-radius:3mm;padding:2.5mm;text-align:center;height:66mm;break-inside:avoid;page-break-inside:avoid;overflow:hidden}
    h3{margin:0;color:#d0211a;font-size:9pt}img{width:34mm;height:34mm;display:block;margin:1mm auto;image-rendering:pixelated}img.logo{width:auto;height:7mm;margin:0 auto 1mm;image-rendering:auto}
    .id{font-weight:700;font-size:10.5pt}.t{font-size:8.5pt}.l{font-size:7.5pt;color:#444;line-height:1.2;max-height:2.4em;overflow:hidden}.f{font-size:6.5pt;color:#777;margin-top:1mm}
  </style></head><body><div class="g">${cells}</div></body></html>`;
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0';
  document.body.appendChild(f);
  f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
  // wait until the logo and all QR images are loaded
  await Promise.all([...f.contentDocument.images].map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; }))));
  await new Promise((r) => setTimeout(r, 200));
  f.contentWindow.focus(); f.contentWindow.print();
  setTimeout(() => f.remove(), 60000);
}

function LabelPreview({ items }) {
  return (
    <div style={{ background: '#e9ecf2', borderRadius: 12, padding: 12, maxHeight: '55vh', overflow: 'auto', marginTop: 10 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 10 }}>
        {items.map((e) => (
          <div key={e.eqId} style={{ background: '#fff', color: '#111', border: '2px solid #d0211a', borderRadius: 8, padding: 8, textAlign: 'center' }}>
            <img src={AMBER_LOGO} alt="Amber" style={{ height: 20, width: 'auto', display: 'block', margin: '0 auto 2px' }} />
            <div style={{ color: '#d0211a', fontWeight: 700, fontSize: 10 }}>FIRE SAFETY EQUIPMENT</div>
            <div style={{ display: 'flex', justifyContent: 'center', margin: '4px 0' }}><QrImage eqId={e.eqId} size={96} scale={4} /></div>
            <div style={{ fontWeight: 700, fontSize: 12 }}>{e.eqId}</div>
            <div style={{ fontSize: 11 }}>{e.type} {e.cap}</div>
            <div style={{ fontSize: 10, color: '#444', lineHeight: 1.2 }}>{e.shop} — {e.location}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function BulkPrint({ items, onClose, onDone }) {
  const fresh = items.filter((e) => !e.prints), done = items.filter((e) => e.prints);
  const [onlyNew, setOnlyNew] = useState(fresh.length > 0);
  const [reason, setReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const pick = onlyNew ? fresh : items;
  const needReason = !onlyNew && done.length > 0;
  const pages = Math.ceil(pick.length / 12);
  async function go() {
    if (needReason && !reason) return setErr('Select a reprint reason.');
    if (needReason && reason === 'Other' && !remarks.trim()) return setErr('Write the reason in remarks.');
    setBusy(true); setErr('');
    try {
      let msg;
      try {
        const r = await api.post('/equipment/bulk-print', { ids: pick.map((e) => e.eqId), reason, remarks });
        msg = `${r.data.printed} QR labels sent to print${r.data.reprinted ? ` (${r.data.reprinted} reprints logged)` : ''}`;
      } catch (e) {
        if (e.response?.status !== 404) throw e;
        msg = `${pick.length} QR labels sent to print (print log needs the backend update)`;
      }
      await printLabels(pick);
      onDone(msg);
    } catch (e) { setErr(errMsg(e)); setBusy(false); }
  }
  return (
    <Modal onClose={onClose} wide>
      <h2>Print QR labels — preview</h2>
      <p className="mut sm">{pick.length} label{pick.length === 1 ? '' : 's'} · A4, 12 per page (3 × 4) · {pages} page{pages === 1 ? '' : 's'}. In the print window choose your printer, or <b>“Save as PDF”</b> to keep a copy. Use “Actual size / 100%”.</p>
      <p><Tag tone="ok">{fresh.length} never printed</Tag> {done.length > 0 && <Tag tone="due">{done.length} already printed</Tag>}</p>
      {fresh.length > 0 && done.length > 0 && (
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} style={{ width: 18, height: 18 }} /> Print only the {fresh.length} never-printed labels
        </label>
      )}
      {needReason && <>
        <label htmlFor="bpr">Reprint reason for the {done.length} already printed (logged)</label>
        <select id="bpr" value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Select reason</option>{REASONS.map((r) => <option key={r}>{r}</option>)}</select>
        {reason === 'Other' && <><label htmlFor="bpm">Remarks</label><input id="bpm" value={remarks} onChange={(e) => setRemarks(e.target.value)} /></>}
      </>}
      {pick.length > 0 ? <LabelPreview items={pick} /> : <p className="mut">Nothing selected to print.</p>}
      <div className="err">{err}</div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn p" disabled={busy || !pick.length} onClick={go}>{busy ? 'Opening print…' : `🖨 Print / Save PDF (${pick.length})`}</button>
      </div>
    </Modal>
  );
}

function BulkCheck({ ids, onClose, onDone }) {
  const today = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const [remark, setRemark] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true); setErr('');
    try { const r = await api.post('/equipment/bulk-check', { ids, date, remark }); onDone(`${r.data.updated} marked checked on ${fd(date)}${r.data.skipped ? `, ${r.data.skipped} skipped (at refill)` : ''}`); }
    catch (e) { setErr(errMsg(e)); setBusy(false); }
  }
  return (
    <Modal onClose={onClose}>
      <h2>Mark {ids.length} item{ids.length > 1 ? 's' : ''} as checked (OK)</h2>
      <p className="mut sm">Use this for checks already done on paper. Each item gets an OK inspection on this date (no photo, marked “bulk” in History). If the date is in this month they turn green “Done this month”.</p>
      <label htmlFor="bcd">Check date</label>
      <input id="bcd" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
      <label htmlFor="bcr">Remark (optional)</label>
      <input id="bcr" value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="e.g. Monthly round by EHS, paper sheet" />
      <div className="err">{err}</div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn p" disabled={busy || !date} onClick={go}>{busy ? 'Saving…' : 'Mark checked'}</button>
      </div>
    </Modal>
  );
}

function BulkDelete({ ids, onClose, onDone }) {
  const [txt, setTxt] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal onClose={onClose}>
      <h2>Delete {ids.length} item{ids.length > 1 ? 's' : ''}?</h2>
      <p className="mut sm">Removes them and their QR codes from the register. Inspection history is kept. This cannot be undone.</p>
      <p className="sm" style={{ maxHeight: 90, overflow: 'auto' }}>{ids.slice(0, 30).join(', ')}{ids.length > 30 ? ` … +${ids.length - 30} more` : ''}</p>
      <label htmlFor="bdc">Type <b>DELETE</b> to confirm</label>
      <input id="bdc" value={txt} onChange={(e) => setTxt(e.target.value)} autoCapitalize="characters" autoComplete="off" placeholder="DELETE" />
      <div className="err">{err}</div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn p" disabled={busy || txt.trim().toUpperCase() !== 'DELETE'} onClick={async () => {
          setBusy(true); setErr('');
          try { const r = await api.post('/equipment/bulk-delete', { ids, confirm: txt.trim().toUpperCase() }); onDone(`${r.data.deleted} items deleted`); }
          catch (e) { setErr(errMsg(e)); setBusy(false); }
        }}>{busy ? 'Deleting…' : 'Delete'}</button>
      </div>
    </Modal>
  );
}

function TypeIntervals({ setMasters, onClose, onDone }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [newType, setNewType] = useState('');
  const opts = INTERVALS.filter(([k]) => k && k !== 'custom');
  useEffect(() => { api.get('/equipment/type-intervals').then((r) => setRows(r.data)).catch((e) => setErr(errMsg(e))); }, []);
  async function addType() {
    const v = newType.trim();
    if (!v) return;
    setErr('');
    try {
      const m = await api.post('/masters/type', { value: v });
      setMasters(m.data);
      const r = await api.get('/equipment/type-intervals');
      // keep what was already changed on screen, add the new row
      setRows((old) => r.data.map((x) => old?.find((o) => o.type === x.type) || x));
      setNewType('');
    } catch (e) { setErr(errMsg(e)); }
  }
  const upd = (i, k, v) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <Modal onClose={onClose} wide>
      <h2>Refill / HPT interval by type</h2>
      <p className="mut sm">Used for every item that has no interval of its own: next date = last refill / HPT date + this interval. The group rows (ABC, CO2, Foam, Water, Clean Agent, K-Type) cover every type with that word in its name (e.g. “Mechanical Foam 9L”, “AFFF”, “DCP”, “FM-200”). A row for an exact type overrides its group, and an interval set on an item (Edit, or “Set refill / HPT interval”) overrides both. Need another type? Add it below — it is also added to the Type list.</p>
      {!rows ? <p className="mut">Loading…</p> : (
        <table className="stack">
          <thead><tr><th>Type</th><th>Refill every</th><th>HPT every</th></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={r.type}><td data-l="Type"><b>{r.type}</b>{r.group && <span className="mut sm"> (all {r.type} types)</span>}</td>
              {['refill', 'hpt'].map((k) => (
                <td key={k} data-l={k === 'hpt' ? 'HPT every' : 'Refill every'}>
                  <select value={r[k] || ''} onChange={(e) => upd(i, k, e.target.value)}>
                    <option value="">Not set</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </td>
              ))}
            </tr>
          ))}</tbody>
        </table>
      )}
      <div className="row" style={{ marginTop: 12 }}>
        <input value={newType} onChange={(e) => setNewType(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addType()} placeholder="New type, e.g. Modular ABC, Clean Agent FK-5-1-12" style={{ flex: 1, minWidth: 200 }} maxLength={40} />
        <button type="button" className="btn" onClick={addType} disabled={!newType.trim()}>+ Add type</button>
      </div>
      <div className="err">{err}</div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn p" disabled={!rows?.length} onClick={async () => {
          try { await api.put('/equipment/type-intervals', { rows }); onDone('Default intervals saved'); } catch (e) { setErr(errMsg(e)); }
        }}>Save</button>
      </div>
    </Modal>
  );
}

function BulkInterval({ list, filterText, onClose, onDone }) {
  const [kind, setKind] = useState('refill');
  const [interval, setIv] = useState('1y');
  const [lastDate, setLastDate] = useState('');
  const [err, setErr] = useState('');
  async function submit(e) {
    e.preventDefault();
    try {
      const r = await api.post('/equipment/bulk-interval', { ids: list.map((x) => x.eqId), kind, interval, lastDate: lastDate || undefined });
      onDone(`${kind === 'hpt' ? 'HPT' : 'Refill'} interval set for ${r.data.updated} items${r.data.skipped ? `, ${r.data.skipped} skipped (no last date)` : ''}`);
    } catch (ex) { setErr(errMsg(ex)); }
  }
  return (
    <Modal onClose={onClose}>
      <h2>Set refill / HPT interval</h2>
      <p className="mut sm">Applies to the <b>{list.length}</b> items in the current filter ({filterText}). Next due date = last date + interval.</p>
      <form onSubmit={submit}>
        <div className="f2">
          <div><label htmlFor="bk">For</label><select id="bk" value={kind} onChange={(e) => setKind(e.target.value)}><option value="refill">Refill</option><option value="hpt">HPT</option></select></div>
          <div><label htmlFor="bi">Interval</label><select id="bi" value={interval} onChange={(e) => setIv(e.target.value)}>{INTERVALS.filter(([v]) => v && v !== 'custom').map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          <div><label htmlFor="bd">Last date (only for items without one — optional)</label><input type="date" id="bd" value={lastDate} onChange={(e) => setLastDate(e.target.value)} /></div>
        </div>
        <div className="err">{err}</div>
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn p">Apply to {list.length} items</button></div>
      </form>
    </Modal>
  );
}

function BulkImport({ onClose, onDone }) {
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState(null);
  const [update, setUpdate] = useState(true);
  const [overwrite, setOverwrite] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [ids, setIds] = useState(new Set());
  useEffect(() => { api.get('/equipment').then((r) => setIds(new Set(r.data.items.map((x) => x.eqId)))).catch(() => {}); }, []);

  function preview(grid) {
    setErr('');
    const p = mapRows(grid || [], ids);
    if (p.err) { setParsed(null); return setErr(p.err); }
    setParsed(p);
  }
  async function onFile(e) {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setFileName(f.name);
    try {
      if (/\.xlsx$/i.test(f.name)) preview(await readSheet(f));
      else if (/\.xls$/i.test(f.name)) setErr('Old .xls format — open it in Excel and “Save As” .xlsx or CSV, or paste the rows below.');
      else preview(splitText(await f.text()));
    } catch { setErr('Could not read this file.'); }
  }
  async function copyHeader() {
    try { await navigator.clipboard.writeText(IMPORT_HEADER.join('\t')); setErr(''); alert('Header copied — paste it in row 1 of a new Excel sheet.'); } catch { setErr('Header: ' + IMPORT_HEADER.join(', ')); }
  }
  const R = parsed?.rows || [];
  const bad = R.filter((r) => r.errs.length), nw = R.filter((r) => !r.errs.length && !r.exists), ex = R.filter((r) => !r.errs.length && r.exists);
  const count = nw.length + ex.length;
  const units = [...new Set(R.map((r) => r.unit).filter(Boolean))];

  async function go() {
    setBusy(true); setErr('');
    try {
      const rows = R.filter((r) => !r.errs.length).map(({ id, location, shop, type, cap, insp, refill, hpt }) => ({ id, location, shop, type, cap, insp, refill, hpt }));
      const r = await api.post('/equipment/import', { rows, update, overwriteLocation: overwrite });
      onDone(`Import done — ${r.data.added} added, ${r.data.updated} updated${r.data.dated ? `, ${r.data.dated} got newer dates` : ''}${r.data.skipped ? `, ${r.data.skipped} unchanged` : ''}${r.data.errors.length ? `, ${r.data.errors.length} errors` : ''}`);
    } catch (e2) { setErr(errMsg(e2)); } finally { setBusy(false); }
  }

  return (
    <Modal onClose={onClose} wide>
      <h2>⬆ Bulk import extinguishers</h2>
      <p className="mut sm">Same columns as the plant sheet: <b>{IMPORT_HEADER.slice(0, 8).join(' · ')}</b>. Optional: <b>HPT Done Date</b>, <b>Shop</b> (if missing, guessed from the location — editable later). Existing FE S.No. are updated, new ones added. Rows without FE S.No. get a new ID.</p>
      <div className="row">
        <label className="btn" style={{ display: 'inline-flex', alignItems: 'center', margin: 0, color: 'var(--ink)' }}>📄 Upload Excel (.xlsx) / CSV<input type="file" accept=".xlsx,.xls,.csv,.txt" onChange={onFile} style={{ display: 'none' }} /></label>
        <button type="button" className="btn" onClick={copyHeader}>Copy template header</button>
        <span className="mut sm">{fileName}</span>
      </div>
      <label htmlFor="impText">…or paste rows from Excel (include the header row)</label>
      <textarea id="impText" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={IMPORT_HEADER.slice(0, 8).join('\t')} />
      <div className="row" style={{ marginTop: 10 }}>
        <button type="button" className="btn" onClick={() => preview(splitText(text))}>Preview</button>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: 0 }}><input type="checkbox" checked={update} onChange={(e) => setUpdate(e.target.checked)} style={{ width: 'auto' }} />Update existing IDs (dates, type, capacity)</label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: 0 }}><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} style={{ width: 'auto' }} />Also overwrite location / shop</label>
      </div>
      {parsed && (<>
        <div className="inl" style={{ marginTop: 12 }}>
          <b>{R.length} rows read</b> · <Tag tone="ok">{nw.length} new</Tag> <Tag tone="new">{ex.length} existing ({update ? (overwrite ? 'update details + location' : 'update details — locations kept') : 'newer dates taken, rest kept'})</Tag> {bad.length > 0 && <Tag tone="ng">{bad.length} with errors (skipped)</Tag>}
          {units.length > 0 && <div className="mut sm" style={{ marginTop: 6 }}>Unit in file: {units.join(', ')} — rows go into your plant.</div>}
        </div>
        <div className="scroll" style={{ maxHeight: 260, marginTop: 10 }}>
          <table>
            <thead><tr><th>Row</th><th>FE S.No.</th><th>Location</th><th>Shop</th><th>Type</th><th>Cap.</th><th>Last insp.</th><th>Refill</th><th>Status</th></tr></thead>
            <tbody>{R.slice(0, 300).map((r) => (
              <tr key={r.line}><td>{r.line}</td><td>{r.id || '(new ID)'}</td><td>{r.location}</td><td>{r.shop}</td><td>{r.type}</td><td>{r.cap}</td><td>{fd(r.insp)}</td><td>{fd(r.refill)}</td>
                <td>{r.errs.length ? <Tag tone="ng">{r.errs.join(', ')}</Tag> : r.exists ? <Tag tone="new">{update ? 'Update' : 'Newer dates only'}</Tag> : <Tag tone="ok">New</Tag>} {r.warn && <Tag tone="due">{r.warn}</Tag>}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </>)}
      <div className="err">{err}</div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={onClose}>Cancel</button>
        {parsed && count > 0 && <button className="btn p" onClick={go} disabled={busy}>{busy ? 'Importing…' : `Import ${count} rows`}</button>}
      </div>
    </Modal>
  );
}
