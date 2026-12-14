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
          <button className="btn" onClick={() => setModal({ kind: 'bdel' })}>🗑 Delete
