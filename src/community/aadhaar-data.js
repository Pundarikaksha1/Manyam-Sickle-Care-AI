// Extraction only. No UIDAI authentication or signature verification is performed.
// Aadhaar numbers, QR payloads and document photographs never enter saved records.
const clean=value=>String(value||'').replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g,'').replace(/[<>\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,250);
export function safeClinicalNotes(notes={}){return Object.fromEntries(['Previous screening history','Family medical history','Existing health conditions','Previous laboratory results','Current symptoms'].filter(key=>notes[key]).map(key=>[key,String(notes[key]).replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g,'[ID number removed]').slice(0,500)]))}
export function birthDetails(value,now=new Date()) {
  const text=String(value||'').trim();let year,month,day;
  if(/^\d{4}$/.test(text))year=Number(text);
  else {const m=text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);const iso=text.match(/^(\d{4})-(\d{2})-(\d{2})$/);if(m)[day,month,year]=m.slice(1).map(Number);else if(iso)[year,month,day]=iso.slice(1).map(Number);else return {}}
  if(year<now.getFullYear()-120||year>now.getFullYear())return {};
  if(!month)return {birthYear:year,age:now.getFullYear()-year,ageEstimated:true};
  const date=new Date(year,month-1,day);if(date.getFullYear()!==year||date.getMonth()!==month-1||date.getDate()!==day||date>now)return {};
  const age=now.getFullYear()-year-((now.getMonth()+1<month||now.getMonth()+1===month&&now.getDate()<day)?1:0);
  return {dob:`${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`,birthYear:year,age,ageEstimated:false};
}
export function safeProfile(profile) {
  const fields=['name','dob','gender','address','village','mandal','district','state','pincode','identitySource'];
  const result=Object.fromEntries(fields.map(k=>[k,clean(profile[k])]));
  result.name=result.name.slice(0,80);
  const birth=birthDetails(result.dob||profile.birthYear);Object.assign(result,birth);
  if(result.identitySource==='manual-entry'){
    if(!result.dob&&!profile.birthYear&&Number.isInteger(profile.age)&&profile.age>=0&&profile.age<=120){result.age=profile.age;result.ageEstimated=true}
    if(/^[6-9]\d{9}$/.test(profile.phone||''))result.phone=profile.phone;
  }
  result.gender=['Female','Male','Other'].includes(result.gender)?result.gender:'';
  result.pincode=/^\d{6}$/.test(result.pincode)?result.pincode:'';
  result.identityVerification='unverified';
  return result;
}
export function parseAadhaarQR(payload) {
  const text=String(payload||'').trim();if(text.length>20000)throw Error('Unsupported Aadhaar QR format. Upload the full card front for text scanning.');
  if(/^\d{100,}$/.test(text))throw Error('Secure Aadhaar QR needs a UIDAI reader. Upload the full card front for text scanning.');
  if(!text.startsWith('<')||/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('This QR is not a supported Aadhaar demographic QR.');
  const doc=new DOMParser().parseFromString(text,'text/xml');const node=doc.documentElement;
  if(doc.querySelector('parsererror')||node.tagName!=='PrintLetterBarcodeData')throw Error('This QR is not a supported Aadhaar demographic QR.');
  const get=k=>node.getAttribute(k)||'';const gender={F:'Female',M:'Male',T:'Other',O:'Other'}[get('gender').toUpperCase()]||'';
  return safeProfile({name:get('name'),...birthDetails(get('dob')||get('yob')),gender,village:get('vtc'),mandal:get('subdist'),district:get('dist'),state:get('state'),pincode:get('pc'),address:['house','street','lm','loc','vtc','po','subdist','dist','state','pc'].map(get).filter(Boolean).join(', '),identitySource:'aadhaar-legacy-qr'});
}
export function parseAadhaarText(raw) {
  if(!/aadha+a?r|government\s+of\s+india|unique\s+identification/i.test(raw))throw Error('No Aadhaar card text found. Upload a clear card front with English name and birth details.');
  const lines=String(raw).replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g,'').split(/[\r\n]+/).map(l=>l.trim()).filter(Boolean);
  const text=lines.join('\n');const birthMatch=text.match(/(?:date\s*of\s*birth|d[o0]b|year\s*of\s*birth|y[o0]b)\s*[:.-]?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{4}-\d{2}-\d{2}|\d{4})/i);
  const labelled=text.match(/(?:^|\n)\s*(?:name|full\s*name)\s*[:.-]\s*([A-Za-z][A-Za-z .'-]{2,79})/i);
  const birthIndex=lines.findIndex(l=>/(?:birth|d[o0]b|y[o0]b)/i.test(l));
  const excluded=/government|india|authority|identification|aadhaar|document|sample.*card|not a|female|male|address|enrol|issue|download|unique|scan|year|birth|name|help|www|resident|VID/i;
  const candidates=(birthIndex>=0?lines.slice(Math.max(0,birthIndex-4),birthIndex).reverse():[]).filter(l=>/^[A-Za-z][A-Za-z .'-]{2,79}$/.test(l)&&!excluded.test(l));
  const name=labelled?.[1]?.trim()||candidates[0]||'';
  const gender=/\bfemale\b/i.test(text)?'Female':/\bmale\b/i.test(text)?'Male':/\b(?:transgender|other)\b/i.test(text)?'Other':'';
  const addressIndex=lines.findIndex(l=>/\baddress\s*[:.-]?/i.test(l));
  const addressLines=addressIndex<0?[]:lines.slice(addressIndex,addressIndex+7).map((l,i)=>i===0?l.replace(/^.*?address\s*[:.-]?\s*/i,''):l).filter(l=>l&&!/uidai|help|www\.|1947|not a government|aadhaar|VID/i.test(l));
  const address=addressLines.join(', ');const pincode=address.match(/\b\d{6}\b/)?.[0]||'';
  const village=['Araku','Paderu','Dumbriguda','Hukumpeta','Chintapalli'].find(v=>new RegExp(v,'i').test(address))||'';
  return safeProfile({name,...birthDetails(birthMatch?.[1]),gender,address,village,pincode,identitySource:'aadhaar-ocr'});
}
export const profileReady=p=>Boolean(p?.name&&Number.isInteger(p?.age)&&p.age>=0&&p.age<=120&&p.gender);
export function combineScans(previous,next) {
  if(!previous)return next;
  if(previous.name&&next.name&&previous.name.toLowerCase()!==next.name.toLowerCase())throw Error('This scan has a different name. Start a new registration to scan another person.');
  if(previous.dob&&next.dob&&previous.dob!==next.dob)throw Error('Birth details do not match. Rescan the same card.');
  return safeProfile({...previous,...Object.fromEntries(Object.entries(next).filter(([,v])=>v!==''&&v!==undefined)),identitySource:previous.identitySource});
}
