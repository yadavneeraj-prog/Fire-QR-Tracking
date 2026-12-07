import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import api, { errMsg } from '../api';
import { AllocTag, CameraModal, Due, QrImage, Tag, Timer } from '../components/ui';
import { dur, fd, ft, fts, idFromQr } from '../utils';
import { SendRefill, InstallSpare, BackFromRefill } from './Moves';

export default function Scan({ openId, user, notify, onDone }) {
  const [scanning, setScanning] = useState(false);
  const [manual, setManual] = useState('');
  const [msg, setMsg] = useState('');
  const [eq, setEq] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [openedAt, setOpenedAt] = useState(null);
  const scanner = useRef(null);

  async function load(id) {
    setEq(null); setLoadErr(''); setMsg('');
    if (!id) return;
    try {
      const r = await api.get('/equipment/item', { params: { id } });
      setEq(r.data);
      setOpenedAt(new Date()); // scan timer starts when the details open
    } catch (e) { setLoadErr(errMsg(e)); }
  }
  useEffect(() => { if (openId) load(openId); }, [openId]);

  async function stop() {
    try { if (scanner.current?.isScanning) await scanner.current.stop(); } catch { /* already stopped */ }
    setScanning(false);
  }
  useEffect(() => () => { stop(); }, []);

  async function startCamera() {
    setMsg(''); setEq(null); setLoadErr('');
    setScanning(true);
    await new Promise((r) => setTimeout(r, 50));
    try {
      scanner.current = new Html5Qrcode('reader');
      await scanner.current.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 240, height: 240 } },
        async (text) => { await stop(); load(idFromQr(text)); }, () => {});
    } catch {
      setScanning(false);
      setMsg('Camera could not start. Allow camera permission for this site, or type the ID.');
    }
  }

  return (
    <div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))' }}>
        <div className="glass" style={{ padding: 18 }}>
          {!scanning ? (
            <button type="button" className="scanbig" style={{ width: '100%', background: 'none', color: 'var(--ink)' }} onClick={startCamera}>
              <svg viewBox="0 0 24 24" fill="none" stroke="#ff4a3f" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><rect x="8" y="8" width="8" height="8" rx="1" /></svg>
              <b style={{ fontSize: 18 }}>Tap to scan QR</b>
              <span className="mut sm">Opens the camera. The scan timer starts when the details open.</span>
            </button>
          ) : (
            <div>
              <div id="reader" />
              <div className="row" style={{ justifyContent: 'center', marginTop: 10 }}><button className="btn" onClick={stop}>Stop camera</button></div>
            </div>
          )}
          {msg && <p className="mut sm" style={{ textAlign: 'center' }}>{msg}</p>}
        </div>
        <div className="glass" style={{ padding: 18 }}>
          <b>QR damaged? Enter ID</b>
          <form className="row" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); load(manual.trim().toUpperCase()); }}>
            <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="e.g. AMB/U1/ABC/10/002" style={{ flex: 1 }} />
            <button className="btn p">Open</button>
          </form>
        </div>
      </div>

      {loadErr && <div className="panel glass"><p style={{ margin: 0, color: '#ff8a80' }}>{loadErr}</p></div>}
      {eq && <Inspect key={eq.eqId + openedAt?.getTime()} eq={eq} openedAt={openedAt} user={user} notify={notify}
        onDone={onDone} onReload={() => load(eq.eqId)} />}
    </div>
  );
}

