import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { qrLink, fd, ALLOC, stampImage, freshPhotoFile, loadImage } from '../utils';
import { AMBER_LOGO } from '../brand';

export function Logo({ text }) {
  return (
    <div className="logo">
      <span className="logo-chip"><img src={AMBER_LOGO} alt="Amber" /></span>
      <span>{text}</span>
    </div>
  );
}

export function Modal({ children, onClose, tone, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={'box' + (tone === 'red' ? ' alarm' : tone === 'yellow' ? ' warnbox' : '')} style={wide ? { width: 'min(860px,100%)' } : undefined}>{children}</div>
    </div>
  );
}

// 3-dot menu: items = [[key, label, danger?]]
export function Dots({ items, onPick, label = 'Actions' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  return (
    <div className="menu" ref={ref}>
      <button type="button" className="dots" aria-label={label} onClick={() => setOpen((o) => !o)}>⋮</button>
      {open && (
        <div className="dd">
          {items.map(([k, l, danger]) => (
            <button type="button" key={k} className={danger ? 'del' : ''} onClick={() => { setOpen(false); onPick(k); }}>{l}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export const Tag = ({ tone, children }) => <span className={`tag t-${tone}`}>{children}</span>;
export const AllocTag = ({ e }) => <Tag tone={e.alloc === 'use' ? 'ok' : e.alloc === 'spare' ? 'new' : 'due'}>{ALLOC[e.alloc || 'use']}{e.vacant ? ' · place vacant' : ''}</Tag>;

export function QrImage({ eqId, size = 150, scale = 6 }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    QRCode.toDataURL(qrLink(eqId), { errorCorrectionLevel: 'M', margin: 2, scale }).then(setSrc).catch(() => setSrc(''));
  }, [eqId, scale]);
  return src ? <img src={src} alt={`QR ${eqId}`} loading="lazy" style={{ width: size, height: size, imageRendering: 'pixelated', display: 'block' }} /> : <div style={{ width: size, height: size }} />;
}

// Monthly check bar: green / yellow / red
export function Timer({ s }) {
  if (!s.active) return <span className="mut sm">Paused — at refill</span>;
  const col = s.zone === 'red' ? 'var(--red)' : s.zone === 'yellow' ? 'var(--amb)' : 'var(--ok)';
  let text, pct;
  if (s.done) { text = <>✓ Checked this month · next cycle in {s.daysLeft}d</>; pct = 100; }
  else if (s.zone === 'red') {
    text = <b style={{ color: '#ff8a80' }}>Pending {s.day} days{s.pendingSince ? ` (since ${fd(s.pendingSince)})` : ''}</b>; pct = 100;
  } else if (!s.pendingSince) { text = <>New · first check by {fd(s.nextDue)}</>; pct = 4; }
  else { text = <>Day <b>{s.day}</b> of {s.redAt} · {s.daysLeft}d to red</>; pct = Math.min(100, Math.max(4, (s.day / s.redAt) * 100)); }
  return (
    <div>
      <div className="sm" style={{ whiteSpace: 'nowrap' }}>{text}</div>
      <div className="bar" style={{ marginTop: 4, maxWidth: 160 }}><i style={{ width: `${pct}%`, background: col }} /></div>
    </div>
  );
}

// Next refill / HPT cell
export function Due({ d }) {
  if (!d.next) return <span className="mut sm">{d.last ? `Done ${fd(d.last)} · set interval` : 'Not set'}</span>;
  const tone = d.daysLeft < 0 ? 'ng' : d.daysLeft <= 7 ? 'due' : 'ok';
  return (
    <div>
      <div className="sm" style={{ whiteSpace: 'nowrap' }}>{fd(d.next)}</div>
      <Tag tone={tone}>{d.daysLeft < 0 ? `Overdue ${-d.daysLeft}d` : d.daysLeft === 0 ? 'Due today' : `in ${d.daysLeft}d`}</Tag>
    </div>
  );
}

export function PwInput({ value, onChange, id, autoComplete }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw">
      <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required />
      <button type="button" className="eye" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? '🙈' : '👁'}</button>
    </div>
  );
}

/*
 * Live camera only. Opens the back camera inside the app; there is no gallery option.
 * If the user refuses camera permission, the phone camera is opened through a file input
 * and any picture older than 2 minutes is rejected.
 * onDone({ photo, photoAt }) — photo is a JPEG data URL with ID, date and time stamped on it.
 */
export function CameraModal({ stamp, onDone, onClose }) {
  const video = useRef(null);
  const [err, setErr] = useState('');
  const [ready, setReady] = useState(false);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    let stream = null, stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
        if (stop) { stream.getTracks().forEach((t) => t.stop()); return; }
        video.current.srcObject = stream;
        await video.current.play().catch(() => {});
        setReady(true);
      } catch {
        setFallback(true);
        setErr('Camera permission was not given. Allow camera access for this site, or use the phone camera below (photos older than 2 minutes are refused).');
      }
    })();
    return () => { stop = true; if (stream) stream.getTracks().forEach((t) => t.stop()); };
  }, []);

  function capture() {
    if (!video.current?.videoWidth) return;
    onDone(stampImage(video.current, stamp));
  }
  async function fromFile(e) {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (!freshPhotoFile(f)) return setErr('Only a photo taken just now with the camera is accepted — gallery / old photos are blocked.');
    try { const im = await loadImage(f); onDone(stampImage(im, stamp)); URL.revokeObjectURL(im.src); } catch { setErr('Could not read the photo.'); }
  }

  return (
    <Modal onClose={onClose}>
      <h2>Take photo · {stamp.eqId}</h2>
      {!fallback && <video ref={video} playsInline muted autoPlay style={{ width: '100%', borderRadius: 12, background: '#000', display: 'block', minHeight: 200 }} />}
      <p className="mut sm">Date, time and ID will be stamped on the photo.</p>
      {err && <p className="err">{err}</p>}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        {fallback ? (
          <label className="btn p" style={{ display: 'inline-flex', alignItems: 'center', margin: 0 }}>
            📷 Open phone camera
            <input type="file" accept="image/*" capture="environment" onChange={fromFile} style={{ display: 'none' }} />
          </label>
        ) : (
          <button type="button" className="btn p" onClick={capture} disabled={!ready}>📸 Capture</button>
        )}
      </div>
    </Modal>
  );
}
