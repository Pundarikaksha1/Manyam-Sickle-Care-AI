import React,{useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {ArrowRight,ChevronDown,ClipboardCheck,Eye,EyeOff,Fingerprint,Headset,Heart,HeartPulse,Home,LockKeyhole,Plus,UserRound,UsersRound} from 'lucide-react';
import {LanguageSelect,useI18n} from './i18n';
import {Modal} from './community/shared';
import './doctor-login.css';

export const DOCTOR_REMEMBER_KEY='manyam-doctor-login-name';
export function rememberedDoctorIdentity(){try{return(localStorage.getItem(DOCTOR_REMEMBER_KEY)||'').slice(0,120)}catch{return''}}

function DoctorBrand(){
  const{tr}=useI18n();
  return <Link to="/" className="doctor-brand" aria-label="Manyam SickleCare AI">
    <span className="doctor-brand-emblem"><img src="/brand/manyam-emblem.webp" alt=""/><Plus size={24} strokeWidth={4}/></span>
    <span>Manyam<strong>Sickcare AI</strong><small>{tr('Health for Every Home')}</small></span>
  </Link>;
}

function CommunityEmblem(){
  return <svg className="doctor-community-emblem" viewBox="0 0 180 120" aria-hidden="true">
    <defs><linearGradient id="doctor-care-arc" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#71d376"/><stop offset="1" stopColor="#00a094"/></linearGradient></defs>
    <path d="M54 26C12 46 9 87 40 103 20 68 35 40 54 26Z" fill="url(#doctor-care-arc)"/>
    <path d="M130 25c38 17 47 57 17 78 16-33 3-61-17-78Z" fill="#88d6be"/>
    <path d="M76 14a7 7 0 0 1 7-7h14a7 7 0 0 1 7 7v17l-14 9-14-9Z" fill="#008f7b"/>
    <path d="M88 13h5v6h6v5h-6v6h-5v-6h-6v-5h6Z" fill="white"/>
    <g fill="#008e82">
      <ellipse cx="90" cy="62" rx="14" ry="17"/>
      <path d="M76 61c-4 10-2 15-7 20h42c-5-5-3-11-7-20Z"/>
      <path d="M66 102c0-17 9-23 24-23s25 6 25 23v6c-17 7-33 7-49 0Z"/>
      <ellipse cx="48" cy="65" rx="10" ry="13"/>
      <path d="M30 102c0-15 4-23 17-23s19 7 19 22v7c-15-2-27-3-36-6Z"/>
      <ellipse cx="132" cy="65" rx="10" ry="13"/>
      <path d="M113 102c0-16 6-23 19-23s19 8 19 23c-12 4-24 6-38 7Z"/>
    </g>
    <g fill="none" stroke="#eafff7" strokeWidth="2">
      <path d="m79 82 11 24 12-24M42 80l5 13 6-13m73 0 6 13 6-13M77 105c0-15 26-15 26 0M90 106v9"/>
      <circle cx="106" cy="104" r="3"/>
    </g>
  </svg>;
}

function DoctorBadgeIcon(){
  return <svg className="doctor-badge-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M23 18c0-6 4-10 9-10s9 4 9 10v3c0 6-4 10-9 10s-9-4-9-10Z" fill="#0d6e61"/>
    <path d="M22 15c2-5 17-6 19 0-3-3-16-3-19 0Z" fill="#084e45"/>
    <path d="M14 54c0-11 7-17 18-17s18 6 18 17v3H14Z" fill="#e9faf6" stroke="#0d6e61" strokeWidth="2.4" strokeLinejoin="round"/>
    <path d="M25 37l7 11 7-11" fill="none" stroke="#0d6e61" strokeWidth="2.4" strokeLinejoin="round"/>
    <path d="M23 38v7c0 4 3 7 7 7m11-14v6" fill="none" stroke="#008b7d" strokeWidth="2.2" strokeLinecap="round"/>
    <circle cx="41" cy="46" r="3" fill="#008b7d"/>
    <circle cx="30" cy="52" r="2.2" fill="#0d6e61"/>
  </svg>;
}

export default function DoctorLogin({role,roles,identity,password,visible,error,onIdentity,onPassword,onVisible,onSubmit,onFill}){
  const{tr}=useI18n(),location=useLocation();
  const[remember,setRemember]=useState(()=>Boolean(rememberedDoctorIdentity())),[help,setHelp]=useState(null);
  const submit=event=>{
    const success=onSubmit(event);
    if(success){
      try{
        if(remember)localStorage.setItem(DOCTOR_REMEMBER_KEY,identity.trim());
        else localStorage.removeItem(DOCTOR_REMEMBER_KEY);
      }catch{/* Sign-in does not depend on persistent browser storage. */}
    }
  };
  const features=[
    [UsersRound,'Patient Care Made Smarter'],
    [ClipboardCheck,'Digital Health Records'],
    [HeartPulse,'Community Wellness'],
    [Home,'Better Healthcare for Every Village']
  ];
  return <div className="role-login doctor-portal" data-role="doctor" style={{'--role-accent':role.color}}>
    <aside className="login-story doctor-scene scene-doctor">
      <img className="doctor-scene-photo" src="/login/doctor-clinic.jpg" alt="" fetchPriority="high"/>
      <div className="doctor-scene-shade"/>
      <div className="doctor-story-copy">
        <h2>{tr('Healthy Community,')}<strong>{tr('Stronger India')}</strong></h2>
        <p>{tr('Empowering Doctors to')}<br/>{tr('build a healthier tomorrow')}</p>
        <ul>{features.map(([Icon,label])=><li key={label}><span><Icon size={20}/></span>{tr(label)}</li>)}</ul>
      </div>
      <p className="doctor-quote">{tr('Together for a')}<br/><span>{tr('Healthier Society')}</span></p>
    </aside>

    <header className="doctor-header">
      <DoctorBrand/>
      <span className="doctor-header-rule"/>
      <div><strong>{tr('Community Health')}</strong><span>{tr('Management System')}</span></div>
    </header>

    <div className="doctor-language">
      <LanguageSelect/>
      <ChevronDown size={14} className="doctor-language-chevron" aria-hidden="true"/>
    </div>

    <svg className="doctor-botanical" viewBox="0 0 105 200" aria-hidden="true">
      <g fill="#76d3c3">
        <path d="M91 3C37 23 46 61 91 81 111 43 104 20 91 3ZM37 32C4 48 22 91 68 101 73 67 57 43 37 32ZM96 95C57 82 50 105 62 142 101 139 119 115 96 95ZM29 112C5 130 19 164 57 166 57 135 45 117 29 112ZM98 151C62 135 54 167 61 192 84 189 102 174 98 151Z"/>
      </g>
      <path d="M65 200Q79 85 93 21" fill="none" stroke="#76d3c3" strokeWidth="3"/>
    </svg>
    <Plus className="doctor-edge-cross" size={34} strokeWidth={5} aria-hidden="true"/>

    <div className="doctor-bottom-bar" aria-hidden="true">
      <svg className="doctor-bottom-wave" viewBox="0 0 1440 160" preserveAspectRatio="none">
        <defs>
          <linearGradient id="doctor-wave-dark" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#003631"/>
            <stop offset="55%" stopColor="#005e54"/>
            <stop offset="100%" stopColor="#8ce0cf" stopOpacity="0.45"/>
          </linearGradient>
          <linearGradient id="doctor-wave-mid" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#006d62" stopOpacity="0.85"/>
            <stop offset="65%" stopColor="#0aa694" stopOpacity="0.65"/>
            <stop offset="100%" stopColor="#b5efe3" stopOpacity="0.35"/>
          </linearGradient>
        </defs>
        <path d="M0 160V48C170 28 310 56 490 72C675 88 830 22 1040 48C1210 69 1330 105 1440 94V160Z" fill="url(#doctor-wave-mid)"/>
        <path d="M0 160V66C190 48 330 84 520 96C700 107 850 54 1060 76C1230 94 1340 120 1440 112V160Z" fill="url(#doctor-wave-dark)"/>
      </svg>
      <svg className="doctor-ecg" viewBox="0 0 260 56">
        <path d="M0 32H44L54 16L62 46L72 6L82 52L92 32H132L140 24L148 39L157 14L166 43L175 32H260" fill="none" stroke="#4fe3cf" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
      <div className="doctor-footer-items">
        <span><i><UsersRound size={15}/></i>{tr('Community Care')}</span>
        <span><i><Home size={15}/></i>{tr('Village Outreach')}</span>
        <span><i><Heart size={15}/></i>{tr('Better Health')}<br/>{tr('Brighter Future')}</span>
      </div>
      <svg className="doctor-children-art" viewBox="0 0 180 76">
        <g fill="#0c6e62" opacity=".7">
          <circle cx="32" cy="24" r="6"/><path d="M25 32h14l3 20h-4l-2 22h-4l-1-16-2 16h-4l-2-22h-3Z"/>
          <circle cx="58" cy="26" r="5.5"/><path d="M51 34h14l4 18h-5l-2 22h-4l-1-16-2 16h-4l-1-22h-4Z"/>
          <circle cx="116" cy="22" r="6"/><path d="M108 30h16l3 21h-4l-2 23h-4l-2-17-2 17h-4l-1-23h-4Z"/>
          <circle cx="144" cy="25" r="5.5"/><path d="M137 33h14l4 19h-5l-2 22h-4l-1-16-2 16h-4l-2-22h-3Z"/>
          <path d="M38 38l14 2M64 40l18-10M108 38l-14-6M136 39l-14 2" stroke="#0c6e62" strokeWidth="3" strokeLinecap="round"/>
        </g>
      </svg>
    </div>

    <main className="login-form-side doctor-auth-area">
      <section className="doctor-login-card">
        <CommunityEmblem/>
        <h1 aria-label={tr(role.name)+tr(' login')}>{tr('Welcome Back')}</h1>
        <p className="doctor-login-subtitle">{tr('Login to access your healthcare portal')}</p>

        <div className="doctor-role-banner">
          <DoctorBadgeIcon/>
          <div>
            <strong>{tr('Doctor')}</strong>
            <span>{tr('Healthcare Professional')}</span>
          </div>
        </div>

        <form onSubmit={submit} className="doctor-login-form">
          <label className="doctor-input">
            <span className="doctor-sr-only">{tr('Username / Doctor ID')}</span>
            <UserRound size={21}/>
            <input name="identity" type="text" autoComplete="username" placeholder={tr('Username / Doctor ID')} value={identity} required onChange={event=>onIdentity(event.target.value)}/>
          </label>

          <label className="doctor-input doctor-password">
            <span className="doctor-sr-only">{tr('Password')}</span>
            <LockKeyhole size={20}/>
            <input name="password" autoComplete="current-password" type={visible?'text':'password'} placeholder={tr('Password')} value={password} required onChange={event=>onPassword(event.target.value)}/>
            <button type="button" onClick={onVisible} aria-label={tr(visible?'Hide password':'Show password')}>
              {visible?<Eye size={19}/>:<EyeOff size={19}/>}
            </button>
          </label>

          <div className="doctor-form-options">
            <label>
              <input type="checkbox" checked={remember} onChange={event=>{setRemember(event.target.checked);if(!event.target.checked)try{localStorage.removeItem(DOCTOR_REMEMBER_KEY)}catch{}}}/>
              {tr('Remember Me')}
            </label>
            <button type="button" onClick={()=>setHelp('password')}>{tr('Forgot Password?')}</button>
          </div>

          {error&&<p className="login-error" role="alert">{tr(error)}</p>}

          <button className="login-submit doctor-submit" type="submit" aria-label={tr('Sign in as ')+tr(role.name.toLowerCase())}>
            <span className="doctor-submit-icon" aria-hidden="true"><ArrowRight size={17}/></span>
            <span>{tr('Login')}</span>
          </button>
        </form>

        <div className="doctor-or"><span/>{tr('or')}<span/></div>

        <button type="button" className="doctor-biometric" onClick={()=>setHelp('biometric')}>
          <Fingerprint size={21}/>
          {tr('Login with Biometric')}
        </button>

        <button type="button" className="doctor-support" onClick={()=>setHelp('support')}>
          <Headset size={17}/>
          {tr('Need Help? Contact Support')}
        </button>
      </section>

      <div className="doctor-portal-links">
        <nav className="login-role-switcher" aria-label={tr('Choose a different role')}>
          {roles.map(option=><Link key={option.id} to={'/login/'+option.id} state={location.state} className={role.id===option.id?'active':''} aria-current={role.id===option.id?'page':undefined} aria-label={tr(option.name)+' '+tr('login')} title={tr(option.name)}><option.icon size={15}/></Link>)}
        </nav>
        <span/>
        <button type="button" onClick={onFill}>{tr('Fill login details')}</button>
      </div>
    </main>

    {help&&<Modal title={help==='biometric'?'Biometric sign-in':help==='password'?'Password assistance':'Login support'} onClose={()=>setHelp(null)}>
      <div className="doctor-help-content">
        {help==='biometric'
          ?<><Fingerprint size={38}/><p>{tr('Biometric sign-in is not configured for this workspace. Use your clinical email or Doctor ID and password.')}</p></>
          :<><Headset size={34}/><p>{tr(help==='password'?'Password recovery is not connected. Use the workspace account below or contact your programme administrator.':'Use these workspace credentials to sign in. For access changes, contact your programme administrator.')}</p>
            <dl>
              <div><dt>{tr('Doctor ID')}</dt><dd>{role.doctorId}</dd></div>
              <div><dt>{tr('Clinical email')}</dt><dd>{role.identity}</dd></div>
              <div><dt>{tr('Password')}</dt><dd>{role.passwordHint}</dd></div>
            </dl>
            <button className="btn" onClick={()=>{onFill();setHelp(null)}}>{tr('Fill login details')}</button>
          </>}
        <p className="doctor-help-note">{tr('Remember Me stores only your username on this device, never your password.')}</p>
      </div>
    </Modal>}
  </div>;
}
