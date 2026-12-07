import { useEffect, useState } from 'react';
import api, { errMsg } from '../api';
import { Modal, Tag } from '../components/ui';
import { downloadCsv, dur, fd, ft, fts } from '../utils';

export default function History({ initialQuery, refreshKey }) {
  const [q, setQ] = useState(initialQuery || '');
  const [result, setResult] = useState('');
  const [rows, setRows] = useState(null);
  const [moves, setMoves] = useState([]);
  const [qr, setQr] = useState([]);
  const [photo, setPhoto] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => { setQ(initialQuery || ''); }, [initialQuery]);
  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const p = { q: q || undefined };
        const [a, b, c] = await Promise.all([
          api.get('/inspections', { params: { ...p, result: result || undefined } }),
          api.get('/inspections/moves', { params: p }),
          api.get('/inspections/qrlog', { params: p }),
        ]);
        setRows(a.data); setMoves(b.data); setQr(c.data); setErr('');
      } catch (e) { setErr(errMsg(e)); }
    }, 300);
    return () => clearTimeout(t);
  }, [q, result, refreshKey]);

  async function showPhoto(id) {
    try { const r = await api.get('/inspections/photo', { params: { id } }); setPhoto(r.data.photo); } catch (e) { setErr(errMsg(e)); }
  }
  const timed = (rows || []).filter((i) => i.durationSec != null);
  const avg = timed.length ? timed.reduce((s, i) => s + i.durationSec, 0) / timed.length : null;

  function csv() {
    downloadCsv(`fire-inspections-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['Date', 'ID', 'Type', 'Capacity', 'Shop', 'Location', 'Checked after (days)', 'Scan start', 'Scan end', 'Time taken (sec)', 'Checked by', 'Result', 'NG remark'],
      ...(rows || []).map((i) => [fd(i.checkedAt), i.eqId, i.snapshot?.type, i.snapshot?.cap, i.snapshot?.shop, i.snapshot?.location, i.gapDays, i.startedAt ? fts(i.startedAt) : '', fts(i.checkedAt), i.durationSec ?? '', i.checkedBy, i.result, i.remark]),
    ]);
  }

  return (
    <div>
      <div className="row">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search ID, shop, location, inspector, remark…" style={{ maxWidth: 340 }} />
        <select value={result} onChange={(e) => setResult(e.target.value)} style={{ maxWidth: 160 }}><option value="">All results</option><option>OK</option><option>NG</option></select>
        <button className="btn" style={{ marginLeft: 'auto' }} onClick={csv} disabled={!rows?.length}>Download Excel (CSV)</button>
      </div>
      {err && <p className="err">{err}</p>}

      <div className="panel glass">
        <div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0 }}>Inspection history</h2>{avg != null && <span className="mut sm">Average time per check: {dur(avg)} ({timed.length} checks)</span>}</div>
        <div className="scroll" style={{ marginTop: 12 }}>
          <table className="stack">
            <thead><tr><th>Date</th><th>ID</th><th>Type</th><th>Location at check</th><th>Checked after</th><th>Scan start</th><th>Scan end</th><th>Time taken</th><th>Checked by</th><th>Result</th><th>NG remark</th><th>Photo</th></tr></thead>
            <tbody>
              {!rows ? <tr><td colSpan={12} className="empty">Loading…</td></tr>
                : rows.length ? rows.map((i) => (
                  <tr key={i._id}>
                    <td data-l="Date" style={{ whiteSpace: 'nowrap' }}>{fd(i.checkedAt)}</td>
                    <td data-l="ID"><b>{i.eqId}</b></td>
                    <td data-l="Type">{i.snapshot?.type} {i.snapshot?.cap}</td>
                    <td data-l="Location">{i.snapshot?.shop} · {i.snapshot?.location}</td>
                    <td data-l="Checked after" style={{ whiteSpace: 'nowrap' }}>{i.imported ? 'Imported' : i.gapDays != null ? `${i.gapDays}d after ${i.first ? 'QR' : 'last check'}` : '—'}</td>
                    <td data-l="Scan start" style={{ whiteSpace: 'nowrap' }}>{i.startedAt ? fts(i.startedAt) : '—'}</td>
                    <td data-l="Scan end" style={{ whiteSpace: 'nowrap' }}>{i.imported ? '—' : fts(i.checkedAt)}</td>
                    <td data-l="Time taken" style={{ whiteSpace: 'nowrap' }}><b>{dur(i.durationSec)}</b></td>
                    <td data-l="Checked by">{i.checkedBy}</td>
                    <td data-l="Result"><Tag tone={i.result === 'OK' ? 'ok' : 'ng'}>{i.result}</Tag></td>
                    <td data-l="NG remark">{i.remark}</td>
                    <td data-l="Photo">{i.hasPhoto && <button className="btn sm" onClick={() => showPhoto(i._id)}>View</button>}</td>
                  </tr>
                )) : <tr><td colSpan={12} className="empty">No inspections yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel glass">
        <h2>Spare interchange / movement log</h2>
        <div className="scroll">
          <table className="stack">
            <thead><tr><th>Date & time</th><th>Action</th><th>Cylinder installed</th><th>At location</th><th>Cylinder removed</th><th>Moved to</th><th>Reason</th><th>By</th></tr></thead>
            <tbody>
              {moves.length ? moves.map((m) => (
                <tr key={m._id}>
                  <td data-l="Date & time" style={{ whiteSpace: 'nowrap' }}>{ft(m.at)}</td>
                  <td data-l="Action"><Tag tone={m.action === 'Swap' ? 'new' : m.action === 'Sent for refill' ? 'due' : 'ok'}>{m.action}</Tag></td>
                  <td data-l="Installed"><b>{m.installed || '—'}</b></td><td data-l="At location">{m.place}</td>
                  <td data-l="Removed"><b>{m.removed || '—'}</b></td><td data-l="Moved to">{m.movedTo || '—'}</td>
                  <td data-l="Reason">{m.reason}</td><td data-l="By">{m.by}</td>
                </tr>
              )) : <tr><td colSpan={8} className="empty">No interchanges yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel glass">
        <h2>QR print / reprint log</h2>
        <div className="scroll">
          <table className="stack">
            <thead><tr><th>Date & time</th><th>ID</th><th>Action</th><th>Reason</th><th>By</th></tr></thead>
            <tbody>
              {qr.length ? qr.map((x) => (
                <tr key={x._id}>
                  <td data-l="Date & time" style={{ whiteSpace: 'nowrap' }}>{ft(x.at)}</td><td data-l="ID"><b>{x.eqId}</b></td>
                  <td data-l="Action"><Tag tone={x.action === 'Reprinted' ? 'due' : x.action === 'Deleted' ? 'ng' : 'new'}>{x.action}</Tag></td>
                  <td data-l="Reason">{x.reason}</td><td data-l="By">{x.by}</td>
                </tr>
              )) : <tr><td colSpan={5} className="empty">No QR printed yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {photo && (
        <Modal onClose={() => setPhoto(null)}>
          <img src={photo} alt="Inspection photo" style={{ width: '100%', borderRadius: 12 }} />
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 10 }}><button className="btn" onClick={() => setPhoto(null)}>Close</button></div>
        </Modal>
      )}
    </div>
  );
}
