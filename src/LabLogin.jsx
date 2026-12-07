import React,{useState} from 'react';
import {ArrowRight,ChevronDown,Droplet,Eye,EyeOff,FilePlus2,Fingerprint,Headset,LockKeyhole,ShieldCheck,TestTubes,UserRound} from 'lucide-react';
import {LanguageSelect,useI18n} from './i18n';
import {PortalBrand,PortalHelpModal,PortalRoleLinks,readRememberedIdentity,saveRememberedIdentity} from './PortalLoginShared';
import './lab-login.css';

export const LAB_REMEMBER_KEY='manyam-lab-login-name';
export function rememberedLabIdentity(){return readRememberedIdentity(LAB_REMEMBER_KEY)}

function LabEmblem(){
  return <svg className="lab-microscope-emblem" viewBox="0 0 180 120" aria-hidden="true">
    <defs>
      <linearGradient id="lab-emblem-grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#129e83"/>
        <stop offset="100%" stopColor="#046a58"/>
      </linearGradient>
    </defs>
    {/* Left & right laurel branches */}
    <g fill="#5ecfb6">
      <path d="M55 96c-6-5-12-8-18-8 3 6 9 10 18 8Zm-8-14c-8-4-14-5-20-3 5 6 12 8 20 3Zm-5-16c-8-2-14-1-19 2 6 5 13 5 19-2Zm-1-17c-7 0-13 2-17 7 7 3 14 1 17-7Zm4-16c-6 2-11 6-14 12 7 1 13-3 14-12Z"/>
      <path d="M58 97c-14-16-18-40-10-63" fill="none" stroke="#5ecfb6" strokeWidth="2.4" strokeLinecap="round"/>
      <path d="M125 96c6-5 12-8 18-8-3 6-9 10-18 8Zm8-14c8-4 14-5 20-3-5 6-12 8-20 3Zm5-16c8-2 14-1 19 2-6 5-13 5-19-2Zm1-17c7 0 13 2 17 7-7 3-14 1-17-7Zm-4-16c6 2 11 6 14 12-7 1-13-3-14-12Z"/>
      <path d="M122 97c14-16 18-40 10-63" fill="none" stroke="#5ecfb6" strokeWidth="2.4" strokeLinecap="round"/>
    </g>
    {/* Microscope silhouette */}
    <g fill="url(#lab-emblem-grad)">
      <rect x="85" y="13" width="13" height="32" rx="3" transform="rotate(24 91 29)"/>
      <rect x="74" y="38" width="18" height="7" rx="2" transform="rotate(24 83 41)"/>
      <path d="M97 35c14 6 20 20 17 34-2 10-8 18-17 22l-5-8c7-3 11-9 13-16 2-10-2-20-12-25Z"/>
      <rect x="65" y="65" width="24" height="5" rx="2"/>
      <rect x="66" y="92" width="48" height="8" rx="4"/>
      <path d="M84 85h14l4 8H80Z"/>
    </g>
    <circle cx="98" cy="48" r="4" fill="#ffffff"/>
  </svg>;
}

