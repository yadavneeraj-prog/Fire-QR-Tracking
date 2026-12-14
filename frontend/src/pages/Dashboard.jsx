import { AllocTag, Due, Tag, Timer } from '../components/ui';

export default function Dashboard({ data, onOpen }) {
  if (!data) return <div className="empty">Loading…</div>;
  const { kpis: k, set, shops, attention } = data;
  const Y = set.yellowAfter, R = set.redAt, n = k.active || 1;
  const cards = [
    ['Registered', k.registered, ''], ['In use', k.inUse, ''], ['Spare', k.spare, 'var(--blue)'], ['Sent for refill', k.refill, 'var(--amb)'],
    ['Vacant (no extinguisher)', k.vacant, '#ff8a80'], ['Green', k.green, 'var(--ok)'], ['Yellow', k.yellow, 'var(--amb)'], ['Red', k.red, '#ff8a80'],
    ['NG (open)', k.ng, '#ff8a80'], ['Refill due ≤7d / overdue', k.refillDue, 'var(--amb)'], ['HPT due ≤7d / overdue', k.hptDue, 'var(--amb)'],
  ];
  return (
    <div>
      <div className="grid kpis">
        {cards.map(([l, v, c]) => <div key={l} className="kpi glass"><span className="mut sm">{l}</span><b style={{ color: v ? c || 'inherit' : 'inherit' }}>{v}</b></div>)}
      </div>

      <div className="panel glass">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>Monthly check coverage</h2>
          <span className="mut sm">{k.checked} of {k.active} checked this month · {k.coverage}%</span>
        </div>
        <div className="bar big" style={{ marginTop: 12, display: 'flex' }}>
          {k.active > 0 && <><i style={{ width: `${(k.green / n) * 100}%`, background: 'var(--ok)' }} /><i style={{ width: `${(k.yellow / n) * 100}%`, background: 'var(--amb)' }} /><i style={{ width: `${(k.red / n) * 100}%`, background: 'var(--red)' }} /></>}
        </div>
        <p className="sm" style={{ margin: '12px 0 0', lineHeight: 2 }}>
          From the 1st of every month: <Tag tone="ok">Day 1–{Y} Green</Tag> no notification &nbsp; <Tag tone="due">Day {Y + 1}–{R - 1} Yellow</Tag> in-app notification &nbsp; <Tag tone="ng">Day {R}+ Red</Tag> pop-up + mail, stays red until checked &nbsp; <Tag tone="ok">Checked</Tag> green till month end
        </p>
      </div>

      <div className="panel glass">
        <h2>Shop-wise status</h2>
        <div className="scroll">
          <table className="stack">
            <thead><tr><th>Shop</th><th className="n">Registered</th><th className="n">In use</th><th className="n">Spare</th><th className="n">Green</th><th className="n">Yellow</th><th className="n">Red</th><th className="n">NG</th><th>Coverage</th></tr></thead>
            <tbody>
              {shops.length ? shops.map((s) => (
                <tr key={s.shop}>
                  <td data-l="Shop">{s.shop}</td><td data-l="Registered" className="n">{s.registered}</td><td data-l="In use" className="n">{s.inUse}</td><td data-l="Spare" className="n">{s.spare}</td>
                  <td data-l="Green" className="n">{s.green}</td><td data-l="Yellow" className="n">{s.yellow}</td><td data-l="Red" className="n">{s.red}</td><td data-l="NG" className="n">{s.ng}</td>
                  <td data-l="Coverage"><div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}><div className="bar" style={{ flex: 1 }}><i className={s.coverage === 100 ? 'full' : ''} style={{ width: `${s.coverage}%` }} /></div><span className="sm">{s.coverage}%</span></div></td>
                </tr>
              )) : <tr><td colSpan={9} className="empty">No equipment yet. Use Equipment → Bulk import or Register.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel glass">
        <h2>Needs attention — yellow, red, NG, refill / HPT due, vacant</h2>
        <div className="scroll">
          <table className="stack">
            <thead><tr><th>ID</th><th>Type</th><th>Allocation</th><th>Shop</th><th>Location</th><th>Monthly check</th><th>Next refill</th><th>Next HPT</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {attention.length ? attention.slice(0, 300).map((e) => (
                <tr key={e.eqId}>
                  <td data-l="ID"><b>{e.eqId}</b></td><td data-l="Type">{e.type} {e.cap}</td><td data-l="Allocation"><AllocTag e={e} /></td>
                  <td data-l="Shop">{e.shop}</td><td data-l="Location">{e.location}</td><td data-l="Check"><Timer s={e.status} /></td>
                  <td data-l="Next refill"><Due d={e.refill} /></td><td data-l="Next HPT"><Due d={e.hpt} /></td>
                  <td data-l="Status"><Tag tone={e.status.tone}>{e.status.label}</Tag></td>
                  <td><button className="btn sm" onClick={() => onOpen(e.eqId)}>Open</button></td>
                </tr>
              )) : <tr><td colSpan={10} className="empty">{k.registered ? 'Everything is in order.' : 'No equipment registered yet.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
