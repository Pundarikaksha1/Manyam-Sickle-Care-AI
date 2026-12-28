import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, MapPin, Plus, ShieldCheck, UserRoundCheck, Users } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { roles, useAuth } from './auth';
import { fetchJsonWithTimeout, isAbortOrTimeoutError } from './apiBase';
import BackendStatusBanner from './BackendStatusBanner';
import { sampleCamps, trend } from './data';
import { useI18n } from './i18n';
import { lifeVillages } from './community/lifemap-data';
import { CField, Modal } from './community/shared';
import { demoId, useCommunity } from './community/store';
import './admin-workspace.css';

const AdminContext = createContext(null);
const sampleAssignments = [
  ['asha', 'ASHA-001', 'Araku'],
  ['lab', 'LAB-001', 'Paderu'],
  ['doctor', 'DOC-001', 'Hukumpeta'],
  ['phc', 'PHC-001', 'Dumbriguda'],
];
const sampleStaff = sampleAssignments.map(([roleId, id, village]) => {
  const role = roles.find(role => role.id === roleId);
  return { id, name: role.person, role: role.name, village, status: 'Active' };
});

export function AdminProvider({ children }) {
  const [staff, setStaff] = useState(sampleStaff);
  function updateStaff(id, changes) {
    setStaff(current => current.map(person => person.id === id ? { ...person, ...changes } : person));
  }
  return <AdminContext.Provider value={{ staff, updateStaff }}>{children}</AdminContext.Provider>;
}

function programmeVillages(updates) {
  const screenedById = new Map(updates.map(update => [update.id, update.screened]));
  return lifeVillages.map(village => {
    const screened = screenedById.get(village.id) ?? village.screened;
    return {
      id: village.id,
      name: village.name,
      registered: village.registered,
      completed: screened,
      pending: screened === null ? null : village.population - screened,
      coverage: screened === null ? null : screened / village.population,
    };
  });
}

function programmeCamps(saved) {
  const examples = sampleCamps.map((camp, index) => ({
    ...camp,
    id: `example-${index}`,
    status: index === 0 ? 'Registration open' : 'Planned',
  }));
  return [...examples, ...saved].sort((a, b) => a.date.localeCompare(b.date));
}

