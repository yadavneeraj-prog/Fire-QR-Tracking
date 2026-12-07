import { useEffect, useState } from 'react';
import api, { errMsg } from '../api';
import { Modal, Tag } from '../components/ui';
import { ft } from '../utils';

export default function Alerts({ notify }) {
  const [sum, setSum] = useState(null);
  const [log, setLog] = useState(null);
  const [panel, setPanel] = useState(null); // null | {step:'pin'} | {step:'form', pin, data}
  const [err, setErr] = useState('');

  async function load() {
    try {
      const [a, b] = await Promise.all([api.get('/settings/summary'), api.get('/settings/maillog')]);
      setSum(a.data); setLog(b.data); setErr('');
    } catch (e) { setErr(errMsg(e)); }
  }
  useEffect(() => { load(); }, []);

  async function openPanel() {
    if (!sum?.hasPin) {
      const r = await api.post('/settings/unlock', {});
      setPanel({ step: 'form', pin: '', data: r.data });
    } else setPanel({ step: 'pin' });
  }

  const person = (p) => (p?.email ? `${p.name || '—'} (${p.email})` : 'not set');

  return (
    <div>
      {err && <p className="err">{err}</p>}
      <div className="panel glass" style={{ marginTop: 0 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>Mail recipients &amp; zones</h2>
          <button className="btn sm" onClick={openPanel}>🔒 Edit recipients</button>
        </div>
        {sum && (
          <p className="mut sm" style={{ margin: '10px 0 0' }}>
            Plant Head: <b>{person(sum.plantHead)}</b> · EHS: <b>{person(sum.ehs)}</b><br />Zones: <Tag tone="ok">Green up to day {sum.yellowAfter}</Tag> <Tag tone="due">Yellow day {sum.yellowAfter + 1}–{sum.redAt - 1}</Tag> <Tag tone="ng">Red + mail from day {sum.redAt}</Tag>
          </p>
        )}
      </div>

      <div className="panel glass">
        <h2>Mail log</h2>
        <p className="mut sm" style={{ margin: '-6px 0 10px' }}>Red-zone and refill/HPT-overdue list goes every morning, NG mail (with photo) goes immediately. Failed mails show the reason here.</p>
        <div className="scroll">
          <table className="stack">
            <thead><tr><th>Time</th><th>Type</th><th>To</th><th>Status</th><th>Mail</th></tr></thead>
            <tbody>
              {!log ? <tr><td colSpan={5} className="empty">Loading…</td></tr>
                : log.length ? log.map((m) => (
                  <tr key={m._id}>
                    <td data-l="Time" style={{ whiteSpace: 'nowrap' }}>{ft(m.at)}</td>
                    <td data-l="Type"><Tag tone={m.type === 'Test mail' ? 'new' : 'ng'}>{m.type}</Tag></td>
                    <td data-l="To">{m.to.join(', ') || '—'}</td>
                    <td data-l="Status"><Tag tone={m.status === 'sent' ? 'ok' : 'due'}>{m.status}</Tag>{m.error && <div className="mut sm">{m.error}</div>}</td>
                    <td data-l="Mail"><div className="mail"><div className="sub">{m.subject}</div><div className="body">{m.body}</div></div></td>
                  </tr>
                )) : <tr><td colSpan={5} className="empty">No mails yet. They appear when an item reaches the red zone, refill/HPT is overdue, or an item is marked NG.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {panel?.step === 'pin' && <PinBox onClose={() => setPanel(null)} onOk={(pin, data) => setPanel({ step: 'form', pin, data })} />}
      {panel?.step === 'form' && (
        <Recipients pin={panel.pin} data={panel.data} onClose={() => setPanel(null)}
          onSaved={() => { setPanel(null); load(); notify('Recipients saved'); }}
          onTested={(s) => { load(); notify(s === 'sent' ? 'Test mail sent — check the inbox' : `Test mail ${s} — see Mail log`); }} />
      )}
    </div>
  );
}

function PinBox({ onClose, onOk }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  return (
    <Modal onClose={onClose}>
      <h2>🔒 Enter panel password</h2>
      <form onSubmit={async (e) => {
        e.preventDefault();
        try { const r = await api.post('/settings/unlock', { pin }); onOk(pin, r.data); } catch (ex) { setErr(errMsg(ex)); }
      }}>
        <input type="password" autoFocus value={pin} onChange={(e) => setPin(e.target.value)} />
        <div className="err">{err}</div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn p">Unlock</button>
        </div>
      </form>
    </Modal>
  );
}

function Recipients({ pin, data, onClose, onSaved, onTested }) {
  const [f, setF] = useState({
    hName: data.plantHead?.name || '', hMail: data.plantHead?.email || '',
    eName: data.ehs?.name || '', eMail: data.ehs?.email || '',
    yellow: data.yellowAfter ?? 5, red: data.redAt ?? 10, newPin: '',
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      await api.put('/settings', {
        pin, newPin: f.newPin || undefined, yellowAfter: Number(f.yellow), redAt: Number(f.red),
        plantHead: { name: f.hName, email: f.hMail }, ehs: { name: f.eName, email: f.eMail },
      });
      onSaved();
    } catch (ex) { setErr(errMsg(ex)); } finally { setBusy(false); }
  }

  async function test() {
    setBusy(true);
    try { const r = await api.post('/settings/test-mail', { pin }); onTested(r.data.status); } catch (ex) { setErr(errMsg(ex)); } finally { setBusy(false); }
  }

  return (
    <Modal onClose={onClose}>
      <h2>Mail recipients &amp; zones</h2>
      <form onSubmit={save}>
        <div className="f2">
          <div><label htmlFor="hn">Plant Head name</label><input id="hn" value={f.hName} onChange={set('hName')} /></div>
          <div><label htmlFor="hm">Plant Head email</label><input id="hm" type="email" value={f.hMail} onChange={set('hMail')} /></div>
          <div><label htmlFor="en">EHS name</label><input id="en" value={f.eName} onChange={set('eName')} /></div>
          <div><label htmlFor="em">EHS email</label><input id="em" type="email" value={f.eMail} onChange={set('eMail')} /></div>
          <div><label htmlFor="cy">Green until day (no notification)</label><input id="cy" type="number" min="1" value={f.yellow} onChange={set('yellow')} /></div>
          <div><label htmlFor="cr">Red + mail from day</label><input id="cr" type="number" min="2" value={f.red} onChange={set('red')} /></div>
          <div><label htmlFor="np">{data.hasPin ? 'Change' : 'Set'} panel password</label><input id="np" type="password" value={f.newPin} onChange={set('newPin')} placeholder={data.hasPin ? 'leave blank to keep' : 'required (min 4)'} /></div>
        </div>
        <div className="err">{err}</div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={test} disabled={busy || !data.hasPin}>Send test mail</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn p" disabled={busy}>Save</button>
        </div>
        {!data.hasPin && <p className="mut sm">Save once first, then use “Send test mail”.</p>}
      </form>
    </Modal>
  );
}
