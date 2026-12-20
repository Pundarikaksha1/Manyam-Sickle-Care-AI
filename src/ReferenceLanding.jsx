import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {Activity,ArrowRight,ArrowUpRight,Heart,HeartPulse,Home,MapPin,Menu,Moon,Mouse,Play,ShieldCheck,Sun,UserRound,Users,Volume2,VolumeX,X,Zap} from 'lucide-react';
import {LanguageSelect,useI18n} from './i18n';
import {useApp} from './appContext';
import './reference-landing.css';

const telugu={
  'Home':'హోమ్','About':'మా గురించి','Care That Reaches Every Community':'ప్రతి సమాజానికీ చేరువయ్యే సంరక్షణ',
  'Built for Tribal Families':'గిరిజన కుటుంబాల కోసం','Privacy First':'గోప్యతకు ప్రాధాన్యం',
  'For Tribal Communities':'గిరిజన సమాజాల కోసం','Healthcare within reach for every family.':'ప్రతి కుటుంబానికి అందుబాటులో ఆరోగ్య సంరక్షణ.',
  'AI-Powered Insights':'AI ఆధారిత అవగాహన','Reviewed reports. Clearer next steps.':'పరిశీలించిన నివేదికలు. స్పష్టమైన తదుపరి చర్యలు.',
  'Better Health Tomorrow':'రేపటి మెరుగైన ఆరోగ్యం','Prevent. Protect. Thrive.':'నివారించండి. రక్షించుకోండి. ఆరోగ్యంగా జీవించండి.',
  'Watch Our Impact':'మన సంరక్షణ ప్రయాణం','Watch our impact':'మన సంరక్షణ ప్రయాణం',
  'Health for a Stronger Tomorrow':'ఆరోగ్యవంతమైన రేపటి కోసం','Scroll to Explore':'మరింత తెలుసుకోండి',
  'Andhra Pradesh':'ఆంధ్ర ప్రదేశ్','Open main menu':'ప్రధాన మెనూ తెరవండి','Close main menu':'ప్రధాన మెనూ మూసివేయండి',
  'Care that stays connected.':'నిరంతరం అనుసంధానమైన సంరక్షణ.',
  'A conversation can be the first step.':'ఒక సంభాషణతో మొదటి అడుగు వేయవచ్చు.',
  'Record symptoms and prepare for a conversation with a qualified healthcare worker.':'లక్షణాలను నమోదు చేసి అర్హత గల ఆరోగ్య కార్యకర్తతో సంప్రదింపులకు సిద్ధం కండి.',
  'Make a report easier to understand.':'నివేదికను సులభంగా అర్థం చేసుకోండి.',
  'Read a blood report, check the extracted values, and prepare a draft for clinician review.':'రక్త నివేదికను చదివి, సేకరించిన విలువలను పరిశీలించి, వైద్య సమీక్ష కోసం ముసాయిదాను సిద్ధం చేయండి.',
  'Keep the next care step in view.':'తదుపరి సంరక్షణ చర్యను గుర్తుంచుకోండి.',
  'Bring follow-ups, care notes and patient journeys together in one workspace.':'ఫాలో-అప్‌లు, సంరక్షణ గమనికలు మరియు రోగి ప్రయాణాలను ఒకే వేదికలో చూడండి.',
  'Open screening':'స్క్రీనింగ్ తెరవండి','Review a blood report':'రక్త నివేదికను పరిశీలించండి','Explore the workspace':'కార్యస్థలాన్ని చూడండి',
  'Previous story':'మునుపటి కథనం','Next story':'తదుపరి కథనం','Close care story':'సంరక్షణ కథనం మూసివేయండి',
  'Care journey':'సంరక్షణ ప్రయాణం','Illustrative care photography':'సంరక్షణను చూపించే నమూనా చిత్రం',
  'Heartbeat sound on':'హృదయ స్పందన శబ్దం ఆన్','Heartbeat sound off':'హృదయ స్పందన శబ్దం ఆఫ్',
  'Tap to enable heartbeat sound':'హృదయ స్పందన శబ్దానికి నొక్కండి',
  'Play heartbeat sound':'హృదయ స్పందన శబ్దం వినండి','Mute heartbeat sound':'హృదయ స్పందన శబ్దం ఆపండి'
};
function useCopy(){const{lang,tr}=useI18n();return{lang,t:text=>lang==='te'?(telugu[text]||tr(text)):text}}

