import React,{useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {ArrowRight,ChevronDown,Database,Eye,EyeOff,Fingerprint,Headset,LockKeyhole,Plus,Settings,ShieldCheck,UserRound,Users} from 'lucide-react';
import {LanguageSelect,useI18n} from './i18n';
import {Modal} from './community/shared';
import './admin-login.css';

export const ADMIN_REMEMBER_KEY='manyam-admin-login-name';
export function rememberedAdminIdentity(){try{return(localStorage.getItem(ADMIN_REMEMBER_KEY)||'').slice(0,120)}catch{return''}}

function AdminBrand(){
  const{tr}=useI18n();
  return <Link to="/" className="admin-brand" aria-label="Manyam SickleCare AI">
    <span className="admin-brand-emblem"><img src="/brand/manyam-emblem.webp" alt=""/><Plus size={24} strokeWidth={4}/></span>
    <span>Manyam<strong>SickleCare AI</strong><small>{tr('Health for Every Home')}</small></span>
  </Link>;
}

function AdminEmblem(){
  return <svg className="admin-shield-emblem" viewBox="0 0 180 120" aria-hidden="true">
    <defs>
      <linearGradient id="admin-shield-grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#19b898"/>
        <stop offset="100%" stopColor="#047a67"/>
      </linearGradient>
    </defs>
    {/* Left & right laurel leaves */}
    <g fill="#5ecfb6">
      <path d="M52 94c-14-10-20-26-18-45 6 7 11 16 14 27 2 7 3 13 4 18Z"/>
      <path d="M40 76c-12-12-14-28-8-44 6 9 9 19 10 29 0 6-1 11-2 15Z" opacity=".85"/>
      <path d="M35 55c-8-12-6-26 3-38 4 9 5 18 3 27-1 4-3 8-6 11Z" opacity=".7"/>
      <path d="M128 94c14-10 20-26 18-45-6 7-11 16-14 27-2 7-3 13-4 18Z"/>
      <path d="M140 76c12-12 14-28 8-44-6 9-9 19-10 29 0 6 1 11 2 15Z" opacity=".85"/>
      <path d="M145 55c8-12 6-26-3-38-4 9-5 18-3 27 1 4 3 8 6 11Z" opacity=".7"/>
    </g>
    {/* Shield */}
    <path d="M90 12 126 26v28c0 27-15 47-36 56-21-9-36-29-36-56V26Z" fill="url(#admin-shield-grad)" stroke="#ffffff" strokeWidth="3"/>
    <path d="M90 21 117 32v21c0 21-11 37-27 45-16-8-27-24-27-45V32Z" fill="none" stroke="#a6f2e2" strokeWidth="1.5" opacity=".7"/>
    {/* Admin user silhouette */}
    <circle cx="90" cy="48" r="10.5" fill="#ffffff"/>
    <path d="M71 78c0-11 8-17 19-17s19 6 19 17c-6 4-12 7-19 9-7-2-13-5-19-9Z" fill="#ffffff"/>
  </svg>;
}

export default function AdminLogin({role,roles,identity,password,visible,error,onIdentity,onPassword,onVisible,onSubmit,onFill}){
  const{tr}=useI18n(),location=useLocation();
  const[remember,setRemember]=useState(()=>Boolean(rememberedAdminIdentity())),[help,setHelp]=useState(null);
  const submit=event=>{
    const success=onSubmit(event);
    if(success){
      try{
        if(remember)localStorage.setItem(ADMIN_REMEMBER_KEY,identity.trim());
        else localStorage.removeItem(ADMIN_REMEMBER_KEY);
      }catch{/* Sign-in does not depend on persistent browser storage. */}
    }
  };
  const features=[
    [Settings,'System Administration'],
    [Users,'User & Role Management'],
    [Database,'Data & Reports Analytics'],
    [ShieldCheck,'Secure & Compliant']
  ];
  return <div className="role-login admin-portal" data-role="admin" style={{'--role-accent':role.color}}>
    <svg width="0" height="0" className="admin-svg-defs" aria-hidden="true">
      <defs>
        <clipPath id="admin-scene-clip" clipPathUnits="objectBoundingBox">
          <path d="M0 0H1C.94 .18 .89 .36 .86 .56C.84 .76 .82 .90 .79 1H0Z"/>
        </clipPath>
      </defs>
    </svg>

    <aside className="login-story admin-scene scene-admin">
      <img className="admin-scene-photo" src="/login/admin-portal.jpg" alt="" fetchPriority="high"/>
      <div className="admin-scene-shade"/>
      <div className="admin-story-copy">
        <h2>{tr('Administrator')} <strong>{tr('Portal')}</strong></h2>
        <p>{tr('Manage patients, screenings, facilities, programs and community health services across Manyam.')}</p>
      </div>
      <div className="admin-feature-strip" aria-hidden="false">
        {features.map(([Icon,label])=><div key={label} className="admin-feature-item">
          <span><Icon size={21}/></span>
          <b>{tr(label)}</b>
        </div>)}
      </div>
    </aside>

    <header className="admin-header">
      <AdminBrand/>
      <span className="admin-header-rule"/>
      <div><strong>{tr('Community Health')}</strong><span>{tr('Management System')}</span></div>
    </header>

    <div className="admin-language">
      <LanguageSelect/>
      <ChevronDown size={14} className="admin-language-chevron" aria-hidden="true"/>
    </div>

    <svg className="admin-ribbon" viewBox="0 0 900 180" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="admin-wave-a" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#0a8f7e" stopOpacity=".85"/>
          <stop offset="60%" stopColor="#35c2b0" stopOpacity=".55"/>
          <stop offset="100%" stopColor="#b5efe3" stopOpacity=".25"/>
        </linearGradient>
      </defs>
      <path d="M0 180C180 120 390 155 590 70C730 10 820 20 900 45V180Z" fill="url(#admin-wave-a)"/>
      <path d="M0 180C220 140 430 165 650 96C770 58 840 72 900 92V180Z" fill="#007d6e" opacity=".42"/>
    </svg>

    <main className="login-form-side admin-auth-area">
      <section className="admin-login-card">
        <AdminEmblem/>
        <h1 aria-label={tr(role.name)+tr(' login')}>{tr('Administrator Portal')}</h1>
        <p className="admin-login-subtitle"><span/>{tr('Secure access to Manyam SickleCare AI')}<span/></p>

        <form onSubmit={submit} className="admin-login-form">
          <label className="admin-input">
            <span className="admin-sr-only">{tr('Admin ID / Email')}</span>
            <UserRound size={21}/>
            <input name="identity" type="text" autoComplete="username" placeholder={tr('Admin ID / Email')} value={identity} required onChange={event=>onIdentity(event.target.value)}/>
          </label>

          <label className="admin-input admin-password">
            <span className="admin-sr-only">{tr('Password')}</span>
            <LockKeyhole size={20}/>
            <input name="password" autoComplete="current-password" type={visible?'text':'password'} placeholder={tr('Password')} value={password} required onChange={event=>onPassword(event.target.value)}/>
            <button type="button" onClick={onVisible} aria-label={tr(visible?'Hide password':'Show password')}>
              {visible?<Eye size={19}/>:<EyeOff size={19}/>}
            </button>
          </label>

          <div className="admin-form-options">
            <label>
              <input type="checkbox" checked={remember} onChange={event=>{setRemember(event.target.checked);if(!event.target.checked)try{localStorage.removeItem(ADMIN_REMEMBER_KEY)}catch{}}}/>
              {tr('Remember me')}
            </label>
            <button type="button" onClick={()=>setHelp('password')}>{tr('Forgot password?')}</button>
          </div>

          {error&&<p className="login-error" role="alert">{tr(error)}</p>}

          <button className="login-submit admin-submit" type="submit" aria-label={tr('Sign in as ')+tr(role.name.toLowerCase())}>
            <span className="admin-submit-icon" aria-hidden="true"><ArrowRight size={17}/></span>
            <span>{tr('Secure Sign In')}</span>
          </button>
        </form>

        <div className="admin-or"><span/>{tr('or')}<span/></div>

        <button type="button" className="admin-passkey" onClick={()=>setHelp('passkey')}>
          <Fingerprint size={21}/>
          {tr('Sign in with Passkey')}
        </button>

        <button type="button" className="admin-support" onClick={()=>setHelp('support')}>
          <Headset size={17}/>
          {tr('Need Help? Contact Support')}
        </button>
      </section>

      <div className="admin-portal-links">
        <nav className="login-role-switcher" aria-label={tr('Choose a different role')}>
          {roles.map(option=><Link key={option.id} to={'/login/'+option.id} state={location.state} className={role.id===option.id?'active':''} aria-current={role.id===option.id?'page':undefined} aria-label={tr(option.name)+' '+tr('login')} title={tr(option.name)}><option.icon size={15}/></Link>)}
        </nav>
        <span/>
        <button type="button" onClick={onFill}>{tr('Fill login details')}</button>
      </div>
    </main>

    {help&&<Modal title={help==='passkey'?'Passkey sign-in':help==='password'?'Password assistance':'Login support'} onClose={()=>setHelp(null)}>
      <div className="admin-help-content">
        {help==='passkey'
          ?<><Fingerprint size={38}/><p>{tr('Passkey sign-in is not configured for this workspace. Use your administrator email or Admin ID and password.')}</p></>
          :<><Headset size={34}/><p>{tr(help==='password'?'Password recovery is not connected. Use the workspace account below or contact your system administrator.':'Use these workspace credentials to sign in. For access changes, contact your system administrator.')}</p>
            <dl>
              <div><dt>{tr('Admin ID')}</dt><dd>{role.adminId}</dd></div>
              <div><dt>{tr('Administrator email')}</dt><dd>{role.identity}</dd></div>
              <div><dt>{tr('Password')}</dt><dd>{role.passwordHint}</dd></div>
            </dl>
            <button className="btn" onClick={()=>{onFill();setHelp(null)}}>{tr('Fill login details')}</button>
          </>}
        <p className="admin-help-note">{tr('Remember me stores only your username on this device, never your password.')}</p>
      </div>
    </Modal>}
  </div>;
}
