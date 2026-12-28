import React, { createContext, useContext, useState } from 'react';
import { CalendarDays, ClipboardList, LayoutDashboard, MapPin, Menu, Plus, ShieldCheck, Users } from 'lucide-react';
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import Brand from './Brand';
import { CField, Modal } from './community/shared';
import { facilities, lifeVillages } from './community/lifemap-data';
import { sampleCamps } from './data';
import { LanguageSelect, useI18n } from './i18n';
import './phc-preview.css';

const basePath = '/phc-preview';
const navigation = [
  ['', 'Dashboard', LayoutDashboard], ['villages', 'Villages', MapPin],
  ['asha-workers', 'ASHA Workers', Users], ['referrals', 'Referrals', ClipboardList],
  ['screening-camps', 'Screening Camps', CalendarDays],
];
const assignments = [
  { villageId: 'v-0', id: 'DEMO-ASHA-01', name: 'M. Sita', pending: 7, completed: 18 },
  { villageId: 'v-1', id: 'DEMO-ASHA-02', name: 'K. Lalitha', pending: 4, completed: 12 },
  { villageId: 'v-2', id: 'DEMO-ASHA-03', name: 'R. Jyothi', pending: 6, completed: 15 },
];
// Only this fixed synthetic roster is visible. There is no account or region selector.
const villages = assignments.map(worker => ({
  ...lifeVillages.find(village => village.id === worker.villageId), worker,
}));
const venues = ['Village community hall', 'Village health centre', 'School meeting hall'];
const regionalDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});

function offsetDate(day, days) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function sampleReferrals(today) {
  return [
    { patientId: 'DEMO-PHC-001', facilityId: 'phc', villageId: 'v-0', date: offsetDate(today, -3), status: 'Pending referral' },
    { patientId: 'DEMO-PHC-002', facilityId: 'chc', villageId: 'v-1', date: offsetDate(today, -2), status: 'Pending referral' },
    { patientId: 'DEMO-PHC-003', facilityId: 'hospital', villageId: 'v-2', date: offsetDate(today, -5), status: 'Referral completed' },
  ];
}

function sampleSchedule(today) {
  return sampleCamps.flatMap((camp, index) => {
    const village = villages.find(item => item.name === camp.village);
    return village ? [{
      id: `example-${index}`, villageId: village.id, location: venues[index],
      date: offsetDate(today, 4 + index * 7), count: camp.count,
      status: index === 0 ? 'Registration open' : 'Planned',
    }] : [];
  });
}

function PageHeading({ title, description, action }) {
  const { tr } = useI18n();
  return <header className="phc-heading">
    <div><h1>{tr(title)}</h1><p>{tr(description)}</p></div>
    {action}
  </header>;
}

