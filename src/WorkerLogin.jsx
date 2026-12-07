import React,{useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {ArrowRight,ChevronDown,ClipboardCheck,Eye,EyeOff,Fingerprint,Headset,HeartPulse,Home,LockKeyhole,Plus,ShieldPlus,UserRound,UsersRound} from 'lucide-react';
import {LanguageSelect,useI18n} from './i18n';
import {Modal} from './community/shared';
import './worker-login.css';

export const WORKER_REMEMBER_KEY='manyam-worker-login-name';
export function rememberedWorkerIdentity(){try{return(localStorage.getItem(WORKER_REMEMBER_KEY)||'').slice(0,120)}catch{return''}}

function WorkerBrand(){const{tr}=useI18n();return <Link to="/" className="worker-brand" aria-label="Manyam SickleCare AI"><span className="worker-brand-emblem"><img src="/brand/manyam-emblem.webp" alt=""/><Plus size={24} strokeWidth={4}/></span><span>Manyam<strong>SickleCare AI</strong><small>{tr('Health for Every Home')}</small></span></Link>}

function CommunityEmblem(){return <svg className="worker-community-emblem" viewBox="0 0 180 120" aria-hidden="true"><defs><linearGradient id="worker-care-arc" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#71d376"/><stop offset="1" stopColor="#00a094"/></linearGradient></defs><path d="M54 26C12 46 9 87 40 103 20 68 35 40 54 26Z" fill="url(#worker-care-arc)"/><path d="M130 25c38 17 47 57 17 78 16-33 3-61-17-78Z" fill="#88d6be"/><path d="M76 14a7 7 0 0 1 7-7h14a7 7 0 0 1 7 7v17l-14 9-14-9Z" fill="#008f7b"/><path d="M88 13h5v6h6v5h-6v6h-5v-6h-6v-5h6Z" fill="white"/><g fill="#008e82"><ellipse cx="90" cy="62" rx="14" ry="17"/><path d="M76 61c-4 10-2 15-7 20h42c-5-5-3-11-7-20Z"/><path d="M66 102c0-17 9-23 24-23s25 6 25 23v6c-17 7-33 7-49 0Z"/><ellipse cx="48" cy="65" rx="10" ry="13"/><path d="M30 102c0-15 4-23 17-23s19 7 19 22v7c-15-2-27-3-36-6Z"/><ellipse cx="132" cy="65" rx="10" ry="13"/><path d="M113 102c0-16 6-23 19-23s19 8 19 23c-12 4-24 6-38 7Z"/></g><g fill="none" stroke="#eafff7" strokeWidth="2"><path d="m79 82 11 24 12-24M42 80l5 13 6-13m73 0 6 13 6-13M77 105c0-15 26-15 26 0M90 106v9"/><circle cx="106" cy="104" r="3"/></g></svg>}

export default function WorkerLogin({role,roles,identity,password,visible,error,onIdentity,onPassword,onVisible,onSubmit,onFill}){
  const{tr}=useI18n(),location=useLocation();const[remember,setRemember]=useState(()=>Boolean(rememberedWorkerIdentity())),[help,setHelp]=useState(null);
  const submit=event=>{const success=onSubmit(event);if(success){try{if(remember)localStorage.setItem(WORKER_REMEMBER_KEY,identity.trim());else localStorage.removeItem(WORKER_REMEMBER_KEY)}catch{/* Sign-in does not depend on persistent browser storage. */}}};
  const features=[[UsersRound,'Register Patients'],[ClipboardCheck,'Record Health Data'],[ShieldPlus,'Track Follow-ups'],[HeartPulse,'Improve Community Health']];
  return <div className="role-login worker-portal" data-role="asha" style={{'--role-accent':role.color}}>
    <svg width="0" height="0" className="worker-svg-defs" aria-hidden="true"><defs><clipPath id="worker-scene-clip" clipPathUnits="objectBoundingBox"><path d="M0 0H1C.97 .2 .88 .35 .88 .56C.9 .8 .84 .95 .66 1H0Z"/></clipPath></defs></svg>
    <aside className="login-story worker-scene scene-asha"><img className="worker-scene-photo" src="/login/asha-village.webp" alt="" fetchPriority="high"/><div className="worker-scene-shade"/>
      <div className="worker-story-copy"><h2>{tr('Healthy Community,')}<strong>{tr('Stronger India')}</strong></h2><p>{tr('Empowering ASHA Workers to')}<br/>{tr('build a healthier tomorrow')}</p><ul>{features.map(([Icon,label])=><li key={label}><span><Icon size={21}/></span>{tr(label)}</li>)}</ul></div>
      <p className="worker-quote">{tr('Together for a')}<br/><span>{tr('Healthier Society')}</span></p>
    </aside>
    <header className="worker-header"><WorkerBrand/><span className="worker-header-rule"/><div><strong>{tr('ASHA Worker Portal')}</strong><span>{tr('Community Health Management')}</span></div></header>
    <div className="worker-top-actions">
      <Link to="/" className="worker-home-btn"><Home size={16} aria-hidden="true"/><span>{tr('Home')}</span></Link>
      <div className="worker-language"><LanguageSelect/><ChevronDown size={14} className="worker-language-chevron" aria-hidden="true"/></div>
    </div>
    <Plus className="worker-cross worker-cross-large" size={52} strokeWidth={5} aria-hidden="true"/><Plus className="worker-cross worker-cross-small" size={29} strokeWidth={5} aria-hidden="true"/>
    <svg className="worker-botanical" viewBox="0 0 105 200" aria-hidden="true"><g fill="#76d3c3"><path d="M91 3C37 23 46 61 91 81 111 43 104 20 91 3ZM37 32C4 48 22 91 68 101 73 67 57 43 37 32ZM96 95C57 82 50 105 62 142 101 139 119 115 96 95ZM29 112C5 130 19 164 57 166 57 135 45 117 29 112ZM98 151C62 135 54 167 61 192 84 189 102 174 98 151Z"/></g><path d="M65 200Q79 85 93 21" fill="none" stroke="#76d3c3" strokeWidth="3"/></svg>
    <svg className="worker-ribbon" viewBox="0 0 1000 240" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="worker-ribbon-fill"><stop stopColor="#009d90"/><stop offset=".55" stopColor="#008f83"/><stop offset="1" stopColor="#91e2d5" stopOpacity=".35"/></linearGradient></defs><path d="M0 240C200 175 430 260 560 0c70 160 183 200 440 99v141Z" fill="#00b7aa"/><path d="M0 240C217 188 430 265 585 52c90 170 220 144 415 91v97Z" fill="#4dcbb8"/><path d="M0 240c231-68 437 33 616-123 90 125 222 91 384 64v59Z" fill="url(#worker-ribbon-fill)"/></svg>
    <svg className="worker-village-art" viewBox="0 0 420 140" aria-hidden="true"><g fill="#20b49c" opacity=".45"><path d="M0 140c49-35 84-14 116-38 27-20 47-39 79-33 36 7 40-30 69-23 37 9 72-41 156-36v130Z" opacity=".2"/><path d="m254 83 60-31 56 31v9H254Z"/><path d="M269 90h91v43h-91Z"/><path d="M295 106h15v27h-15Z" fill="#edfcf8"/><path d="m335 110 40-23 45 23v8h-85Zm-1 8h86v22h-86ZM97 115l41-20 44 20v7H97Zm9 7h70v18h-70Z"/><path d="M221 130q5-48-8-83l8-3q10 38 8 86Zm-1-81q-43-36-52-6 21-14 52 6Zm2-1q32-38 50-12-24-12-50 12Zm-2 1q-8-44 15-43-13 15-15 43Z"/><circle cx="46" cy="123" r="15"/><circle cx="71" cy="127" r="18"/><path d="M43 131h7v9h-7Zm25 0h7v9h-7Z"/></g></svg>
    <main className="login-form-side worker-auth-area"><section className="worker-login-card">
      <CommunityEmblem/><h1 aria-label={tr(role.name)+tr(' login')}>{tr('Welcome Back')}</h1><p className="worker-login-subtitle">{tr('Login to access your ASHA Worker Dashboard')}</p>
      <form onSubmit={submit} className="worker-login-form">
        <label className="worker-input"><span className="worker-sr-only">{tr('Username / ASHA ID')}</span><UserRound size={23}/><input name="identity" type="text" autoComplete="username" placeholder={tr('Username / ASHA ID')} value={identity} required onChange={event=>onIdentity(event.target.value)}/></label>
        <label className="worker-input worker-password"><span className="worker-sr-only">{tr('Password')}</span><LockKeyhole size={22}/><input name="password" autoComplete="current-password" type={visible?'text':'password'} placeholder={tr('Password')} value={password} required onChange={event=>onPassword(event.target.value)}/><button type="button" onClick={onVisible} aria-label={tr(visible?'Hide password':'Show password')}>{visible?<Eye size={19}/>:<EyeOff size={19}/>}</button></label>
        <div className="worker-form-options"><label><input type="checkbox" checked={remember} onChange={event=>{setRemember(event.target.checked);if(!event.target.checked)try{localStorage.removeItem(WORKER_REMEMBER_KEY)}catch{}}}/>{tr('Remember Me')}</label><button type="button" onClick={()=>setHelp('password')}>{tr('Forgot Password?')}</button></div>
        {error&&<p className="login-error" role="alert">{tr(error)}</p>}
        <button className="login-submit worker-submit" type="submit" aria-label={tr('Sign in as ')+tr(role.name.toLowerCase())}><span>{tr('Login')}<ArrowRight size={23}/></span><i aria-hidden="true"><ArrowRight size={22}/></i></button>
      </form>
      <div className="worker-or"><span/>{tr('or')}<span/></div><button type="button" className="worker-biometric" onClick={()=>setHelp('biometric')}><Fingerprint size={22}/>{tr('Login with Biometric')}</button>
      <button type="button" className="worker-support" onClick={()=>setHelp('support')}><Headset size={17}/>{tr('Need Help? Contact Support')}</button>
    </section>
    <div className="worker-portal-links"><nav className="login-role-switcher" aria-label={tr('Choose a different role')}>{roles.map(option=><Link key={option.id} to={'/login/'+option.id} state={location.state} className={role.id===option.id?'active':''} aria-current={role.id===option.id?'page':undefined} aria-label={tr(option.name)+' '+tr('login')} title={tr(option.name)}><option.icon size={15}/></Link>)}</nav><span/><button type="button" onClick={onFill}>{tr('Fill login details')}</button></div>
    </main>
    {help&&<Modal title={help==='biometric'?'Biometric sign-in':help==='password'?'Password assistance':'Login support'} onClose={()=>setHelp(null)}><div className="worker-help-content">{help==='biometric'?<><Fingerprint size={38}/><p>{tr('Biometric sign-in is not configured for this workspace. Use your worker email or ASHA ID and password.')}</p></>:<><Headset size={34}/><p>{tr(help==='password'?'Password recovery is not connected. Use the workspace account below or contact your programme administrator.':'Use these workspace credentials to sign in. For access changes, contact your programme administrator.')}</p><dl><div><dt>{tr('ASHA ID')}</dt><dd>{role.workerId}</dd></div><div><dt>{tr('Worker email')}</dt><dd>{role.identity}</dd></div><div><dt>{tr('Password')}</dt><dd>{role.passwordHint}</dd></div></dl><button className="btn" onClick={()=>{onFill();setHelp(null)}}>{tr('Fill login details')}</button></>}<p className="worker-help-note">{tr('Remember Me stores only your username on this device, never your password.')}</p></div></Modal>}
  </div>;
}
