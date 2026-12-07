import React, { createContext, useContext, useRef, useState } from 'react';
import { CalendarDays, MapPin, Plus, ShieldCheck, UserRoundCheck, Users } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { roles } from './auth';
import { sampleCamps, trend } from './data';
import { useI18n } from './i18n';
import { lifeVillages } from './community/lifemap-data';
import { CField, Modal } from './community/shared';
import { demoId, useCommunity } from './community/store';
import './admin-workspace.css';

const AdminContext = createContext(null);
const sampleAssignments = [
  ['asha', 'workerId', 'Araku'],
  ['lab', 'labId', 'Paderu'],
  ['doctor', 'doctorId', 'Hukumpeta'],
  ['phc', 'phcId', 'Dumbriguda'],
];
const sampleStaff = sampleAssignments.map(([roleId, idKey, village]) => {
  const account = roles.find(role => role.id === roleId);
  return { id: account[idKey], name: account.person, role: account.name, village, status: 'Active' };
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
  return <section className="admin-card admin-chart-card" aria-labelledby="monthly-screening-heading">
    <h2 id="monthly-screening-heading">{tr('Monthly screening statistics')}</h2>
    <p>{tr('Completed screenings by month in the sample history.')}</p>
    <ul className="sr-only">{trend.map(({ month, screenings }) => <li key={month}>{tr(month)}: {number.format(screenings)}</li>)}</ul>
    <div className="admin-chart" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={trend} margin={{ top: 24, right: 8, left: 0, bottom: 0 }} accessibilityLayer={false}>
          <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="4 4" />
          <XAxis dataKey="month" tickFormatter={tr} tick={{ fill: '#475569', fontSize: 12 }} tickLine={false} axisLine={false} />
          <YAxis width={36} domain={[0, 800]} tickFormatter={value => number.format(value)} tick={{ fill: '#475569', fontSize: 11 }} tickLine={false} axisLine={false} />
          <Bar dataKey="screenings" fill="#1e3a8a" maxBarSize={60} radius={[5, 5, 0, 0]} isAnimationActive={false}>
            <LabelList position="top" fill="#1e3a8a" fontSize={12} formatter={value => number.format(value)} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  </section>;
}

function Overview({ villages, campCount }) {
  const { tr, locale } = useI18n();
  const { staff } = useContext(AdminContext);
  const number = new Intl.NumberFormat(locale);
  const stats = [
    [Users, 'Total registered patients', villages.reduce((sum, village) => sum + village.registered, 0)],
    [UserRoundCheck, 'Total healthcare staff', staff.length],
    [MapPin, 'Villages covered', villages.filter(village => village.completed > 0).length],
    [CalendarDays, 'Screening camps', campCount],
  ];
  return <>
    <WorkspaceHeader title="Admin dashboard" description="Oversee healthcare staff, village screening and outreach camps." />
    <dl className="admin-stats">{stats.map(([Icon, label, count]) => <div className="admin-stat" key={label}>
      <span className="admin-stat-icon"><Icon size={21} aria-hidden="true" /></span>
      <dt>{tr(label)}</dt><dd>{number.format(count)}</dd>
    </div>)}</dl>
    <MonthlyScreenings />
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
      <p>{tr('Roster edits apply to this session. Login permissions are managed by the existing demo accounts.')}</p>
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
    default: page = <Overview villages={villages} campCount={camps.length} />;
  }
  return <div className="admin-page">{page}</div>;
}