function RecordTable({ caption, columns, rows }) {
  const { tr } = useI18n();
  return <div className="phc-card phc-table-wrap">
    <table className="phc-table" aria-label={tr(caption)}>
      <thead><tr>{columns.map(column => <th key={column} scope="col">{tr(column)}</th>)}</tr></thead>
      <tbody>{rows.map(([key, ...cells]) => <tr key={key}>
        <th scope="row">{cells[0]}</th>
        {cells.slice(1).map((value, index) => <td key={columns[index + 1]}>
          <span className="phc-cell-label" aria-hidden="true">{tr(columns[index + 1])}</span>
          <span>{value}</span>
        </td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

function WorkerName({ village }) {
  return <>{village.worker.name}<small className="phc-worker-id">{village.worker.id}</small></>;
}

function Badge({ status }) {
  const { tr } = useI18n();
  return <span className={`phc-badge${status === 'Pending referral' ? ' phc-pending' : ''}`}>{tr(status)}</span>;
}

function Overview({ referrals, camps, today }) {
  const { tr, locale } = useI18n();
  const format = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { style: 'percent' });
  const pendingByVillage = referrals
    .filter(r => r.status === 'Pending referral')
    .reduce((acc, r) => {
      acc[r.village] = (acc[r.village] || 0) + 1;
      return acc;
    }, {});
  const clusterAlerts = Object.entries(pendingByVillage).sort((a, b) => b[1] - a[1]);
  const stats = [
    [MapPin, 'Assigned villages', villages.length],
    [Users, 'Assigned ASHA workers', assignments.length],
    [ClipboardList, 'Pending referrals', referrals.filter(referral => referral.status === 'Pending referral').length],
    [CalendarDays, 'Upcoming screening camps', camps.filter(camp => camp.date >= today).length],
  ];
  return <>
    <PageHeading title="PHC Medical Officer Dashboard" description="Coordinate village screenings, ASHA follow-ups, referrals and outreach camps." />
    {clusterAlerts.length > 0 && (
      <section className="phc-card" aria-label={tr('Village cluster alerts')} style={{ borderLeft: '4px solid #d97706', background: '#fffbeb', marginBottom: '16px' }}>
        <h2 style={{ margin: '0 0 6px', color: '#92400e', fontSize: '1rem' }}>{tr('Village Referral & Screening Cluster Alerts')}</h2>
        <p style={{ margin: '0 0 8px', color: '#78350f', fontSize: '0.86rem' }}>
          {tr('Villages with pending referrals requiring PHC Medical Officer follow-up:')}
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {clusterAlerts.map(([vName, cnt]) => (
            <Link key={vName} to="/phc-referrals" style={{ padding: '5px 10px', borderRadius: '999px', background: '#ffffff', border: '1px solid #fcd34d', color: '#92400e', fontWeight: 700, fontSize: '0.82rem', textDecoration: 'none' }}>
              {vName}: {cnt} {tr('pending')}
            </Link>
          ))}
        </div>
      </section>
    )}
    <dl className="phc-stats">{stats.map(([Icon, label, count]) => <div key={label} className="phc-card phc-stat">
      <span className="phc-stat-icon"><Icon size={21} aria-hidden="true" /></span>
      <dt>{tr(label)}</dt><dd>{format.format(count)}</dd>
    </div>)}</dl>
    <section className="phc-card phc-coverage" aria-labelledby="phc-coverage-heading">
      <h2 id="phc-coverage-heading">{tr('Village screening coverage')}</h2>
      <p>{tr('Coverage is measured against each sample village screening target.')}</p>
      <ul>{villages.map(village => {
        const coverage = village.screened / village.population;
        return <li key={village.id}>
          <span>{tr(village.name)}</span><strong>{percent.format(coverage)}</strong>
          <progress max={village.population} value={village.screened} aria-label={`${tr(village.name)} · ${tr('Screening coverage')}`} />
        </li>;
      })}</ul>
    </section>
  </>;
}

function Villages() {
  const { tr, locale } = useI18n();
  const number = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { style: 'percent' });
  return <>
    <PageHeading title="Villages" description="Screening totals for the villages assigned to this sample PHC." />
    <RecordTable caption="Assigned villages" columns={['Village name', 'Registered patients', 'Completed screenings', 'Pending screenings', 'Screening coverage', 'Assigned ASHA worker']}
      rows={villages.map(village => [village.id, tr(village.name), number.format(village.registered), number.format(village.screened),
        number.format(village.population - village.screened), percent.format(village.screened / village.population), <WorkerName village={village} />])} />
    <p className="phc-footnote">{tr('Coverage is measured against each sample village screening target.')}</p>
  </>;
}

function Workers() {
  const { tr, locale } = useI18n();
  const number = new Intl.NumberFormat(locale);
  return <>
    <PageHeading title="ASHA Workers" description="Review village assignments and follow-up activity." />
    <RecordTable caption="Assigned ASHA workers" columns={['Worker ID', 'Worker name', 'Assigned village', 'Registered patients', 'Pending follow-ups', 'Completed follow-ups']}
      rows={villages.map(({ worker, name, registered }) => [worker.id, worker.id, worker.name, tr(name),
        number.format(registered), number.format(worker.pending), number.format(worker.completed)])} />
  </>;
}

function useDateFormatter() {
  const { locale } = useI18n();
  const formatter = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  return day => formatter.format(new Date(`${day}T00:00:00Z`));
}

function Referrals({ referrals }) {
  const { tr } = useI18n();
  const formatDate = useDateFormatter();
  return <>
    <PageHeading title="Referrals" description="Review sample referrals to nearby healthcare facilities." />
    <RecordTable caption="Sample referral queue" columns={['Patient ID', 'Referred healthcare facility', 'Referral date', 'Assigned healthcare worker', 'Referral status']}
      rows={referrals.map(referral => [referral.patientId, referral.patientId,
        tr(facilities.find(facility => facility.id === referral.facilityId).name), formatDate(referral.date),
        <WorkerName village={villages.find(village => village.id === referral.villageId)} />, <Badge status={referral.status} />])} />
    <p className="phc-footnote">{tr('This queue is a demonstration. Referral updates are not sent to healthcare facilities.')}</p>
  </>;
}

function CampForm({ today, onPlan, close }) {
  const { tr } = useI18n();
  const [villageId, setVillageId] = useState(villages[0].id);
  const [error, setError] = useState('');
  const village = villages.find(item => item.id === villageId);
  function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const date = form.get('date');
    const location = form.get('location');
    if (!village || !venues.includes(location) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) {
      setError('Choose an assigned village, a sample location and a date from today onward.');
      return;
    }
    if (!onPlan({ villageId, location, date })) {
      setError('A sample camp is already planned for this location and date.');
      return;
    }
    close();
  }

  return <Modal title="Plan sample camp" onClose={close}>
    <form onSubmit={submit} className="phc-form">
      <CField label="Village name"><select value={villageId} onChange={event => setVillageId(event.target.value)}>
        {villages.map(item => <option key={item.id} value={item.id}>{tr(item.name)}</option>)}
      </select></CField>
      <CField label="Camp location"><select name="location">{venues.map(venue => <option key={venue} value={venue}>{tr(venue)}</option>)}</select></CField>
      <CField label="Scheduled date" name="date" type="date" min={today} required />
      <div className="phc-assignee"><strong>{tr('Assigned healthcare staff')}</strong><WorkerName village={village} /></div>
      {error && <p role="alert" className="phc-error">{tr(error)}</p>}
      <button type="submit" className="phc-primary">{tr('Save sample camp')}</button>
    </form>
  </Modal>;
}

function Camps({ camps, onPlan, today }) {
  const { tr, locale } = useI18n();
  const [planning, setPlanning] = useState(false);
  const [saved, setSaved] = useState(false);
  const formatDate = useDateFormatter();
  const number = new Intl.NumberFormat(locale);
  const sorted = [...camps].sort((a, b) => a.date.localeCompare(b.date));
  return <>
    <PageHeading title="Screening Camps" description="Review upcoming outreach and try scheduling a camp in an assigned sample village."
      action={<button type="button" className="phc-primary" onClick={() => { setSaved(false); setPlanning(true); }}><Plus size={18} aria-hidden="true" />{tr('Plan a camp')}</button>} />
    <RecordTable caption="Sample screening camps" columns={['Village name', 'Camp location', 'Scheduled date', 'Assigned healthcare staff', 'Registered participants', 'Camp status']}
      rows={sorted.map(camp => {
        const village = villages.find(item => item.id === camp.villageId);
        return [camp.id, tr(village.name), tr(camp.location), formatDate(camp.date), <WorkerName village={village} />,
          number.format(camp.count), <Badge status={camp.status} />];
      })} />
    <p className="phc-footnote">{tr('Camp plans stay in this preview and reset on reload.')}</p>
    <p className="phc-feedback" role="status">{saved && tr('Sample camp added to this preview.')}</p>
    {planning && <CampForm today={today} close={() => setPlanning(false)} onPlan={values => {
      const didSave = onPlan(values);
      setSaved(didSave);
      return didSave;
    }} />}
  </>;
}

export default function PhcPreview() {
  return <PhcProvider><PhcPreviewShell /></PhcProvider>;
}

const PhcContext = createContext(null);

export function PhcProvider({ children }) {
  const today = regionalDate.format(new Date());
  const [referrals] = useState(() => sampleReferrals(today));
  const [camps, setCamps] = useState(() => sampleSchedule(today));

  function planCamp(values) {
    const id = `${values.villageId}/${values.location}/${values.date}`;
    if (camps.some(camp => camp.villageId === values.villageId && camp.location === values.location && camp.date === values.date)) return false;
    setCamps(current => [...current, { ...values, id, count: 0, status: 'Planned' }]);
    return true;
  }

  return <PhcContext.Provider value={{ today, referrals, camps, planCamp }}>{children}</PhcContext.Provider>;
}

export function PhcWorkspace({ view = 'dashboard' }) {
  const { tr } = useI18n();
  const { today, referrals, camps, planCamp } = useContext(PhcContext);
  let page;
  switch (view) {
    case 'villages': page = <Villages />; break;
    case 'workers': page = <Workers />; break;
    case 'referrals': page = <Referrals referrals={referrals} />; break;
    case 'camps': page = <Camps camps={camps} onPlan={planCamp} today={today} />; break;
    default: page = <Overview referrals={referrals} camps={camps} today={today} />;
  }
  return <div className="phc-page">
    <p className="phc-demo"><ShieldCheck size={17} aria-hidden="true" />{tr('PHC demonstration preview. All records are synthetic and limited to three sample villages.')}</p>
    {page}
  </div>;
}

function PhcPreviewShell() {
  const { tr } = useI18n();
  const location = useLocation();
  const [menuPath, setMenuPath] = useState(null);
  const menuOpen = menuPath === location.pathname;

  return <div className="phc-preview">
    <header className="phc-topbar">
      <button type="button" className="phc-menu" aria-label={tr(menuOpen ? 'Close navigation' : 'Open navigation')}
        aria-expanded={menuOpen} aria-controls="phc-navigation" onClick={() => setMenuPath(menuOpen ? null : location.pathname)}><Menu size={22} aria-hidden="true" /></button>
      <Brand /><LanguageSelect />
    </header>
    <nav id="phc-navigation" className={`phc-nav${menuOpen ? ' phc-nav-open' : ''}`} aria-label={tr('PHC preview navigation')}>
      {navigation.map(([path, label, Icon]) => <NavLink key={label} end to={path ? `${basePath}/${path}` : basePath} onClick={() => setMenuPath(null)}>
        <Icon size={19} aria-hidden="true" />{tr(label)}
      </NavLink>)}
    </nav>
    <main className="phc-main">
      <Routes>
        <Route index element={<PhcWorkspace view="dashboard" />} />
        <Route path="villages" element={<PhcWorkspace view="villages" />} />
        <Route path="asha-workers" element={<PhcWorkspace view="workers" />} />
        <Route path="referrals" element={<PhcWorkspace view="referrals" />} />
        <Route path="screening-camps" element={<PhcWorkspace view="camps" />} />
        <Route path="*" element={<Navigate to={basePath} replace />} />
      </Routes>
    </main>
  </div>;
}
