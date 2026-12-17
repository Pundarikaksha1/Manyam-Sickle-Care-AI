import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useAuth} from '../auth';
import {useAccessibility} from './Accessibility';
import {Modal} from './shared';
import {useI18n} from '../i18n';
const SessionContext=createContext(null);
export const useKioskSession=()=>useContext(SessionContext);
export function KioskSessionManager({children}){const{tr}=useI18n(),auth=useAuth(),guide=useAccessibility(),navigate=useNavigate();const[id,setId]=useState(()=>crypto.randomUUID()),[remaining,setRemaining]=useState(180),[notice,setNotice]=useState('');const staff=Boolean(auth.session);const lastActivity=useRef(Date.now()),resetRef=useRef(null),authRef=useRef(auth);authRef.current=auth;
 function reset(exit=false){guide.stop();void authRef.current.signOut();setId(crypto.randomUUID());lastActivity.current=Date.now();setRemaining(180);setNotice('Kiosk session cleared. Ready for the next person.');navigate(exit?'/':'/health-kiosk',{replace:true})}resetRef.current=reset;
 useEffect(()=>{const activity=()=>{lastActivity.current=Date.now();setRemaining(180)};const tick=setInterval(()=>{const seconds=Math.max(0,180-Math.floor((Date.now()-lastActivity.current)/1000));setRemaining(seconds);if(seconds===0)resetRef.current()},1000);window.addEventListener('pointerdown',activity);window.addEventListener('keydown',activity);return()=>{clearInterval(tick);window.removeEventListener('pointerdown',activity);window.removeEventListener('keydown',activity);guide.stop();if(authRef.current.session)void authRef.current.signOut()}},[]);
 return <SessionContext.Provider value={{id,remaining,reset,staff,notice,setNotice}}><div key={id} className="kiosk-session-content">{children}</div>{remaining<=30&&<Modal title="This kiosk session will reset soon" onClose={()=>{lastActivity.current=Date.now();setRemaining(180)}}><p>{remaining} {tr('seconds remaining')}</p><button className="btn" onClick={()=>{lastActivity.current=Date.now();setRemaining(180)}}>{tr('Keep working')}</button><button className="btn secondary" onClick={()=>reset()}>{tr('End session now')}</button></Modal>}</SessionContext.Provider>
}
