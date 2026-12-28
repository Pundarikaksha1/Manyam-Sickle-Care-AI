import React from 'react';
import {Link,useLocation} from 'react-router-dom';
import {Fingerprint,Headset,Plus} from 'lucide-react';
import {useI18n} from './i18n';
import {Modal} from './community/shared';

export function PortalBrand({className='portal-brand',emblemClass='portal-brand-emblem'}){
  const{tr}=useI18n();
  return <Link to="/" className={className} aria-label="Manyam SickleCare AI">
    <span className={emblemClass}><img src="/brand/manyam-emblem.webp" alt=""/><Plus size={24} strokeWidth={4}/></span>
    <span>Manyam<strong>SickleCare AI</strong><small>{tr('Health for Every Home')}</small></span>
  </Link>;
}

export function PortalRoleLinks({role,roles,className='portal-links'}){
  const{tr}=useI18n(),location=useLocation();
  return <div className={className}>
    <nav className="login-role-switcher" aria-label={tr('Choose a different role')}>
      {roles.map(option=><Link key={option.id} to={'/login/'+option.id} state={location.state} className={role.id===option.id?'active':''} aria-current={role.id===option.id?'page':undefined} aria-label={tr(option.name)+' '+tr('login')} title={tr(option.name)}><option.icon size={15}/></Link>)}
    </nav>
  </div>;
}

export function PortalHelpModal({help,onClose}){
  const{tr}=useI18n();
  if(!help)return null;
  const title=help==='passkey'?'Passkey sign-in':help==='password'?'Password assistance':'Login support';
  return <Modal title={title} onClose={onClose}>
    <div className="portal-help-content">
      {help==='passkey'?<Fingerprint size={38}/>:<Headset size={34}/>}
      <p>{tr('Contact your system administrator for password assistance or account access.')}</p>
    </div>
  </Modal>;
}
