import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  ClipboardPlus,
  Search,
  ShieldCheck,
  Truck,
  UserPlus,
} from 'lucide-react';
import { useApp } from './appContext';
import { useI18n } from './i18n';
import './asha-dashboard.css';

const isPendingScreening = patient =>
  patient.status === 'Registered' || patient.status === 'Pending screening';
const isPendingReferral = patient =>
  patient.status === 'Referral pending' || patient.status === 'Pending referral';
const isFollowUpDue = patient => patient.status === 'Follow-up due';

function screeningStatus(patient) {
  if (isPendingScreening(patient)) return 'Pending screening';
  if (patient.status === 'Screening complete') return 'Screening complete';
  if (patient.status === 'Lab confirmation') return 'Awaiting lab confirmation';
  if (patient.status === 'Follow-up due') return 'Follow-up scheduled';
  return 'Screening status not recorded';
}

function Status({ patient, tr }) {
  const status = screeningStatus(patient);
  const cls =
    status === 'Screening complete'
      ? 'complete'
      : status === 'Pending screening'
        ? 'pending'
        : status === 'Awaiting lab confirmation'
          ? 'info'
          : 'neutral';
  return <span className={'asha-status ' + cls}>{tr(status)}</span>;
}

function PatientRows({ patients, tr, onSelect }) {
  return (
    <div className="asha-table-wrap">
      <table className="asha-table" aria-label={tr('Sample collection tracking')}>
        <thead>
          <tr>
            <th scope="col">{tr('Patient ID')}</th>
            <th scope="col">{tr('Name')}</th>
            <th scope="col">{tr('Village')}</th>
            <th scope="col">{tr('Assignment')}</th>
            <th scope="col">{tr('Status')}</th>
            <th scope="col">{tr('Date')}</th>
          </tr>
        </thead>
        <tbody>
          {patients.map(patient => (
            <tr
              key={patient.id}
              className="asha-record"
              onClick={() => onSelect(patient.id)}
              tabIndex={0}
              role="button"
              aria-label={`${tr('View sample record')} ${patient.name}`}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(patient.id);
                }
              }}
            >
              <td className="st-mono" data-label={tr('Patient ID')}>
                {patient.id}
              </td>
              <td data-label={tr('Name')}>
                <span className="asha-record-person">
                  <span className="asha-initial" aria-hidden="true">
                    {patient.name?.charAt(0) || '?'}
                  </span>
                  <strong>{patient.name}</strong>
                </span>
              </td>
              <td data-label={tr('Village')}>{patient.village || '—'}</td>
              <td data-label={tr('Assignment')}>
                {tr(patient.status === 'Lab confirmation' ? 'PHC Lab Desk' : 'ANM Outreach Visit')}
              </td>
              <td data-label={tr('Status')}>
                <Status patient={patient} tr={tr} />
              </td>
              <td className="st-num asha-date-cell" data-label={tr('Date')}>
                <span className="asha-date-inner">
                  <span>{patient.date || '—'}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PatientDetail({ patient, onClose, tr }) {
  if (!patient) return null;
  return (
    <section className="asha-detail" aria-label={tr('Sample patient record')}>
      <div className="asha-detail-heading">
        <div>
          <span className="asha-kicker">{tr('SAMPLE PATIENT RECORD')}</span>
          <h3>{patient.name}</h3>
        </div>
        <button type="button" onClick={onClose}>
          {tr('Close')}
        </button>
      </div>
      <dl>
        <div>
          <dt>{tr('Patient ID')}</dt>
          <dd className="st-mono">{patient.id}</dd>
        </div>
        <div>
          <dt>{tr('Village')}</dt>
          <dd>{patient.village}</dd>
        </div>
        <div>
          <dt>{tr('Screening status')}</dt>
          <dd>{tr(screeningStatus(patient))}</dd>
        </div>
        <div>
          <dt>{tr('Care status')}</dt>
          <dd>{tr(patient.status || 'Not recorded')}</dd>
        </div>
      </dl>
      <p>{tr('Sample data only. Clinical decisions and prescriptions require a qualified clinician.')}</p>
    </section>
  );
}

export default function AshaDashboard({ view = 'overview' }) {
  const { records, setRecords, notify } = useApp();
  const { tr } = useI18n();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState('');

  // Quick intake form state
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('Female');
  const [village, setVillage] = useState('Gondipalli');
  const [household, setHousehold] = useState('');
  const [guardian, setGuardian] = useState('');
  const [phone, setPhone] = useState('');
  const [reason, setReason] = useState('Routine village outreach');
  const [consent, setConsent] = useState(true);

  const selectedId = searchParams.get('id');
  const selected = records.find(patient => patient.id === selectedId);
  const recent = [...records].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 6);
  const followUps = records.filter(isFollowUpDue);
  const list =
    view === 'referrals'
      ? records.filter(isPendingReferral)
      : view === 'followups'
        ? followUps
        : records;
  const filtered = list.filter(patient =>
    `${patient.name} ${patient.id} ${patient.village}`.toLowerCase().includes(query.toLowerCase()),
  );

  const nextIdNum = 2041 + records.length;
  const previewPatientId = `MS-${nextIdNum}`;

  const stats = [
    ['Total registered', records.length, 'primary'],
    ['Screening requests', records.filter(isPendingScreening).length, 'primary'],
    ['Collection pending', records.filter(p => p.status === 'Lab confirmation').length, 'teal'],
    ['Samples collected', records.filter(p => p.status === 'Screening complete').length, 'success'],
    ['Follow-ups pending', followUps.length, 'primary'],
  ];

  const titles = {
    patients: 'Patient records',
    referrals: 'Referrals',
    followups: 'Follow-ups',
  };
  const descriptions = {
    patients: 'Find a sample patient record and check its care status.',
    referrals: 'Track sample referrals awaiting a clinician handoff.',
    followups: 'Review sample patients who need a follow-up visit.',
  };

  function handleQuickIntake(event) {
    event.preventDefault();
    if (!fullName.trim()) {
      notify('Enter the individual name to create a screening request.');
      return;
    }
    if (!consent) {
      notify('Confirm informed consent before creating a screening request.');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    setRecords(prev => [
      {
        id: previewPatientId,
        name: fullName.trim(),
        age: age.trim() || 'Not recorded',
        gender,
        village: village.trim() || 'Gondipalli',
        date: today,
        status: 'Registered',
        notes: {
          Household: household.trim() || 'Not recorded',
          Guardian: guardian.trim() || 'Not recorded',
          Phone: phone.trim() || 'Not recorded',
          Reason: reason,
        },
      },
      ...prev,
    ]);
    setFullName('');
    setAge('');
    setHousehold('');
    setGuardian('');
    setPhone('');
    notify(`Sample screening request ${previewPatientId} added locally.`);
  }

  const select = id => setSearchParams({ id });
  const close = () => setSearchParams({});

  return (
    <div className="asha-dashboard">
      {view === 'overview' ? (
        <>
          <header className="asha-heading asha-overview-heading">
            <div>
              <h1>{tr('Dashboard overview')}</h1>
              <p>{tr('Village outreach registration, screening requests, and doctor-approved follow-up.')}</p>
            </div>
          </header>

          <div className="asha-context-strip">
            <span>{tr('Role: ASHA Outreach (Restricted Clinical View)')}</span>
            <span className="st-mono">{tr('Synthetic data only')}</span>
          </div>

          <section className="asha-stats" aria-label={tr('Dashboard statistics')}>
            {stats.map(([label, value, tone], idx) => (
              <article
                className={`asha-stat${idx === 4 ? ' is-wide-mobile' : ''}`}
                key={label}
              >
                <div className="asha-stat-copy">
                  <span className="asha-stat-label">{tr(label)}</span>
                  {idx === 4 && (
                    <small className="asha-stat-sub">{tr('Doctor-approved home visits')}</small>
                  )}
                </div>
                <strong className={`st-num is-${value > 0 ? tone : 'primary'}`}>{value}</strong>
              </article>
            ))}
          </section>

          <div className="asha-action-section">
            <h2 className="asha-mobile-section-title">{tr('Quick actions')}</h2>
            <div className="asha-action-row">
              <Link className="st-btn-primary asha-action-btn" to="/registration">
                <UserPlus size={16} aria-hidden="true" />
                {tr('Register New Patient')}
              </Link>
              <a className="st-btn-secondary asha-action-btn" href="#asha-intake-form">
                <ClipboardPlus size={16} aria-hidden="true" />
                {tr('Create Screening Request')}
              </a>
              <Link className="st-btn-outline asha-action-btn" to="/referrals">
                <Truck size={16} aria-hidden="true" />
                {tr('Track Sample')}
              </Link>
              <Link className="st-btn-outline asha-action-btn" to="/follow-ups">
                <CalendarDays size={16} aria-hidden="true" />
                {tr('View Follow-up')}
              </Link>
            </div>
            <p className="asha-sop-note">
              <ShieldCheck size={14} aria-hidden="true" />
              {tr('SOP: Sample collection is assigned to authorized ANM / Lab staff. ASHA workers coordinate registration and follow-up.')}
            </p>
          </div>

          <div className="asha-main-grid">
            <section id="asha-intake-form" className="asha-panel">
              <div className="asha-panel-heading">
                <div>
                  <h2>{tr('Individual Registration & Screening Request')}</h2>
                  <p>{tr('Minimal intake data only. Sensitive clinical records remain restricted.')}</p>
                </div>
              </div>
              <form className="asha-intake-form" onSubmit={handleQuickIntake}>
                <label className="asha-field">
                  <span>{tr('Full name')}</span>
                  <input
                    value={fullName}
                    onChange={e => setFullName(e.target.value)}
                    placeholder={tr('e.g. Korra Chinna')}
                  />
                </label>
                <label className="asha-field">
                  <span>{tr('Age / Date of birth')}</span>
                  <input
                    value={age}
                    onChange={e => setAge(e.target.value)}
                    placeholder={tr('e.g. 16 yrs')}
                  />
                </label>
                <label className="asha-field">
                  <span>{tr('Gender')}</span>
                  <select value={gender} onChange={e => setGender(e.target.value)}>
                    <option value="Female">{tr('Female')}</option>
                    <option value="Male">{tr('Male')}</option>
                    <option value="Other">{tr('Other')}</option>
                  </select>
                </label>
                <label className="asha-field">
                  <span>{tr('Village')}</span>
                  <input
                    value={village}
                    onChange={e => setVillage(e.target.value)}
                    placeholder={tr('Gondipalli')}
                  />
                </label>
                <label className="asha-field">
                  <span>{tr('Address / Household ID')}</span>
                  <input
                    value={household}
                    onChange={e => setHousehold(e.target.value)}
                    placeholder={tr('e.g. HH-042, Ward 2')}
                  />
                </label>
                <label className="asha-field">
                  <span>{tr('Parent / guardian (if minor)')}</span>
                  <input
                    value={guardian}
                    onChange={e => setGuardian(e.target.value)}
                    placeholder={tr('Guardian name')}
                  />
                </label>
                <label className="asha-field">
                  <span>{tr('Contact number (optional)')}</span>
                  <input
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder={tr('10-digit mobile if available')}
                  />
                </label>
                <label className="asha-field">
                  <span>{tr('Relevant screening info')}</span>
                  <select value={reason} onChange={e => setReason(e.target.value)}>
                    <option value="Routine village outreach">{tr('Routine village outreach')}</option>
                    <option value="Family history follow-up">{tr('Family history follow-up')}</option>
                    <option value="Camp referral">{tr('Camp referral')}</option>
                  </select>
                </label>
                <label className="asha-consent">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={e => setConsent(e.target.checked)}
                  />
                  <span>{tr('Informed consent obtained for screening registration and PHC coordination.')}</span>
                </label>
                <div className="asha-intake-foot">
                  <span>
                    {tr('Generated ID')}: <strong className="st-mono">{previewPatientId}</strong>
                  </span>
                  <button type="submit" className="st-btn-primary">
                    {tr('Create Screening Request')}
                  </button>
                </div>
              </form>
            </section>

            <section className="asha-panel">
              <div className="asha-panel-heading">
                <div>
                  <h2>{tr('Doctor-Approved Follow-up')}</h2>
                  <p>{tr('Authorized care instructions only (clinical lab results restricted).')}</p>
                </div>
              </div>
              <div className="asha-followup-list">
                {followUps.length ? (
                  followUps.map((item, idx) => (
                    <article key={item.id} className="asha-followup-card">
                      <div className="asha-followup-top">
                        <span className="st-mono">{item.id}</span>
                        <span className={`st-badge ${idx % 2 === 0 ? 'st-badge-teal' : 'st-badge-warning'}`}>
                          {tr(idx % 2 === 0 ? 'CHC Referral Confirmed' : 'Counseling Scheduled')}
                        </span>
                      </div>
                      <h3>
                        {item.name} · {item.village}
                      </h3>
                      <p>
                        {tr(
                          idx % 2 === 0
                            ? 'Support family travel to Paderu Area Hospital for medical review and hydration counseling.'
                            : 'Remind family to attend PHC genetic counseling session.',
                        )}
                      </p>
                      <small className="st-num">
                        {tr('Scheduled date')}: {item.date || 'TBD'}
                      </small>
                    </article>
                  ))
                ) : (
                  <p className="asha-empty">{tr('No sample follow-ups due.')}</p>
                )}
              </div>
            </section>
          </div>

          <section className="asha-panel">
            <div className="asha-panel-heading">
              <div>
                <h2>{tr('Sample Collection Tracking')}</h2>
                <p>{tr('Authorized collector assignments and recent sample record status.')}</p>
              </div>
              <Link className="asha-text-link" to="/patients">
                {tr('View all records')} <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
            <PatientRows
              patients={recent}
              tr={tr}
              onSelect={id => navigate(`/patients?id=${encodeURIComponent(id)}`)}
            />
            {recent.length === 0 && <p className="asha-empty">{tr('No sample records yet.')}</p>}
          </section>
        </>
      ) : (
        <>
          <header className="asha-heading">
            <div>
              <h1>{tr(titles[view])}</h1>
              <p>{tr(descriptions[view])}</p>
            </div>
            <span className="asha-count">
              {list.length} {tr('sample records')}
            </span>
          </header>
          <section className="asha-panel">
            {view === 'patients' && (
              <label className="asha-search">
                <Search size={17} aria-hidden="true" />
                <input
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  placeholder={tr('Search patients')}
                  aria-label={tr('Search patients')}
                />
              </label>
            )}
            <PatientRows patients={filtered} tr={tr} onSelect={select} />
            {filtered.length === 0 && (
              <p className="asha-empty">
                {tr(
                  view === 'referrals'
                    ? 'No pending sample referrals.'
                    : view === 'followups'
                      ? 'No sample follow-ups due.'
                      : 'No matching sample records.',
                )}
              </p>
            )}
            <PatientDetail patient={selected} onClose={close} tr={tr} />
          </section>
        </>
      )}

      <p className="asha-clinical-note">
        {tr('ASHA workers coordinate care. Diagnosis and medication decisions belong to qualified clinicians.')}
      </p>
    </div>
  );
}
