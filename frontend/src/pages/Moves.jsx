// Spare interchange windows: Send for refill, Install spare, Back from refill
import { useEffect, useState } from 'react';
import api, { errMsg } from '../api';
import { Modal, Tag } from '../components/ui';
import { todayYmd } from '../utils';

function useEquipment() {
  const [list, setList] = useState(null);
  useEffect(() => { api.get('/equipment').then((r) => setList(r.data.items)).catch(() => setList([])); }, []);
  return list;
}
const radioRow = { display: 'flex', gap: 10, alignItems: 'center', margin: '6px 0', cursor: 'pointer', color: 'var(--ink)' };

// 1. shop -> 2. extinguisher going for refill -> 3. which store spare to interchange (or none)
export function SendRefill({ prefId, onClose, onDone }) {
  const list = useEquipment();
  const [shop, setShop] = useState('');
  const [id, setId] = useState(prefId || '');
  const [spareId, setSpareId] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const inUse = (list || []).filter((x) => x.alloc === 'use');
  const shops = [...new Set(inUse.map((x) => x.shop))].sort();
  useEffect(() => { if (list && prefId) { const p = list.find((x) => x.eqId === prefId); if (p) setShop(p.shop); } }, [list, prefId]);
  const items = inUse.filter((x) => x.shop === shop).sort((a, b) => a.location.localeCompare(b.location));
  const old = inUse.find((x) => x.eqId === id);
  const spares = old ? (list || []).filter((x) => x.alloc === 'spare').map((x) => ({ x, m: x.type === old.type && (x.cap || '') === (old.cap || '') })).sort((a, b) => b.m - a.m) : [];
  useEffect(() => { setSpareId(spares.length ? spares[0].x.eqId : ''); }, [id, list]);
  const sp = spares.find((s) => s.x.eqId === spareId)?.x;

  async function confirm() {
    if (!old) return setErr('Select the shop and the extinguisher.');
    setBusy(true); setErr('');
    try {
      const r = await api.post('/moves/send-refill', { id: old.eqId, spareId: spareId || undefined, reason: 'Sent for refill' });
      onDone(r.data.vacant ? `${old.eqId} sent for refill — ${old.location} is vacant` : `${sp.eqId} installed at ${old.location}; ${old.eqId} sent for refill`);
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }

  return (
    <Modal onClose={onClose} wide>
      <h2>🧯 Send for refill</h2>
      <p className="mut sm">Pick the extinguisher going for refill and the store spare that will take its place. The spare’s location changes to the old one automatically.</p>
      {!list ? <p className="mut">Loading…</p> : (<>
        <div className="f2">
          <div><label htmlFor="rfShop">1. From shop</label>
            <select id="rfShop" value={shop} onChange={(e) => { setShop(e.target.value); setId(''); }}>
              <option value="">Select shop</option>{shops.map((s) => <option key={s}>{s}</option>)}
            </select></div>
          <div><label htmlFor="rfItem">2. Extinguisher going for refill</label>
            <select id="rfItem" value={id} onChange={(e) => setId(e.target.value)}>
              <option value="">{shop ? 'Select extinguisher' : 'Select shop first'}</option>
              {items.map((x) => <option key={x.eqId} value={x.eqId}>{x.location} — {x.eqId} ({x.type} {x.cap})</option>)}
            </select></div>
        </div>
        <label>3. Interchange with spare from store</label>
        {!old ? <p className="mut sm" style={{ margin: 0 }}>Select the extinguisher first.</p> : (
          <div>
            {spares.length ? spares.map(({ x, m }) => (
              <label key={x.eqId} className="inl" style={radioRow}>
                <input type="radio" name="sp" checked={spareId === x.eqId} onChange={() => setSpareId(x.eqId)} style={{ width: 'auto' }} />
                <span><b>{x.eqId}</b> · {x.type} {x.cap} · {x.shop} — {x.location} {m ? <Tag tone="ok">same type &amp; capacity</Tag> : <Tag tone="due">different type / capacity</Tag>}</span>
              </label>
            )) : <p className="sm" style={{ color: 'var(--amb)', margin: '4px 0' }}>No spare in store right now.</p>}
            <label className="inl" style={radioRow}>
              <input type="radio" name="sp" checked={spareId === ''} onChange={() => setSpareId('')} style={{ width: 'auto' }} />
              <span>No spare — leave <b>{old.location}</b> without extinguisher until it comes back</span>
            </label>
            <div className="inl">
              <b>After confirm</b>
              <div className="sm" style={{ marginTop: 6 }}>🧯 <b>{old.eqId}</b> → Sent for refill{sp ? ` (kept at ${sp.shop} · ${sp.location} when back)` : ''}</div>
              {sp ? <div className="sm">✅ <b>{sp.eqId}</b> → <b>{old.shop} · {old.location}</b> — In use (location updated)</div>
                : <div className="sm" style={{ color: '#ff8a80' }}>⚠ {old.shop} · {old.location} will have no extinguisher — shown on the dashboard as vacant</div>}
            </div>
          </div>
        )}
      </>)}
      <div className="err">{err}</div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn p" onClick={confirm} disabled={busy || !old}>Confirm — send for refill</button>
      </div>
    </Modal>
  );
}

// Started from a spare: choose the place (in-use cylinder) it replaces
export function InstallSpare({ spare, onClose, onDone }) {
  const list = useEquipment();
  const [id, setId] = useState('');
  const [reason, setReason] = useState('Sent for refill');
  const [err, setErr] = useState('');
  const opts = (list || []).filter((x) => x.alloc === 'use').sort((a, b) => (b.type === spare.type) - (a.type === spare.type) || a.shop.localeCompare(b.shop));
  const old = opts.find((x) => x.eqId === id);
  async function confirm() {
    if (!old) return setErr('Select the location.');
    try { await api.post('/moves/install', { spareId: spare.eqId, id: old.eqId, reason }); onDone(`${spare.eqId} installed at ${old.location}`); } catch (e) { setErr(errMsg(e)); }
  }
  return (
    <Modal onClose={onClose}>
      <h2>Install spare {spare.eqId}</h2>
      <p className="mut sm">Select the location whose cylinder is being removed. This spare takes its place.</p>
      <label htmlFor="isSel">Location / cylinder being replaced</label>
      <select id="isSel" value={id} onChange={(e) => setId(e.target.value)}>
        <option value="">Select…</option>{opts.map((x) => <option key={x.eqId} value={x.eqId}>{x.shop} · {x.location} — {x.eqId} ({x.type} {x.cap})</option>)}
      </select>
      <label htmlFor="isWhy">Why is it removed?</label>
      <select id="isWhy" value={reason} onChange={(e) => setReason(e.target.value)}>{['Sent for refill', 'Damaged / NG', 'Other'].map((r) => <option key={r}>{r}</option>)}</select>
      {old && <div className="inl" style={{ marginTop: 10 }}><div className="sm">✅ <b>{spare.eqId}</b> → <b>{old.shop} · {old.location}</b></div><div className="sm">🔁 <b>{old.eqId}</b> → {spare.shop} · {spare.location} ({reason === 'Sent for refill' ? 'Sent for refill' : 'Spare'})</div></div>}
      <div className="err">{err}</div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={onClose}>Cancel</button><button className="btn p" onClick={confirm}>Confirm swap</button></div>
    </Modal>
  );
}

export function BackFromRefill({ eq, onClose, onDone }) {
  const [to, setTo] = useState(eq.vacant ? 'orig' : 'spare');
  const [date, setDate] = useState(todayYmd());
  const [err, setErr] = useState('');
  async function confirm() {
    try { const r = await api.post('/moves/back', { id: eq.eqId, to, refillDate: date }); onDone(`${eq.eqId} ${r.data.alloc === 'use' ? 'is back at ' + r.data.location : 'is now a spare'}`); } catch (e) { setErr(errMsg(e)); }
  }
  return (
    <Modal onClose={onClose}>
      <h2>{eq.eqId} back from refill</h2>
      {eq.vacant ? (<>
        <p className="mut">Its place <b>{eq.origShop} · {eq.origLocation}</b> is vacant. Where should it go?</p>
        <label className="inl" style={radioRow}><input type="radio" checked={to === 'orig'} onChange={() => setTo('orig')} style={{ width: 'auto' }} />Back to {eq.origShop} · {eq.origLocation} (In use)</label>
        <label className="inl" style={radioRow}><input type="radio" checked={to === 'spare'} onChange={() => setTo('spare')} style={{ width: 'auto' }} />Keep in store as spare</label>
      </>) : <p className="mut">It becomes a <b>Spare</b> at {eq.shop} · {eq.location}, ready for the next interchange.</p>}
      <label htmlFor="bkDate">Refill done date</label>
      <input type="date" id="bkDate" value={date} onChange={(e) => setDate(e.target.value)} />
      <p className="mut sm">The refill date updates and the check timer restarts today.</p>
      <div className="err">{err}</div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={onClose}>Cancel</button><button className="btn p" onClick={confirm}>Confirm</button></div>
    </Modal>
  );
}
