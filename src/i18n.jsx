import React,{createContext,useContext,useEffect,useMemo,useState} from 'react';
import {Globe} from 'lucide-react';
import {te} from './locales/te';
const LocaleContext=createContext(null);
export const LANGUAGE_KEY='manyam-language';
const normalized=new Map(Object.entries(te).map(([key,value])=>[key.toLowerCase(),value]));
export function translate(value,language){
  if(language!=='te'||typeof value!=='string')return value;
  const text=value.trim();
  let translated=te[text]||normalized.get(text.toLowerCase());
  if(!translated){
    const welcome=text.match(/^Welcome to your (.+) workspace\.$/i);
    const view=text.match(/^View (.+)$/);
    const patient=text.match(/^Your patient ID is (MS-\d+)\. Only your own synthetic report is shown in this workspace\.$/);
    const count=text.match(/^(\d+) (selected|registrations|years|yrs)$/);
    const roleName=te[welcome?.[1]]||normalized.get(welcome?.[1]?.toLowerCase());
    if(welcome&&roleName)translated=`మీ ${roleName} కార్యస్థలానికి స్వాగతం.`;
    else if(patient)translated=`మీ నమూనా రోగి గుర్తింపు ${patient[1]}. ఇక్కడ మీ నమూనా నివేదిక మాత్రమే కనిపిస్తుంది.`;
    else if(count)translated=`${count[1]} ${te[count[2]]||count[2]}`;
    else if(view)translated=`${view[1]} వివరాలు చూడండి`;
    else if(text.includes(' · '))translated=text.split(' · ').map(part=>translate(part,language)).join(' · ');
    else if(text.startsWith('Sample SAMPLE-'))translated=text.replace('Sample ','నమూనా ');
    else if(text.startsWith('Care plan updated for '))translated=text.replace('Care plan updated for ','నమూనా సంరక్షణ ప్రణాళిక నవీకరించబడింది: ');
  }
  return translated?value.replace(text,translated):value;
}
function savedLanguage(){try{return localStorage.getItem(LANGUAGE_KEY)==='te'?'te':'en'}catch{return'en'}}
export function LocaleProvider({children}){const[lang,setLang]=useState(savedLanguage);useEffect(()=>{document.documentElement.lang=lang;document.title=lang==='te'?'మన్యం సికిల్‌కేర్ AI':'Manyam SickleCare AI';try{localStorage.setItem(LANGUAGE_KEY,lang)}catch{}if('speechSynthesis'in window)window.speechSynthesis.cancel()},[lang]);const value=useMemo(()=>({lang,setLang,locale:lang==='te'?'te-IN':'en-IN',tr:value=>translate(value,lang)}),[lang]);return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>}
export function useI18n(){return useContext(LocaleContext)}
export function LanguageSelect(){const{lang,setLang}=useI18n();return <label className="language"><Globe size={16}/><select aria-label={lang==='te'?'భాష':'Language'} value={lang} onChange={e=>setLang(e.target.value)}><option value="en">English</option><option value="te">తెలుగు</option></select></label>}
