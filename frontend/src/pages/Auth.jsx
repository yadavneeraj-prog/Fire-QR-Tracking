import { useEffect, useState } from 'react';
import api, { errMsg } from '../api';
import { Logo, PwInput } from '../components/ui';

export default function Auth({ onLogin }) {
  const resetToken = new URLSearchParams(window.location.search).get('reset');
  const [view, setView] = useState(resetToken ? 'reset' : 'login');
  const FALLBACK = ['Jhajjar Plant-1', 'Jhajjar Plant-2', 'Kasna (Greater Noida)', 'Dehradun', 'Rajpura', 'Sri City', 'Supa', 'Pune'];
  const [plants, setPlants] = useState(FALLBACK);
  const [server, setServer] = useState('checking'); // checking | ok | down
  const [newPlant, setNewPlant] = useState(false);
  const [f, setF] = useState({ name: '', email: '', plant: '', password: '', password2: '' });
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: typeof v === 'string' ? v : v.target.value }));

  // Render free plan sleeps - the first call can take up to a minute, so retry a few times.
  useEffect(() => {
    let stop = false;
    (async () => {
      for (let i = 0; i < 4 && !stop; i++) {
        try {
          const r = await api.get('/auth/plants');
          if (!stop) { setPlants([...new Set([...FALLBACK, ...r.data])]); setServer('ok'); }
          return;
        } catch { await new Promise((res) => setTimeout(res, 5000)); }
      }
      if (!stop) setServer('down');
    })();
    return () => { stop = true; };
  }, []);
  const go = (v) => { setView(v); setErr(''); setOk(''); };

  async function submit(e) {
    e.preventDefault();
    setErr(''); setOk(''); setBusy(true);
    try {
      if (view === 'login') {
        const r = await api.post('/auth/login', { email: f.email, password: f.password });
        onLogin(r.data);
      } else if (view === 'signup') {
        if (!f.plant) throw { response: { data: { message: 'Please select your plant.' } } };
        if (f.password !== f.password2) throw { response: { data: { message: 'Passwords do not match.' } } };
        const r = await api.post('/auth/signup', { name: f.name, email: f.email, plant: f.plant, password: f.password });
        onLogin(r.data);
      } else if (view === 'forgot') {
        const r = await api.post('/auth/forgot', { email: f.email });
        setOk(r.data.message);
      } else {
        if (f.password !== f.password2) throw { response: { data: { message: 'Passwords do not match.' } } };
        const r = await api.post('/auth/reset', { token: resetToken, password: f.password });
        window.history.replaceState(null, '', '/');
        setView('login'); setOk(r.data.message);
      }
    } catch (ex) {
      setErr(errMsg(ex));
    } finally {
      setBusy(false);
    }
  }

  const back = <button type="button" className="back" onClick={() => go('login')}>← Back to Sign In</button>;

  return (
    <section id="auth">
      <div className="card glass">
        <Logo text={<>AMBER <span className="mut" style={{ fontWeight: 500 }}>Enterprises</span></>} />
        <form onSubmit={submit}>
          {view === 'login' && <>
            <h1>Fire Extinguisher Tracking</h1>
            <p className="mut sm" style={{ margin: 0 }}>Sign in to continue</p>
            <label htmlFor="email">Email</label>
            <input id="email" type="email" value={f.email} onChange={set('email')} autoComplete="username" required />
            <label htmlFor="pass">Password</label>
            <PwInput id="pass" value={f.password} onChange={set('password')} autoComplete="current-password" />
          </>}

          {view === 'signup' && <>
            {back}
            <h1>Create Account</h1>
            {server === 'checking' && <p className="mut sm">Connecting to server… (first open can take up to 1 minute)</p>}
            {server === 'down' && <p className="err">Cannot reach the server. Check VITE_API_URL in Netlify and FRONTEND_URL in Render.</p>}
            <label htmlFor="name">Full Name</label>
            <input id="name" value={f.name} onChange={set('name')} required />
            <label htmlFor="email">Email</label>
            <input id="email" type="email" value={f.email} onChange={set('email')} required />
            <label htmlFor="plant">Plant</label>
            {!newPlant ? (
              <select id="plant" value={f.plant} onChange={(e) => {
                if (e.target.value === '__new') { setNewPlant(true); set('plant')(''); } else set('plant')(e);
              }} required>
                <option value="">Select your plant</option>
                {plants.map((p) => <option key={p}>{p}</option>)}
                <option value="__new">+ Add new plant…</option>
              </select>
            ) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <input id="plant" placeholder="Type new plant name" value={f.plant} onChange={set('plant')} maxLength={60} required style={{ flex: 1 }} />
                <button type="button" className="btn" onClick={() => { setNewPlant(false); set('plant')(''); }}>List</button>
              </div>
            )}
            <label htmlFor="pass">Password</label>
            <PwInput id="pass" value={f.password} onChange={set('password')} autoComplete="new-password" />
            <label htmlFor="pass2">Confirm Password</label>
            <PwInput id="pass2" value={f.password2} onChange={set('password2')} autoComplete="new-password" />
          </>}

          {view === 'forgot' && <>
            {back}
            <h1>Forgot Password</h1>
            <p className="mut sm">Enter your registered email. A reset link will be sent to it.</p>
            <label htmlFor="email">Email</label>
            <input id="email" type="email" value={f.email} onChange={set('email')} required />
          </>}

          {view === 'reset' && <>
            {back}
            <h1>Set New Password</h1>
            <label htmlFor="pass">New Password</label>
            <PwInput id="pass" value={f.password} onChange={set('password')} autoComplete="new-password" />
            <label htmlFor="pass2">Confirm Password</label>
            <PwInput id="pass2" value={f.password2} onChange={set('password2')} autoComplete="new-password" />
          </>}

          <div className="err">{err}</div>
          {ok && <div className="okmsg">{ok}</div>}
          <button className="btn p" style={{ width: '100%', marginTop: 6 }} disabled={busy}>
            {busy ? 'Please wait…' : { login: 'Sign In', signup: 'Sign Up', forgot: 'Send Reset Link', reset: 'Update Password' }[view]}
          </button>
          {view === 'login' && (
            <div className="links"><a onClick={() => go('forgot')}>Forgot password?</a><a onClick={() => go('signup')}>Create account</a></div>
          )}
        </form>
        <div className="foot">Developed by Neeraj Yadav</div>
      </div>
    </section>
  );
}