function LandingLogo(){return <Link className="launch-brand" to="/" aria-label="Manyam SickleCare AI"><svg width="43" height="49" viewBox="0 0 43 52" aria-hidden="true"><defs><linearGradient id="launch-logo-fill" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#9bfff1"/><stop offset=".5" stopColor="#05e2c7"/><stop offset="1" stopColor="#00aebf"/></linearGradient></defs><path d="M21.5 1 33 21.5 21.5 34 10 21.5Z" fill="url(#launch-logo-fill)"/><path d="M4 19c11 3 17 10 17.5 22C10 38 3 31 4 19Z" fill="#16e6d4"/><path d="M39 19c-11 3-17 10-17.5 22C33 38 40 31 39 19Z" fill="#00b9b5"/><path d="M4 34c1 11 9 16 17.5 16S38 45 39 34c-5 7-11 9-17.5 9S9 41 4 34Z" fill="url(#launch-logo-fill)"/><path d="m21.5 9 6 12-6 7-6-7Z" fill="#001e30" opacity=".6"/></svg><span>Manyam<small>HEALTHCARE</small></span></Link>}

const HERO_W=1774,HERO_H=887;
const BEAT_PERIOD=1.125,LOOP_START=0.20,LOOP_END=9.20,S1_OFFSET=0.10,S2_OFFSET=0.46;
const ORBIT_CELLS=[
  {id:'r1',orbit:'primary',delay:0,size:64,tilt:-18},
  {id:'r2',orbit:'primary',delay:-1.75,size:52,tilt:14},
  {id:'r3',orbit:'primary',delay:-3.5,size:58,tilt:-26},
  {id:'r4',orbit:'primary',delay:-5.25,size:46,tilt:22},
  {id:'r5',orbit:'primary',delay:-7,size:62,tilt:-12},
  {id:'r6',orbit:'primary',delay:-8.75,size:50,tilt:28},
  {id:'r7',orbit:'primary',delay:-10.5,size:56,tilt:-22},
  {id:'r8',orbit:'primary',delay:-12.25,size:48,tilt:10},
  {id:'o1',orbit:'outer',delay:-1,size:38,tilt:16},
  {id:'o2',orbit:'outer',delay:-5.5,size:44,tilt:-20},
  {id:'o3',orbit:'outer',delay:-10,size:36,tilt:24},
  {id:'o4',orbit:'outer',delay:-14.5,size:42,tilt:-14},
];

function parseObjectPos(pos){
  const parts=(pos||'50% 50%').split(/\s+/);
  const parsePart=(value,fallback)=>{
    if(!value)return fallback;
    if(value==='left'||value==='top')return 0;
    if(value==='center')return .5;
    if(value==='right'||value==='bottom')return 1;
    const n=parseFloat(value);
    return Number.isFinite(n)?n/100:fallback;
  };
  return [parsePart(parts[0],.5),parsePart(parts[1],.5)];
}

function beatBump(x,center,rise,fall){
  const d=x-center;
  if(d<-rise||d>fall)return 0;
  return d<0?Math.pow(1+d/rise,2):Math.pow(1-d/fall,2.2);
}

function isHomeHash(){
  const h=window.location.hash;
  return !h||h==='#'||h==='#/'||h.startsWith('#/?');
}

export default function ReferenceLanding({children}){
  const{lang,t}=useCopy();const{dark,setDark}=useApp();const[menu,setMenu]=useState(false);
  const location=useLocation();
  const isHome=location.pathname==='/';
  const backdropRef=useRef(null),pulseRef=useRef(null),auraRef=useRef(null);
  const audioCtxRef=useRef(null),audioBufRef=useRef(null),sourceRef=useRef(null),gainRef=useRef(null),startTimeRef=useRef(0),rafRef=useRef(0),mutedRef=useRef(false),unmountedRef=useRef(false),startingRef=useRef(false),fetchAbortRef=useRef(null),startAudioRef=useRef(null);
  const[soundState,setSoundState]=useState('waiting');
  const[stageStyle,setStageStyle]=useState({display:'none'});
  useLayoutEffect(()=>{
    const img=backdropRef.current;
    if(!img)return;
    const sync=()=>{
      const w=img.clientWidth,h=img.clientHeight;
      if(!w||!h)return;
      const scale=Math.max(w/HERO_W,h/HERO_H);
      const[px,py]=parseObjectPos(getComputedStyle(img).objectPosition);
      const tx=(w-HERO_W*scale)*px,ty=(h-HERO_H*scale)*py;
      setStageStyle({transform:`translate(${tx}px, ${ty}px) scale(${scale})`});
    };
    sync();
    const ro=new ResizeObserver(sync);
    ro.observe(img);
    window.addEventListener('resize',sync);
    return()=>{ro.disconnect();window.removeEventListener('resize',sync)};
  },[]);
  useEffect(()=>{
    unmountedRef.current=!isHome;
    const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
    const clearSync=()=>{
      if(rafRef.current){cancelAnimationFrame(rafRef.current);rafRef.current=0}
      if(pulseRef.current){pulseRef.current.style.transform='';pulseRef.current.style.filter=''}
      if(auraRef.current){auraRef.current.style.transform='';auraRef.current.style.opacity=''}
    };
    const stopAudio=()=>{
      startingRef.current=false;
      fetchAbortRef.current?.abort();
      fetchAbortRef.current=null;
      clearSync();
      const prev=window.__manyamHeartbeat;
      if(prev){
        if(prev.gain){try{prev.gain.gain.value=0;prev.gain.disconnect()}catch{}}
        if(prev.src){try{prev.src.stop(0)}catch{}try{prev.src.disconnect()}catch{}}
        if(prev.ctx){try{prev.ctx.suspend().catch(()=>{})}catch{}try{prev.ctx.close().catch(()=>{})}catch{}}
        window.__manyamHeartbeat=null;
      }
      if(gainRef.current){try{gainRef.current.gain.setValueAtTime(0,audioCtxRef.current?.currentTime||0);gainRef.current.gain.value=0;gainRef.current.disconnect()}catch{}gainRef.current=null}
      if(sourceRef.current){try{sourceRef.current.stop(0)}catch{}try{sourceRef.current.disconnect()}catch{}sourceRef.current=null}
      if(audioCtxRef.current){const c=audioCtxRef.current;audioCtxRef.current=null;try{c.suspend().catch(()=>{})}catch{}try{c.close().catch(()=>{})}catch{}}
    };
    if(!isHome){
      stopAudio();
      setSoundState('muted');
      return;
    }
    const tick=()=>{
      const ctx=audioCtxRef.current;
      if(unmountedRef.current||mutedRef.current||!isHomeHash()||!ctx||ctx.state!=='running'||!sourceRef.current){
        if(!isHomeHash())stopAudio();
        else clearSync();
        return;
      }
      if(!reducedMotion()){
        const phase=Math.max(0,ctx.currentTime-startTimeRef.current)%BEAT_PERIOD;
        const s1=beatBump(phase,S1_OFFSET,0.045,0.22);
        const s2=0.72*beatBump(phase,S2_OFFSET,0.04,0.20);
        const intensity=Math.max(s1,s2);
        if(pulseRef.current){
          pulseRef.current.style.transform=`scale(${(1+0.075*intensity).toFixed(4)})`;
          pulseRef.current.style.filter=`drop-shadow(0 0 ${(12+16*intensity).toFixed(1)}px rgba(255,60,96,${(0.22+0.45*intensity).toFixed(2)}))`;
        }
        if(auraRef.current){
          auraRef.current.style.transform=`translate(-50%, -50%) scale(${(0.96+0.20*intensity).toFixed(4)})`;
          auraRef.current.style.opacity=(0.60+0.40*intensity).toFixed(3);
        }
      }
      rafRef.current=requestAnimationFrame(tick);
    };
    const startAudio=async()=>{
      if(unmountedRef.current||mutedRef.current||startingRef.current||sourceRef.current||!isHomeHash())return;
      const AudioCtx=window.AudioContext||window.webkitAudioContext;
      if(!AudioCtx)return;
      startingRef.current=true;
      try{
        if(!audioCtxRef.current||audioCtxRef.current.state==='closed')audioCtxRef.current=new AudioCtx();
        const ctx=audioCtxRef.current;
        const resumePromise=ctx.state==='suspended'?ctx.resume().catch(()=>{}):Promise.resolve();
        await resumePromise;
        if(unmountedRef.current||mutedRef.current||!isHomeHash()){stopAudio();return}
        if(ctx.state!=='running'){setSoundState('waiting');return}
        if(!audioBufRef.current){
          const ac=new AbortController();
          fetchAbortRef.current=ac;
          const res=await fetch('/audio/heartbeat.mp3',{signal:ac.signal});
          if(!res.ok){setSoundState('muted');return}
          const arr=await res.arrayBuffer();
          if(unmountedRef.current||mutedRef.current||!isHomeHash()){stopAudio();return}
          audioBufRef.current=await ctx.decodeAudioData(arr);
        }
        if(unmountedRef.current||mutedRef.current||sourceRef.current||!isHomeHash()){stopAudio();return}
        const src=ctx.createBufferSource();
        const gain=ctx.createGain();
        gain.gain.value=0.75;
        src.buffer=audioBufRef.current;
        src.loop=true;
        src.loopStart=LOOP_START;
        src.loopEnd=Math.min(LOOP_END,audioBufRef.current.duration);
        src.connect(gain);
        gain.connect(ctx.destination);
        const when=ctx.currentTime+0.02;
        src.start(when,LOOP_START);
        sourceRef.current=src;
        gainRef.current=gain;
        window.__manyamHeartbeat={ctx,src,gain};
        startTimeRef.current=when;
        setSoundState('playing');
        rafRef.current=requestAnimationFrame(tick);
      }catch{
        if(!unmountedRef.current)setSoundState('waiting');
      }finally{startingRef.current=false}
    };
    startAudioRef.current={startAudio,stopAudio};
    const unlock=event=>{
      if(mutedRef.current||sourceRef.current||!isHomeHash())return;
      if(event?.target?.closest?.('a[href], .launch-sound-toggle'))return;
      startAudio();
    };
    const onHashChange=()=>{if(!isHomeHash())stopAudio()};
    startAudio();
    window.addEventListener('pointerdown',unlock,{passive:true});
    window.addEventListener('keydown',unlock,{passive:true});
    window.addEventListener('hashchange',onHashChange);
    return()=>{
      unmountedRef.current=true;
      startAudioRef.current=null;
      window.removeEventListener('pointerdown',unlock);
      window.removeEventListener('keydown',unlock);
      window.removeEventListener('hashchange',onHashChange);
      stopAudio();
    };
  },[isHome]);
  const toggleSound=async e=>{
    e?.stopPropagation?.();
    if(soundState==='playing'||sourceRef.current||startingRef.current){
      mutedRef.current=true;
      startAudioRef.current?.stopAudio();
      setSoundState('muted');
      return;
    }
    mutedRef.current=false;
    await startAudioRef.current?.startAudio();
  };
  const scroll=id=>{setMenu(false);document.getElementById(id)?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})};
  const features=[{Icon:Users,title:'For Tribal Communities',text:'Healthcare within reach for every family.',path:'/health-kiosk'},
    {Icon:Zap,title:'AI-Powered Insights',text:'Reviewed reports. Clearer next steps.',path:'/blood-report'},
    ];
  return <div className="landing reference-landing" data-language={lang}>
    <section className="launch-screen" id="home" aria-label={t('Home')}>
      <img ref={backdropRef} className="launch-backdrop" src="/landing/heart-village.webp" alt="" fetchPriority="high"/>
      <div className="launch-heart-stage" style={stageStyle} aria-hidden="true">
        <div ref={auraRef} className="launch-heart-aura"/>
        <div ref={pulseRef} className="launch-heart-pulse">
          <img src="/landing/heart-village.webp" alt="" draggable="false"/>
        </div>
        {ORBIT_CELLS.map(cell=><div key={cell.id} className={`launch-rbc launch-rbc--${cell.orbit}`} style={{'--rbc-delay':`${cell.delay}s`,'--rbc-size':`${cell.size}px`,'--rbc-tilt':`${cell.tilt}deg`}}>
          <span className="launch-rbc-disc"><i/></span>
        </div>)}
      </div>
      <div className="launch-atmosphere" aria-hidden="true"/>
      <header className="launch-header">
        <LandingLogo/>
        <nav className={'launch-nav '+(menu?'is-open':'')} aria-label={t('Main navigation')}>
          <button className="is-active" onClick={()=>scroll('home')} aria-current="page"><Home size={16} fill="currentColor"/>{t('Home')}</button>
          <button onClick={()=>scroll('mission')}>{t('Our mission')}</button><button onClick={()=>scroll('how')}>{t('How it works')}</button>
          <button onClick={()=>scroll('about')}>{t('About')}</button>
        </nav>
        <div className="launch-header-actions"><LanguageSelect/><button type="button" className="launch-theme" onClick={()=>setDark(!dark)} aria-label={dark?t('Switch to light mode'):t('Switch to dark mode')} title={dark?t('Switch to light mode'):t('Switch to dark mode')}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button><span className="launch-header-divider"/><Link to="/login" className="launch-login"><UserRound size={19} fill="currentColor"/>{t('Choose your login')}<ArrowRight size={17}/></Link><button className="launch-menu" onClick={()=>setMenu(!menu)} aria-expanded={menu} aria-label={t(menu?'Close main menu':'Open main menu')}>{menu?<X size={23}/>:<Menu size={23}/>}</button></div>
      </header>
      <div className="launch-copy">
        <div className="launch-kicker"><HeartPulse size={24} fill="currentColor"/><span>{t('Care That Reaches Every Community')}</span><i aria-hidden="true"/></div>
        <h1 aria-label={lang==='te'?'ముందస్తు పరీక్ష. మెరుగైన జీవితం.':'Early detection. Better lives.'}>{lang==='te'?<><span>ముందస్తు పరీక్ష.</span><span><em>మెరుగైన</em> జీవితం.</span></>:<><span>Early Detection.</span><span><em>Better</em> Lives.</span></>}</h1>
        <p className="launch-description">{lang==='te'?'గిరిజన సమాజాల ఆరోగ్యానికి తోడ్పాటు. ముందస్తు స్క్రీనింగ్, సకాలంలో సంరక్షణ.':<>Bringing the power of early screening and<br className="desktop-line"/> connected care to the heart of our tribal communities.</>}</p>
        <div className="launch-actions"><Link to="/screening" className="launch-primary"><Activity size={23}/>{t('Start screening')}<ArrowRight size={18}/></Link><Link to="/dashboard" className="launch-secondary"><span><Play size={13} fill="currentColor"/></span>{t('Explore dashboard')}<ArrowUpRight size={17}/></Link></div>
        <div className="launch-trust"><span className="launch-faces" aria-hidden="true"><span className="face-doctor"/><span className="face-child"/><span><Heart size={13} fill="currentColor"/></span></span><span>{t('Built for Tribal Families')}</span><i/><ShieldCheck size={23} fill="currentColor"/><span>{t('Privacy First')}</span></div>
        <button type="button" className={`launch-sound-toggle${soundState==='playing'?' is-playing':''}`} onClick={toggleSound} aria-pressed={soundState==='playing'} aria-label={t(soundState==='playing'?'Mute heartbeat sound':'Play heartbeat sound')}>{soundState==='playing'?<Volume2 size={15} aria-hidden="true"/>:<VolumeX size={15} aria-hidden="true"/>}<span>{t(soundState==='playing'?'Heartbeat sound on':soundState==='muted'?'Heartbeat sound off':'Tap to enable heartbeat sound')}</span></button>
      </div>
      <div className="launch-features">{features.map(({Icon,title,text,path})=><Link key={path} to={path} className="launch-feature"><span className="launch-feature-icon"><Icon size={43} strokeWidth={1.6}/></span><span className="launch-feature-copy"><strong>{t(title)}</strong><span>{t(text)}</span></span><span className="launch-feature-link"><ArrowRight size={16}/></span></Link>)}</div>
      <div className="launch-care-frame"><div className="launch-care-photo"><img src="/landing/community-care.webp" alt={t('Illustrative care photography')}/></div></div>
      <div className="launch-bottom"><svg className="launch-wave" viewBox="0 0 1512 92" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="launch-wave-fill" x1="0" y1="0" x2="1" y2="0"><stop stopColor="#041426"/><stop offset=".65" stopColor="#0a2446"/><stop offset="1" stopColor="#09213f"/></linearGradient></defs><path d="M0 26C245-27 554 122 824 62S1145 17 1512 17V92H0Z" fill="url(#launch-wave-fill)" stroke="#388fc1" strokeWidth=".7"/></svg><div className="launch-bottom-content"><span className="launch-tagline"><Activity size={42}/>{t('Health for a Stronger Tomorrow')}</span><button onClick={()=>scroll('mission')} className="launch-scroll"><Mouse size={20}/>{t('Scroll to Explore')}</button><span className="launch-location"><MapPin size={18} fill="currentColor"/>{t('Andhra Pradesh')}</span><svg className="launch-tribal-pattern" width="86" height="48" viewBox="0 0 86 48" fill="none" aria-hidden="true"><path d="m0 43 22-22 22 22 22-22 22 22M0 32 22 10l22 22L66 10l22 22M8 43l14-14 14 14m16 0 14-14 14 14M14 9l8-8 8 8m28 0 8-8 8 8" stroke="currentColor" strokeWidth="2"/></svg></div></div>
    </section>
    <main className="reference-details">{children}</main>
    <footer className="reference-footer" id="about"><LandingLogo/><p>{t('Early Screening. Timely Care. Healthier Tribal Communities.')}</p></footer>
  </div>;
}