export default function LabLogin({role,roles,identity,password,visible,error,onIdentity,onPassword,onVisible,onSubmit,onFill}){
  const{tr}=useI18n();
  const[remember,setRemember]=useState(()=>Boolean(rememberedLabIdentity())),[help,setHelp]=useState(null);
  const submit=event=>{
    const success=onSubmit(event);
    if(success)saveRememberedIdentity(LAB_REMEMBER_KEY,identity,remember);
  };
  const features=[
    [TestTubes,'Sample','Management'],
    [Droplet,'CBC','Analysis'],
    [FilePlus2,'Laboratory','Reports'],
    [ShieldCheck,'Quality','Control']
  ];
  return <div className="role-login lab-portal" data-role="lab" style={{'--role-accent':role.color}}>
    <svg width="0" height="0" className="lab-svg-defs" aria-hidden="true">
      <defs>
        <clipPath id="lab-scene-clip" clipPathUnits="objectBoundingBox">
          <path d="M0 0H1C.94 .18 .89 .36 .86 .56C.84 .76 .82 .90 .79 1H0Z"/>
        </clipPath>
      </defs>
    </svg>

    <aside className="login-story lab-scene scene-lab">
      <img className="lab-scene-photo" src="/login/lab-portal.jpg" alt="" fetchPriority="high"/>
      <div className="lab-scene-shade"/>
      <div className="lab-story-copy">
        <h2>{tr('Precision in')}<strong>{tr('Every Test')}</strong></h2>
        <p>{tr('Reliable laboratory services for healthier tribal communities.')}</p>
        <ul>
          {features.map(([Icon,line1,line2])=><li key={line1+line2}>
            <span><Icon size={21}/></span>
            <div>{tr(line1)}<br/>{tr(line2)}</div>
          </li>)}
        </ul>
      </div>
    </aside>

    <header className="lab-header">
      <PortalBrand className="lab-brand" emblemClass="lab-brand-emblem"/>
      <span className="lab-header-rule"/>
      <div><strong>{tr('Community Health')}</strong><span>{tr('Management System')}</span></div>
    </header>

    <div className="lab-language">
      <LanguageSelect/>
      <ChevronDown size={14} className="lab-language-chevron" aria-hidden="true"/>
    </div>

    <div className="lab-bottom-decor" aria-hidden="true">
      <svg className="lab-bottom-wave" viewBox="0 0 1440 160" preserveAspectRatio="none">
        <defs>
          <linearGradient id="lab-wave-grad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#0a8f7e" stopOpacity=".82"/>
            <stop offset="48%" stopColor="#1eb5a3" stopOpacity=".72"/>
            <stop offset="100%" stopColor="#9ce9dc" stopOpacity=".45"/>
          </linearGradient>
        </defs>
        <path d="M0 36C140 8 280 42 465 96C675 156 980 94 1210 38C1315 12 1385 16 1440 28V160H0Z" fill="url(#lab-wave-grad)" opacity=".48"/>
        <path d="M0 112C180 62 340 84 530 120C740 160 1010 104 1230 58C1330 37 1395 44 1440 56V160H0Z" fill="url(#lab-wave-grad)"/>
        <path d="M0 112C180 62 340 84 530 120C740 160 1010 104 1230 58C1330 37 1395 44 1440 56" fill="none" stroke="#53e6d3" strokeWidth="2.5" opacity=".7"/>
      </svg>
      <svg className="lab-village-inset" viewBox="0 0 360 120" preserveAspectRatio="none">
        <defs>
          <clipPath id="lab-village-clip">
            <path d="M0 24C100 6 195 26 295 68C325 81 345 99 360 120H0Z"/>
          </clipPath>
          <linearGradient id="lab-hill-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1f8b7d"/>
            <stop offset="100%" stopColor="#0c5449"/>
          </linearGradient>
        </defs>
        <g clipPath="url(#lab-village-clip)">
          <rect width="360" height="120" fill="url(#lab-hill-sky)"/>
          <path d="M0 54C75 28 158 44 242 82C282 100 322 110 360 120H0Z" fill="#177865"/>
          <path d="M0 82C72 64 152 76 238 106L305 120H0Z" fill="#238e6d"/>
          <g transform="translate(86,66)">
            <polygon points="0,16 26,0 52,16" fill="#d78f4f"/>
            <rect x="6" y="16" width="40" height="22" fill="#f0dfb8"/>
            <rect x="20" y="22" width="11" height="16" fill="#5b3e24"/>
            <rect x="10" y="21" width="6" height="6" fill="#ffe18c"/>
            <rect x="35" y="21" width="6" height="6" fill="#ffe18c"/>
          </g>
          <g transform="translate(154,82) scale(0.76)">
            <polygon points="0,16 24,0 48,16" fill="#c67d42"/>
            <rect x="5" y="16" width="38" height="20" fill="#e6d1a5"/>
            <rect x="18" y="22" width="10" height="14" fill="#5b3e24"/>
            <rect x="33" y="20" width="6" height="6" fill="#ffe18c"/>
          </g>
          <path d="M0 24C100 6 195 26 295 68C325 81 345 99 360 120" fill="none" stroke="#62ebd9" strokeWidth="2.2" opacity=".75"/>
        </g>
      </svg>
    </div>

    <main className="login-form-side lab-auth-area">
      <section className="lab-login-card">
        <LabEmblem/>
        <h1 aria-label={tr(role.name)+tr(' login')}>{tr('Laboratory Technician Portal')}</h1>
        <p className="lab-login-subtitle"><span/>{tr('Secure access to laboratory services')}<span/></p>

        <form onSubmit={submit} className="lab-login-form">
          <label className="lab-input">
            <span className="lab-sr-only">{tr('Technician ID / Email')}</span>
            <UserRound size={21}/>
            <input name="identity" type="text" autoComplete="username" placeholder={tr('Technician ID / Email')} value={identity} required onChange={event=>onIdentity(event.target.value)}/>
          </label>

          <label className="lab-input lab-password">
            <span className="lab-sr-only">{tr('Password')}</span>
            <LockKeyhole size={20}/>
            <input name="password" autoComplete="current-password" type={visible?'text':'password'} placeholder={tr('Password')} value={password} required onChange={event=>onPassword(event.target.value)}/>
            <button type="button" onClick={onVisible} aria-label={tr(visible?'Hide password':'Show password')}>
              {visible?<Eye size={19}/>:<EyeOff size={19}/>}
            </button>
          </label>

          <div className="lab-form-options">
            <label>
              <input type="checkbox" checked={remember} onChange={event=>{setRemember(event.target.checked);if(!event.target.checked)saveRememberedIdentity(LAB_REMEMBER_KEY,'',false)}}/>
              {tr('Remember me')}
            </label>
            <button type="button" onClick={()=>setHelp('password')}>{tr('Forgot password?')}</button>
          </div>

          {error&&<p className="login-error" role="alert">{tr(error)}</p>}

          <button className="login-submit lab-submit" type="submit" aria-label={tr('Sign in as ')+tr(role.name.toLowerCase())}>
            <span className="lab-submit-icon" aria-hidden="true"><ArrowRight size={17}/></span>
            <span>{tr('Secure Sign In')}</span>
          </button>
        </form>

        <div className="lab-or"><span/>{tr('or')}<span/></div>

        <button type="button" className="lab-passkey" onClick={()=>setHelp('passkey')}>
          <Fingerprint size={21}/>
          {tr('Sign in with Passkey')}
        </button>

        <button type="button" className="lab-support" onClick={()=>setHelp('support')}>
          <Headset size={17}/>
          {tr('Contact Support')}
        </button>
      </section>

      <PortalRoleLinks role={role} roles={roles} onFill={onFill} className="lab-portal-links"/>
    </main>

    <PortalHelpModal
      help={help}
      onClose={()=>setHelp(null)}
      onFill={onFill}
      idLabel="Technician ID"
      idValue={role.labId}
      emailLabel="Laboratory email"
      emailValue={role.identity}
      passwordValue={role.passwordHint}
      passkeyMessage="Passkey sign-in is not configured for this workspace. Use your laboratory email or Technician ID and password."
      passwordMessage="Password recovery is not connected. Use the workspace account below or contact your laboratory supervisor."
      supportMessage="Use these workspace credentials to sign in. For access changes, contact your laboratory supervisor."
      rememberNote="Remember me stores only your username on this device, never your password."
    />
  </div>;
}
