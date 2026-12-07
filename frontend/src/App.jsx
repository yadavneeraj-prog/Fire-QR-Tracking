import { useCallback, useEffect, useRef, useState } from 'react';
import api from './api';
import { Logo, Modal, Tag } from './components/ui';
import { fd } from './utils';
import Auth from './pages/Auth';
import Dashboard from './pages/Dashboard';
import Scan from './pages/Scan';
import Equipment from './pages/Equipment';
import History from './pages/History';
import Alerts from './pages/Alerts';

const TABS = [['dash', 'Dashboard'], ['scan', 'Scan QR'], ['equip', 'Equipment'], ['hist', 'History'], ['alerts', 'Mail Alerts']];
const LIVE_MS = 30000;

// A QR opened with a normal phone camera lands on /scan/<encoded ID>
const scanFromUrl = () => {
  const m = window.location.pathname.match(/^\/scan\/(.+)$/i);
  return m ? decodeURIComponent(m[1]).toUpperCase() : '';
};

export default function App() {
  const [user, setUser] = useState(() => { try { return JSON.parse(localStorage.getItem('fq_user')); } catch { return null; } });
  const [tab, setTab] = useState(scanFromUrl() ? 'scan' : 'dash');
  const [openId, setOpenId] = useState(scanFromUrl());
  const [histQ, setHistQ] = useState('');
  const [dash, setDash] = useState(null);
  const [masters, setMasters] = useState({ shops: [], types: [], caps: [], locations: [] });
  const [popup, setPopup] = useState(null);
  const [toast, setToast] = useState('');
  const [lastSync, setLastSync] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const seen = useRef(new Set());

  const notify = useCallback((m) => { setToast(m); clearTimeout(notify.t); notify.t = setTimeout(() => setToast(''), 3600); }, []);

  function login({ token, user: u }) {
    localStorage.setItem('fq_token', token);
    localStorage.setItem('fq_user', JSON.stringify(u));
    seen.current = new Set();
    setUser(u);
  }
  function logout() {
    localStorage.removeItem('fq_token');
    localStorage.removeItem('fq_user');
    setUser(null); setDash(null);
  }
  useEffect(() => {
    window.addEventListener('fq-logout', logout);
    return () => window.removeEventListener('fq-logout', logout);
  }, []);

  // Live dashboard + yellow / red pop-up (each item and zone shown once per session)
  const refresh = useCallback(async () => {
    try {
      const r = await api.get('/dashboard');
      setDash(r.data);
      setLastSync(new Date());
      const all = [...r.data.red.map((x) => ({ ...x, z: 'red' })), ...r.data.yellow.map((x) => ({ ...x, z: 'yellow' }))];
      if (all.some((x) => !seen.current.has(x.eqId + x.z))) {
        all.forEach((x) => seen.current.add(x.eqId + x.z));
        setPopup({ red: r.data.red, yellow: r.data.yellow, redAt: r.data.set.redAt });
      }
    } catch { /* keep last data */ }
  }, []);

  useEffect(() => {
    if (!user) return;
    refresh();
    api.get('/masters').then((r) => setMasters(r.data)).catch(() => {});
    const t = setInterval(refresh, LIVE_MS);
    return () => clearInterval(t);
  }, [user, refresh]);

  const changed = () => { refresh(); setRefreshKey((k) => k + 1); };
  const go = (t) => { setTab(t); if (t !== 'scan') { setOpenId(''); if (window.location.pathname !== '/') window.history.replaceState(null, '', '/'); } window.scrollTo(0, 0); };
  const openEq = (id) => { setPopup(null); setOpenId(id); setTab('scan'); window.scrollTo(0, 0); };

  if (!user) return <Auth onLogin={login} />;

  const PopTable = ({ list }) => (
    <div className="scroll">
      <table className="stack">
        <thead><tr><th>ID</th><th>Shop</th><th>Location</th><th>Last check</th><th>Day</th></tr></thead>
        <tbody>{list.slice(0, 12).map((e) => (
          <tr key={e.eqId}><td data-l="ID"><b>{e.eqId}</b></td><td data-l="Shop">{e.shop}</td><td data-l="Location">{e.location}</td>
            <td data-l="Last check">{e.lastCheckedAt ? fd(e.lastCheckedAt) : 'Never'}</td><td data-l="Day"><Tag tone={e.age >= popup.redAt ? 'ng' : 'due'}>Day {e.age}</Tag></td></tr>
        ))}</tbody>
      </table>
      {list.length > 12 && <p className="mut sm">+ {list.length - 12} more — see Dashboard.</p>}
    </div>
  );

  return (
    <section>
      <header>
        <Logo text="Fire Extinguisher Tracking" />
        <div className="who">
          <span className="live">Live{lastSync ? ` · ${lastSync.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}</span>
          <span className="pill">{user.plant}</span>
          <span>{user.name}</span>
          <button className="btn sm" onClick={logout}>Logout</button>
        </div>
      </header>
      <nav>{TABS.map(([k, l]) => <button key={k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => go(k)}>{l}</button>)}</nav>
      <main>
        {tab === 'dash' && <Dashboard data={dash} onOpen={openEq} />}
        {tab === 'scan' && <Scan openId={openId} user={user} notify={notify} onDone={changed} />}
        {tab === 'equip' && <Equipment masters={masters} setMasters={setMasters} onOpen={openEq} onHistory={(id) => { setHistQ(id); go('hist'); }} notify={notify} refreshKey={refreshKey} onChanged={changed} />}
        {tab === 'hist' && <History initialQuery={histQ} refreshKey={refreshKey} />}
        {tab === 'alerts' && <Alerts notify={notify} />}
        <div className="foot">Developed by Neeraj Yadav</div>
      </main>

      {popup && (
        <Modal tone={popup.red.length ? 'red' : 'yellow'} onClose={() => setPopup(null)}>
          {popup.red.length > 0 && <>
            <h2 style={{ color: '#ff8a80' }}>🔴 {popup.red.length} item{popup.red.length > 1 ? 's' : ''} in RED zone</h2>
            <p className="mut">Not checked within {popup.redAt} days. A mail goes to the Plant Head and EHS every morning until they are checked.</p>
            <PopTable list={popup.red} />
          </>}
          {popup.yellow.length > 0 && <>
            <h2 style={{ color: 'var(--amb)', marginTop: popup.red.length ? 20 : 0 }}>🟡 {popup.yellow.length} item{popup.yellow.length > 1 ? 's' : ''} in YELLOW zone</h2>
            <p className="mut">Check these before day {popup.redAt}, otherwise a mail goes to the Plant Head and EHS.</p>
            <PopTable list={popup.yellow} />
          </>}
          <div className="row" style={{ marginTop: 14, justifyContent: 'flex-end' }}><button className="btn p" onClick={() => setPopup(null)}>OK</button></div>
        </Modal>
      )}
      {toast && <div id="toast">{toast}</div>}
    </section>
  );
}
