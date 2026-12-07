import React from 'react';
import {ClipboardList} from 'lucide-react';
import {useI18n} from '../i18n';
import {birthDetails,safeProfile} from './aadhaar-data';

export const emptyManualPatient=()=>({name:'',birthMode:'dob',dob:'',age:'',gender:'',phone:'',village:'',mandal:'',district:'',state:'Andhra Pradesh',pincode:'',address:''});
export function manualPatientProfile(values){return safeProfile({...values,dob:values.birthMode==='dob'?values.dob:'',age:values.birthMode==='age'&&values.age!==''?Number(values.age):undefined,identitySource:'manual-entry'})}
export function validateManualPatient(values){
  const profile=manualPatientProfile(values);
  if(profile.name.length<2||!/[\p{L}]/u.test(profile.name))return 'Enter the patient name.';
  if(values.birthMode==='dob'&&!birthDetails(values.dob).dob)return 'Enter a valid date of birth that is not in the future.';
  if(values.birthMode==='age'&&(!/^\d{1,3}$/.test(values.age)||Number(values.age)>120))return 'Enter a whole-number age between 0 and 120.';
  if(!['dob','age'].includes(values.birthMode))return 'Choose date of birth or age.';
  if(!profile.gender)return 'Choose the patient gender.';
  if(!profile.village.trim())return 'Enter the patient village.';
  if(values.phone&&!/^[6-9]\d{9}$/.test(values.phone))return 'Enter a valid 10-digit mobile number or leave it empty.';
  if(values.pincode&&!/^[1-9]\d{5}$/.test(values.pincode))return 'Enter a valid 6-digit PIN code or leave it empty.';
  return '';
}
export function manualValuesFromProfile(profile){return{...emptyManualPatient(),...Object.fromEntries(['name','dob','gender','phone','village','mandal','district','state','pincode','address'].map(key=>[key,profile[key]||''])),birthMode:profile.dob?'dob':'age',age:profile.age===undefined?'':String(profile.age)}}

export default function ManualPatientDetails({values,onChange}){
  const{tr}=useI18n();const change=(key,value)=>onChange({...values,[key]:value});
  const date=new Date(),today=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  const field=(key,label,{required=false,...props}={})=><label className="field" key={key}><span>{tr(label)}{required&&<span className="manual-required" aria-hidden="true"> *</span>}</span><input name={key} aria-label={tr(label)} value={values[key]} required={required} onChange={event=>change(key,event.target.value)} {...props}/></label>;
  const error=validateManualPatient(values),started=Boolean(values.name||values.age||values.dob||values.gender||values.village);
  return <div className="manual-patient-details">
    <div className="manual-entry-intro"><ClipboardList size={24}/><div><h3>{tr('Enter patient details')}</h3><p>{tr('No Aadhaar scan is required. Fields marked with * are required.')}</p></div></div>
    <div className="manual-patient-grid">
      {field('name','Patient name',{required:true,autoComplete:'name',maxLength:80})}
      <label className="field"><span>{tr('Birth details')}<span className="manual-required" aria-hidden="true"> *</span></span><select aria-label={tr('Birth details')} value={values.birthMode} onChange={event=>change('birthMode',event.target.value)}><option value="dob">{tr('Date of birth')}</option><option value="age">{tr('Age in years')}</option></select></label>
      {values.birthMode==='dob'?field('dob','Date of birth',{required:true,type:'date',max:today}):field('age','Age in years',{required:true,type:'number',inputMode:'numeric',min:0,max:120,step:1})}
      <label className="field"><span>{tr('Gender')}<span className="manual-required" aria-hidden="true"> *</span></span><select aria-label={tr('Gender')} required value={values.gender} onChange={event=>change('gender',event.target.value)}><option value="">{tr('Choose gender')}</option>{['Female','Male','Other'].map(gender=><option key={gender} value={gender}>{tr(gender)}</option>)}</select></label>
      {field('phone','Mobile number (optional)',{type:'tel',inputMode:'numeric',autoComplete:'tel-national',maxLength:10,pattern:'[6-9][0-9]{9}'})}
      {field('village','Village',{required:true,maxLength:80})}
      {field('mandal','Mandal',{maxLength:80})}{field('district','District',{maxLength:80})}
      {field('state','State',{maxLength:80})}{field('pincode','PIN code',{inputMode:'numeric',maxLength:6,pattern:'[1-9][0-9]{5}',autoComplete:'postal-code'})}
      <label className="field manual-address"><span>{tr('Address')}</span><textarea aria-label={tr('Address')} value={values.address} maxLength={250} autoComplete="street-address" onChange={event=>change('address',event.target.value)}/></label>
    </div>
    {values.birthMode==='age'&&<p className="muted">{tr('Age is patient-reported. No date of birth is inferred.')}</p>}
    {started&&error&&<p className="manual-validation" role="status">{tr(error)}</p>}
    <p className="manual-identity-note">{tr('Manually entered details are not identity verification. Review them with the patient before saving.')}</p>
  </div>;
}
