export const patients = [
 {id:'MS-2041',name:'Anitha K.',age:24,gender:'Female',village:'Araku',status:'Follow-up due',date:'2026-12-02'},
 {id:'MS-2042',name:'Ravi M.',age:32,gender:'Male',village:'Paderu',status:'Screening complete',date:'2026-12-04'},
 {id:'MS-2043',name:'Lakshmi S.',age:18,gender:'Female',village:'Dumbriguda',status:'Lab confirmation',date:'2026-12-05'},
 {id:'MS-2044',name:'Suresh B.',age:41,gender:'Male',village:'Hukumpeta',status:'Screening complete',date:'2026-12-06'},
 {id:'MS-2045',name:'Padma R.',age:27,gender:'Female',village:'Araku',status:'Follow-up due',date:'2026-12-07'}
];
export const villages = [{name:'Araku',coverage:82,total:1240,x:42,y:32},{name:'Paderu',coverage:68,total:980,x:57,y:61},{name:'Dumbriguda',coverage:54,total:720,x:29,y:53},{name:'Hukumpeta',coverage:76,total:860,x:68,y:34}];
export const trend = ['Jun','Jul','Aug','Sep','Oct','Nov'].map((month,i)=>({month,screenings:[210,340,300,510,480,680][i],referrals:[50,75,65,95,82,110][i]}));
export const sampleCamps = [
 {village:'Araku',date:'2026-12-02',team:'Community team A',count:24},
 {village:'Paderu',date:'2026-12-08',team:'Community team B',count:18},
];
export const symptoms = ['Fatigue','Joint pain','Recurrent pain episodes','Breathlessness','Frequent infections','Swelling of hands or feet','Previous anaemia diagnosis','Family history of sickle cell disease'];
export function download(name,body,type='text/plain'){const url=URL.createObjectURL(new Blob([body],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
export const demoService={async save(record){await new Promise(r=>setTimeout(r,350));return {...record,id:record.id||'MS-'+Math.floor(3000+Math.random()*6000)}}};