function Inspect({ eq, openedAt, user, notify, onDone, onReload }) {
  const s = eq.status;
  const [verdict, setVerdict] = useState('');
  const [remark, setRemark] = useState('');
  const [shot, setShot] = useState(null); // { photo, photoAt }
  const [camera, setCamera] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [move, setMove] = useState(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => { if (done) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [done]);

  async function submit() {
    if (!verdict) return setErr('Select OK or NG.');
    if (verdict === 'NG' && !remark.trim()) return setErr('Remark is mandatory for NG.');
    if (!shot) return setErr('Photo is mandatory — tap “Take photo”.');
    setBusy(true); setErr('');
    try {
      const r = await api.post('/inspections', { eqId: eq.eqId, result: verdict, remark, photo: shot.photo, photoAt: shot.photoAt, startedAt: openedAt.toISOString() });
      setDone(r.data);
      notify(`${eq.eqId} — ${verdict}`);
      onDone();
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }

  if (done) {
    return (
      <div className="panel glass">
        <h2 style={{ color: done.result === 'NG' ? '#ff8a80' : 'var(--ok)' }}>{done.result === 'NG' ? 'NG recorded' : 'Marked OK'} · {eq.eqId}</h2>
        <p className="mut" style={{ marginBottom: 0 }}>
          Scan started {fts(done.startedAt)} · Finished {fts(done.checkedAt)} · <b style={{ color: 'var(--ink)' }}>Time at station {dur(done.durationSec)}</b><br />
          Back to green — next check by {fd(done.nextDue)}.
          {done.result === 'NG' && (done.mail === 'sent' ? ' Mail with photo sent to Plant Head and EHS.' : ` Mail not sent (${done.mail}). See Mail Alerts.`)}
        </p>
      </div>
    );
  }

  const a = eq.alloc;
  const moveBtn = a === 'use' ? '🧯 Send for refill / interchange with spare' : a === 'spare' ? '🔁 Install this spare at a location' : '✅ Back from refill';
  return (
    <div className="panel glass">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="clock">⏱ Scan started {fts(openedAt)}</span>
        <span className="sm">Time at station: <b>{dur((now - openedAt) / 1000)}</b></span>
      </div>
      <div className="row" style={{ alignItems: 'flex-start', gap: 16, marginTop: 14 }}>
        <div className="qrbox"><QrImage eqId={eq.eqId} size={130} /></div>
        <div style={{ flex: 1, minWidth: 220 }}>
          <h2 style={{ marginBottom: 6 }}>{eq.eqId} <Tag tone={s.tone}>{s.label}</Tag></h2>
          <div><b>{eq.type} {eq.cap}</b> · <AllocTag e={eq} /></div>
          <div className="mut">{eq.shop} — {eq.location}</div>
          <div className="mut sm">Last check: {s.lastCheckedAt ? `${ft(s.lastCheckedAt)} by ${s.lastBy} (${s.lastResult})` : 'never'}</div>
          <div style={{ marginTop: 6 }}><Timer s={s} /></div>
          <div className="row" style={{ gap: 18, marginTop: 8 }}>
            <div><div className="mut sm">Next refill</div><Due d={eq.refill} /></div>
            <div><div className="mut sm">Next HPT</div><Due d={eq.hpt} /></div>
          </div>
          <div style={{ marginTop: 10 }}><button type="button" className="btn" onClick={() => setMove(a)}>{moveBtn}</button></div>
        </div>
      </div>

      {a === 'refill' ? <p className="mut" style={{ margin: '16px 0 0' }}>This cylinder is at refill — no check needed until it is back.</p> : (
        <>
          <div className="verdict">
            <button type="button" className={'vok' + (verdict === 'OK' ? ' on' : '')} onClick={() => { setVerdict('OK'); setErr(''); }}>OK</button>
            <button type="button" className={'vng' + (verdict === 'NG' ? ' on' : '')} onClick={() => { setVerdict('NG'); setErr(''); }}>NG</button>
          </div>
          {verdict === 'NG' && (<>
            <label htmlFor="rem">NG remark — what is the issue? <span style={{ color: '#ff8a80' }}>*</span></label>
            <textarea id="rem" rows={2} value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="e.g. Pressure gauge in red zone, safety pin missing" />
          </>)}
          <label>Photo of the equipment <span style={{ color: '#ff8a80' }}>* mandatory for OK and NG</span></label>
          <div className="row">
            <button type="button" className="btn" onClick={() => setCamera(true)}>📷 {shot ? 'Retake photo' : 'Take photo'}</button>
            <span className="mut sm">Live camera only · date, time &amp; ID stamped on photo · gallery not allowed</span>
          </div>
          {shot && <img src={shot.photo} alt="Stamped photo" className="photo-big" />}
          <div className="err">{err}</div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn p" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Submit'}</button>
          </div>
        </>
      )}

      {camera && <CameraModal stamp={{ eqId: eq.eqId, user: user.name, place: `${eq.shop} — ${eq.location}`, plant: user.plant }}
        onClose={() => setCamera(false)} onDone={(r) => { setShot(r); setCamera(false); setErr(''); }} />}
      {move === 'use' && <SendRefill prefId={eq.eqId} onClose={() => setMove(null)} onDone={(m) => { setMove(null); notify(m); onDone(); onReload(); }} />}
      {move === 'spare' && <InstallSpare spare={eq} onClose={() => setMove(null)} onDone={(m) => { setMove(null); notify(m); onDone(); onReload(); }} />}
      {move === 'refill' && <BackFromRefill eq={eq} onClose={() => setMove(null)} onDone={(m) => { setMove(null); notify(m); onDone(); onReload(); }} />}
    </div>
  );
}