function AdminTable({ title, columns, rows }) {
  const { tr } = useI18n();
  return <div className="admin-table-wrap">
    <table className="admin-table" aria-label={tr(title)}>
      <thead><tr>{columns.map(column => <th key={column} scope="col">{tr(column)}</th>)}</tr></thead>
      <tbody>{rows.map(({ id, cells }) => <tr key={id}>
        <th scope="row">{cells[0]}</th>
        {cells.slice(1).map((value, index) => <td key={columns[index + 1]}>
          <span className="admin-mobile-label" aria-hidden="true">{tr(columns[index + 1])}</span>
          <span>{value}</span>
        </td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

function WorkspaceHeader({ title, description, action }) {
  const { tr } = useI18n();
  return <>
    <header className="admin-heading">
      <div><h1>{tr(title)}</h1><p>{tr(description)}</p></div>
      {action}
    </header>
    <p className="admin-demo"><ShieldCheck size={17} aria-hidden="true" />{tr('Demonstration data only. Figures describe a sample programme.')}</p>
  </>;
}

function MonthlyScreenings() {
  const { tr, locale } = useI18n();
  const number = new Intl.NumberFormat(locale);
  const total = trend.reduce((sum, item) => sum + item.screenings, 0);
  return <section className="admin-card admin-chart-card" aria-labelledby="monthly-screening-heading">
    <div className="admin-card-head">
      <div>
        <h2 id="monthly-screening-heading">{tr('Monthly screening statistics')}</h2>
        <p>{tr('Completed screenings by month in the sample history.')}</p>
      </div>
      <span className="st-badge st-badge-teal st-num">{number.format(total)} {tr('total')}</span>
    </div>
    <ul className="sr-only">{trend.map(({ month, screenings }) => <li key={month}>{tr(month)}: {number.format(screenings)}</li>)}</ul>
    <div className="admin-chart" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={trend} margin={{ top: 24, right: 8, left: 0, bottom: 0 }} accessibilityLayer={false}>
          <CartesianGrid vertical={false} stroke="#dfe7ec" strokeDasharray="4 4" />
          <XAxis dataKey="month" tickFormatter={tr} tick={{ fill: '#4f606f', fontSize: 12 }} tickLine={false} axisLine={false} />
          <YAxis width={36} domain={[0, 800]} tickFormatter={value => number.format(value)} tick={{ fill: '#657786', fontSize: 11 }} tickLine={false} axisLine={false} />
          <Bar dataKey="screenings" fill="#12304a" maxBarSize={52} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            <LabelList position="top" fill="#12304a" fontSize={11} fontWeight={600} formatter={value => number.format(value)} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  </section>;
}

const rbacRows = [
  ['ASHA Worker', 'Allowed', 'Denied', 'Denied', 'Denied', 'Denied', 'Denied'],
  ['Laboratory Technician', 'View Linked', 'Verify Only', 'Allowed', 'Denied', 'Denied', 'Denied'],
  ['Doctor', 'View Linked', 'Denied', 'Review Only', 'Allowed', 'Clinical Refer', 'Denied'],
  ['PHC Medical Officer', 'Aggregate', 'Monitor', 'Monitor', 'Denied', 'Allowed', 'Denied'],
  ['Administrator', 'Denied', 'Denied', 'Config Only', 'Denied (Strict)', 'Denied', 'Allowed'],
];

function Overview({ villages, campCount }) {
  const { tr, locale } = useI18n();
  const { staff } = useContext(AdminContext);
  const number = new Intl.NumberFormat(locale);
  const totalRegistered = villages.reduce((sum, village) => sum + village.registered, 0);
  const totalCompleted = villages.reduce((sum, village) => sum + (village.completed || 0), 0);
  const totalPending = villages.reduce((sum, village) => sum + (village.pending || 0), 0);
  const activeStaff = staff.filter(p => p.status === 'Active').length;
  const stats = [
    ['Total users', staff.length, 'primary'],
    ['Active users', activeStaff, 'success'],
    ['Villages covered', villages.filter(village => village.completed > 0).length, 'primary'],
    ['Total registered patients', totalRegistered, 'primary'],
    ['Completed screenings', totalCompleted, 'primary'],
    ['Pending screenings', totalPending, 'primary'],
    ['Screening camps', campCount, 'primary'],
    ['Inactive accounts', staff.length - activeStaff, 'danger'],
  ];
  return <>
    <WorkspaceHeader title="Admin dashboard" description="Oversee healthcare staff, village screening, RBAC policies and outreach camps." />
    <dl className="admin-stats">{stats.map(([label, count, tone]) => <div className="admin-stat" key={label}>
      <dt>{tr(label)}</dt><dd className={`st-num is-${count > 0 ? tone : 'primary'}`}>{number.format(count)}</dd>
    </div>)}</dl>

    <div className="admin-analytics-grid">
      <MonthlyScreenings />
      <section className="admin-card">
        <div className="admin-card-head">
          <div>
            <h2>{tr('Active Users by Role')}</h2>
            <p>{activeStaff} {tr('active of')} {staff.length} {tr('provisioned')}</p>
          </div>
          <span className="st-num admin-pct">{Math.round((activeStaff / Math.max(1, staff.length)) * 100)}%</span>
        </div>
        <div className="admin-role-bars">
          {staff.map((person, i) => (
            <div key={person.id} className="admin-role-bar-row">
              <div><span>{tr(person.role)}</span><span className="st-mono">{person.id}</span></div>
              <div className="admin-bar-track"><span style={{ width: person.status === 'Active' ? '100%' : '20%', background: i % 2 === 0 ? '#12304a' : '#087f8c' }} /></div>
            </div>
          ))}
        </div>
        <p className="admin-card-footnote">{tr('RBAC enforced across sample PHC clusters.')}</p>
      </section>
    </div>

    <section className="admin-card admin-desktop-section">
      <div className="admin-card-head">
        <div>
          <h2>{tr('User Management')}</h2>
          <p>{tr('Provision accounts, assign authorized roles, and bind users to PHCs or laboratories.')}</p>
        </div>
        <Link className="admin-primary" to="/staff-management">{tr('Manage Staff')}</Link>
      </div>
      <AdminTable title="Sample staff roster" columns={['User ID', 'Name', 'Authorized Role', 'Assigned Location', 'Account Status']}
        rows={staff.map(item => ({ id: item.id, cells: [
          <span className="st-mono">{item.id}</span>, tr(item.name), tr(item.role), tr(item.village),
          <span className={`admin-badge${item.status === 'Active' ? ' is-active' : ''}`}>{tr(item.status)}</span>,
        ] }))} />
    </section>

    <section className="admin-card admin-desktop-section">
      <div className="admin-card-head">
        <div>
          <h2>{tr('Role & Permission Matrix')}</h2>
          <p>{tr('Strict clinical separation: Administrators cannot edit doctor clinical assessments.')}</p>
        </div>
        <span className="st-badge st-badge-neutral">{tr('RBAC Enforced')}</span>
      </div>
      <AdminTable title="Role and permission matrix" columns={['Role', 'Register / Intake', 'Collect Sample', 'Upload & Run AI', 'Edit Doctor Assessment', 'PHC Escalation', 'System Admin']}
        rows={rbacRows.map(([roleName, ...perms]) => ({
          id: roleName,
          cells: [
            tr(roleName),
            ...perms.map(perm => perm === 'Denied (Strict)'
              ? <span className="admin-strict-deny">{tr(perm)}</span>
              : perm === 'Allowed'
                ? <strong className="admin-allow">{tr(perm)}</strong>
                : <span className="admin-perm-muted">{tr(perm)}</span>),
          ],
        }))} />
    </section>
  </>;
}

function StaffManagement() {
  const { tr } = useI18n();
  const { staff, updateStaff } = useContext(AdminContext);
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState('');
  const person = staff.find(item => item.id === editing);
  const close = () => setEditing(null);
  function save(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    updateStaff(person.id, {
      village: values.get('village'),
      status: person.status === 'No account' ? person.status : values.get('status'),
    });
    close();
    setMessage('Sample staff entry updated.');
  }
  return <>
    <WorkspaceHeader title="Staff Management" description="Review healthcare staff and manage their sample assignments." />
    <section className="admin-card">
      <h2>{tr('Healthcare staff directory')}</h2>
      <p>{tr('Edits apply to the sample roster for this session. Supabase manages sign-in permissions.')}</p>
      <AdminTable title="Healthcare staff directory" columns={['Staff ID', 'Name', 'Role', 'Assigned location', 'Account status', 'Actions']}
        rows={staff.map(item => ({ id: item.id, cells: [
          item.id, tr(item.name), tr(item.role), tr(item.village),
          <span className={`admin-badge${item.status === 'Active' ? ' is-active' : ''}`}>{tr(item.status)}</span>,
          <button className="admin-secondary" type="button" aria-label={`${tr('Edit staff entry')} ${item.id}`} onClick={() => { setMessage(''); setEditing(item.id); }}>{tr('Edit')}</button>,
        ] }))} />
      <p className="admin-feedback" role="status">{tr(message)}</p>
    </section>
    {person && <Modal title="Edit staff entry" onClose={close}>
      <form className="admin-form" onSubmit={save}>
        <p>{tr(person.name)} · {person.id}</p>
        <CField label="Assigned location"><select name="village" defaultValue={person.village}>
          {lifeVillages.map(village => <option key={village.id} value={village.name}>{tr(village.name)}</option>)}
        </select></CField>
        {person.status === 'No account' ? <p>{tr('No login account is available for this sample role.')}</p> : <CField label="Account status"><select name="status" defaultValue={person.status}>
          <option value="Active">{tr('Active')}</option><option value="Inactive">{tr('Inactive')}</option>
        </select></CField>}
        <button className="admin-primary" type="submit">{tr('Save staff entry')}</button>
      </form>
    </Modal>}
  </>;
}

function VillageCoverage({ villages, coverageOnly = false }) {
  const { tr, locale } = useI18n();
  const number = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { style: 'percent' });
  const format = value => value === null ? tr('Unavailable') : number.format(value);
  const columns = coverageOnly ? ['Village name', 'Screening coverage'] : ['Village name', 'Registered patients', 'Completed screenings', 'Pending screenings', 'Screening coverage'];
  const title = coverageOnly ? 'Village-wise screening coverage' : 'Village screening totals';
  return <section className="admin-card">
    <h2>{tr(title)}</h2>
    <p>{tr('Coverage and pending screenings use the estimated village population. Registrations are tracked separately.')}</p>
    <AdminTable title={title} columns={columns} rows={villages.map(village => ({ id: village.id, cells: [
      tr(village.name),
      ...(coverageOnly ? [] : [format(village.registered), format(village.completed), format(village.pending)]),
      village.coverage === null ? tr('Unavailable') : <span className="admin-coverage">
        <span className="admin-coverage-track" aria-hidden="true"><span style={{ width: `${village.coverage * 100}%` }} /></span>
        <strong>{percent.format(village.coverage)}</strong>
      </span>,
    ] }))} />
  </section>;
}

function Camps({ camps }) {
  const { tr, locale } = useI18n();
  const { staff } = useContext(AdminContext);
  const store = useCommunity();
  const [planning, setPlanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const saveLock = useRef(false);
  const activeStaff = staff.filter(person => person.status === 'Active' || person.status === 'No account');
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const number = new Intl.NumberFormat(locale);
  const today = new Date().toLocaleDateString('sv-SE');
  function close() { if (!saveLock.current) setPlanning(false); }
  async function plan(event) {
    event.preventDefault();
    if (saveLock.current || !store.ready) return;
    const form = new FormData(event.currentTarget);
    const team = activeStaff.filter(person => form.getAll('staff').includes(person.id));
    if (!team.length) { setError('Select at least one healthcare staff member.'); return; }
    saveLock.current = true;
    setSaving(true);
    setError('');
    try {
      await store.put('camps', {
        id: demoId('camp'), village: form.get('village'), date: form.get('date'),
        team: team.map(person => `${person.name} (${person.id})`).join(', '), count: 0, syncStatus: 'pending',
      });
      setMessage('Sample camp saved. No real event is booked.');
      setPlanning(false);
    } catch {
      setError('Device storage is unavailable. Offline saving cannot be completed.');
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }
  return <>
    <WorkspaceHeader title="Screening Camps" description="Plan sample camps and check the team and registration count for each one."
      action={<button type="button" className="admin-primary" onClick={() => { setError(''); setMessage(''); setPlanning(true); }}><Plus size={18} aria-hidden="true" />{tr('Plan a camp')}</button>} />
    <section className="admin-card">
      <h2>{tr('Camp schedule')}</h2>
      <AdminTable title="Camp schedule" columns={['Camp location', 'Scheduled date', 'Assigned healthcare staff', 'Registered participants', 'Camp status']}
        rows={camps.map(camp => ({ id: camp.id, cells: [
          tr(camp.village), dateFormat.format(new Date(`${camp.date}T12:00:00`)), tr(camp.team), number.format(camp.count),
          <span className="admin-badge">{tr(camp.status || 'Planned')}</span>,
        ] }))} />
      <p className="admin-feedback" role="status">{tr(message)}</p>
    </section>
    {planning && <Modal title="Plan sample camp" onClose={close}>
      <form className="admin-form" onSubmit={plan}>
        <CField label="Camp location"><select name="village">{lifeVillages.map(village => <option key={village.id} value={village.name}>{tr(village.name)}</option>)}</select></CField>
        <CField label="Scheduled date" type="date" name="date" min={today} required />
        <fieldset className="admin-team"><legend>{tr('Assigned healthcare staff')}</legend>
          {activeStaff.map(person => <label key={person.id}><input type="checkbox" name="staff" value={person.id} />{tr(person.name)} · {person.id}</label>)}
        </fieldset>
        {error && <p className="admin-error" role="alert">{tr(error)}</p>}
        <button className="admin-primary" type="submit" disabled={saving || !store.ready}>{tr(saving ? 'Saving…' : 'Save sample camp')}</button>
      </form>
    </Modal>}
  </>;
}

function Reports({ villages }) {
  const { tr, locale } = useI18n();
  const number = new Intl.NumberFormat(locale);
  const reported = villages.filter(village => village.completed !== null);
  const totals = [
    ['Registered patients', villages.reduce((sum, village) => sum + village.registered, 0)],
    ['Completed screenings', reported.reduce((sum, village) => sum + village.completed, 0)],
    ['Pending screenings', reported.reduce((sum, village) => sum + village.pending, 0)],
    ['Confirmed sickle cell disease cases', null],
    ['Confirmed sickle cell trait cases', null],
  ];
  return <>
    <WorkspaceHeader title="Reports" description="Review aggregate screening figures and village coverage." />
    <section className="admin-card">
      <h2>{tr('Programme totals')}</h2>
      <dl className="admin-totals">{totals.map(([label, value]) => <div key={label}>
        <dt>{tr(label)}</dt><dd>{value === null ? tr('Unavailable') : number.format(value)}</dd>
      </div>)}</dl>
      <p>{tr('Screening totals include villages with available screening data. Confirmed case totals require a verified clinical aggregate source.')}</p>
    </section>
    <VillageCoverage villages={villages} coverageOnly />
  </>;
}

function SecurityGovernance() {
  const { tr } = useI18n();
  const { session } = useAuth();
  const token = session?.token || '';

  const [tab, setTab] = useState('models');
  const [models, setModels] = useState([]);
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [msg, setMsg] = useState('');
  const [loadError, setLoadError] = useState('');

  async function loadAll() {
    if (!token) return;
    setLoadError('');
    const headers = { Authorization: `Bearer ${token}` };
    try {
      const [m, u, l] = await Promise.all([
        fetchJsonWithTimeout('/api/v1/models/versions', { headers }, 12000),
        fetchJsonWithTimeout('/api/v1/admin/users', { headers }, 12000),
        fetchJsonWithTimeout('/api/v1/admin/audit-logs?limit=25', { headers }, 12000),
      ]);
      const errors = [];
      if (m.response.ok) setModels(m.data.versions || []);
      else errors.push(m.data?.detail || `Models HTTP ${m.response.status}`);
      if (u.response.ok) setUsers(u.data.users || []);
      else errors.push(u.data?.detail || `Users HTTP ${u.response.status}`);
      if (l.response.ok) setLogs(l.data.logs || []);
      else errors.push(l.data?.detail || `Audit logs HTTP ${l.response.status}`);
      if (errors.length) setLoadError(`Could not load governance data: ${errors.join(' · ')}`);
    } catch (err) {
      setLoadError(
        isAbortOrTimeoutError(err)
          ? 'Governance backend timed out. Retry in a moment.'
          : 'Governance backend unreachable. Check that the FastAPI server is running.',
      );
    }
  }

  useEffect(() => { loadAll(); }, [token]);

  async function changeModelStatus(versionId, action) {
    setMsg('');
    try {
      const { response: resp, data } = await fetchJsonWithTimeout(`/api/v1/models/versions/${encodeURIComponent(versionId)}/${action}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }, 15000);
      setMsg(resp.ok ? `Model ${versionId} ${action}ed.` : (data.detail || 'Action failed.'));
      await loadAll();
    } catch (err) {
      setMsg(isAbortOrTimeoutError(err) ? 'Request timed out. Retry.' : (err.message || 'Could not update model status.'));
    }
  }

  async function updateRole(userId, newRole) {
    setMsg('');
    try {
      const { response: resp, data } = await fetchJsonWithTimeout(`/api/v1/admin/users/${encodeURIComponent(userId)}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ role: newRole }),
      }, 15000);
      setMsg(resp.ok ? `Updated role for ${userId} to ${newRole}.` : (data.detail || 'Role update failed.'));
      await loadAll();
    } catch (err) {
      setMsg(isAbortOrTimeoutError(err) ? 'Request timed out. Retry.' : (err.message || 'Could not update role.'));
    }
  }

  if (!token) return null;

  return <section className="admin-card" aria-label={tr('RBAC, Audit Logs & Model Registry')}>
    <BackendStatusBanner compact />
    <div className="admin-card-head">
      <div>
        <h2>{tr('Security, Audit Logs & Model Registry')}</h2>
        <p>{tr('Model governance, user role updates, and immutable audit trail.')}</p>
      </div>
      <div className="admin-tab-group">
        <Link className="admin-secondary" to="/analytics">{tr('Research Analytics')}</Link>
        <button type="button" className={tab === 'models' ? 'admin-primary' : 'admin-secondary'} onClick={() => setTab('models')}>{tr('Model Versions')} ({models.length})</button>
        <button type="button" className={tab === 'users' ? 'admin-primary' : 'admin-secondary'} onClick={() => setTab('users')}>{tr('Users & Roles')} ({users.length})</button>
        <button type="button" className={tab === 'audit' ? 'admin-primary' : 'admin-secondary'} onClick={() => setTab('audit')}>{tr('Audit Logs')} ({logs.length})</button>
      </div>
    </div>
    {loadError && <p className="admin-error" role="alert">{tr(loadError)} <button type="button" className="admin-secondary" style={{ marginLeft: '8px' }} onClick={loadAll}>{tr('Retry')}</button></p>}
    {msg && <p className="admin-gov-notice" role="status">{tr(msg)}</p>}
    {tab === 'models' && (models.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Version ID</th><th>Model</th><th>SHA-256</th><th>Status</th><th>Action</th></tr></thead><tbody>
      {models.map(m => <tr key={m.version_id}>
        <td><code className="st-mono">{m.version_id}</code></td>
        <td>{m.model_name}<br /><small>{m.validation_status}</small></td>
        <td><code className="st-mono">{m.sha256.slice(0, 12)}</code></td>
        <td><strong>{m.deployment_status}</strong></td>
        <td>
          {m.deployment_status !== 'active' ? <button type="button" className="admin-secondary" onClick={() => changeModelStatus(m.version_id, 'deploy')}>Deploy</button> : <button type="button" className="admin-secondary" onClick={() => changeModelStatus(m.version_id, 'rollback')}>Keep Active</button>}
        </td>
      </tr>)}
    </tbody></table></div> : <p className="admin-empty-state">{tr('No model registry records loaded — start the governance backend or refresh when connected.')}</p>)}
    {tab === 'users' && (users.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>User ID</th><th>Username</th><th>Full Name</th><th>Role</th></tr></thead><tbody>
      {users.map(u => <tr key={u.user_id}>
        <td><code className="st-mono">{u.user_id}</code></td>
        <td>{u.username}</td>
        <td>{u.full_name}</td>
        <td><select value={u.role} aria-label={`Role for ${u.username}`} onChange={e => updateRole(u.user_id, e.target.value)}>
          <option value="admin">admin</option><option value="doctor">doctor</option><option value="lab">lab</option><option value="asha">asha</option><option value="phc">phc</option>
        </select></td>
      </tr>)}
    </tbody></table></div> : <p className="admin-empty-state">{tr('No live directory accounts returned — use Staff Management above for the sample roster.')}</p>)}
    {tab === 'audit' && (logs.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Timestamp (UTC)</th><th>User / Role</th><th>Action</th><th>Result</th><th>Target</th></tr></thead><tbody>
      {logs.map(l => <tr key={l.audit_id}>
        <td><small className="st-mono">{l.timestamp_utc.slice(0, 19).replace('T', ' ')}</small></td>
        <td>{l.user_role || 'anonymous'}</td>
        <td><code className="st-mono">{l.action}</code></td>
        <td><strong>{l.result}</strong></td>
        <td><small className="st-mono">{l.target_id || '-'}</small></td>
      </tr>)}
    </tbody></table></div> : <p className="admin-empty-state">{tr('No audit log entries loaded — verify backend connectivity to view immutable logs.')}</p>)}
  </section>;
}

export default function AdminWorkspace({ view = 'dashboard' }) {
  const store = useCommunity();
  const villages = programmeVillages(store.list('villageUpdates'));
  const camps = programmeCamps(store.list('camps'));
  let page;
  switch (view) {
    case 'staff': page = <StaffManagement />; break;
    case 'villages': page = <>
      <WorkspaceHeader title="Village Monitoring" description="Track screening progress across the sample villages." />
      <VillageCoverage villages={villages} />
    </>; break;
    case 'camps': page = <Camps camps={camps} />; break;
    case 'reports': page = <Reports villages={villages} />; break;
    default: page = <><Overview villages={villages} campCount={camps.length} /><SecurityGovernance /></>;
  }
  return <div className="admin-page">{page}</div>;
}
