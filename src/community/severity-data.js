// Severity and stage for the five reviewed parameters. Sickle cell disease has no
// universal numbered staging system: stages 0-3 are defined by this app and mirror
// the severity level. Cut-off sources:
//   Haemoglobin - WHO 2024 anaemia severity bands (age and sex, not pregnant).
//   Bilirubin   - CTCAE v5 multiples of the upper limit of normal.
//   History     - three or more crises in 12 months is the NHLBI 2014 criterion.
//   HbS and reticulocyte bands are app-defined and need clinician confirmation.
export const severityLevels=['Normal','Mild','Moderate','Severe'];
export const severityTone=level=>level===null?'unknown':['normal','mild','moderate','severe'][level];
export const severityLabel=level=>level===null?'Not assessed':severityLevels[level];
export const complicationOptions=[
  {key:'stroke',label:'Stroke',major:true},
  {key:'acs',label:'Acute chest syndrome',major:true},
  {key:'spleen',label:'Splenic sequestration',major:true},
  {key:'pulmonary',label:'Pulmonary hypertension',major:true},
  {key:'kidney',label:'Kidney disease',major:true},
  {key:'bone',label:'Avascular necrosis of bone',major:false},
  {key:'ulcer',label:'Leg ulcers',major:false},
  {key:'priapism',label:'Priapism',major:false},
  {key:'eye',label:'Sickle retinopathy',major:false}
];
export const emptyHistory=()=>({crises:'',complications:[]});
export function validateHistory(history){
  return history.crises===''||(/^\d+$/.test(String(history.crises))&&Number(history.crises)<=365)?'':'Enter pain crises as a whole number from 0 to 365.';
}

const unitOf=row=>row.unit.replace(/[µμ]/g,'u').replace(/\s/g,'').toLowerCase();
const positive=value=>value!==''&&Number(value)>0?Number(value):null;
const unassessed=stage=>({level:null,stage});

// Lower limits in g/L for [no anaemia, mild, moderate]; anything lower is severe.
function anaemiaBands(patient){
  const age=patient?.age===''||patient?.age==null?NaN:Number(patient.age);
  if(!Number.isFinite(age)||age<1)return null;
  if(age<2)return [105,95,70];
  if(age<5)return [110,100,70];
  if(age<12)return [115,110,80];
  if(age<15)return [120,110,80];
  return {female:[120,110,80],male:[130,110,80]}[String(patient.gender||'').toLowerCase()]||null;
}
function assessHb(row,patient){
  if(!row)return unassessed('Add the haemoglobin result');
  const factor={'g/dl':10,'g/l':1}[unitOf(row)];if(!factor)return unassessed('Use g/dL or g/L');
  const bands=anaemiaBands(patient);if(!bands)return unassessed('Patient age and sex are needed');
  const value=Math.round(Number(row.value)*factor*100)/100;
  const level=value>=bands[0]?0:value>=bands[1]?1:value>=bands[2]?2:3;
  return {level,stage:['No anaemia','Mild anaemia range','Moderate anaemia range','Severe anaemia range'][level]};
}
function assessHbS(hbs,hba){
  if(!hbs)return unassessed('Add the HbS result');
  if(unitOf(hbs)!=='%'||(hba&&unitOf(hba)!=='%'))return unassessed('Use % for haemoglobin fractions');
  const s=Number(hbs.value);
  if(s===0)return {level:0,stage:'No HbS reported'};
  if(s>=80)return {level:3,stage:'Very high HbS fraction'};
  if(s>=50||(hba&&s>=Number(hba.value)))return {level:2,stage:'HbS is the main fraction'};
  return hba?{level:1,stage:'HbS present, below HbA'}:unassessed('Add the HbA result');
}
function assessRetic(row,hbLevel){
  if(!row)return unassessed('Add the reticulocyte result');
  if(unitOf(row)!=='%')return unassessed('Use % for reticulocytes');
  const value=Number(row.value),low=row.low===''?0.5:Number(row.low),high=positive(row.high)??2.5;
  // A falling reticulocyte count with severe anaemia can mean the marrow has stopped responding.
  if(hbLevel===3&&value<Math.max(low,1))return {level:3,stage:'Low count with severe anaemia — urgent review'};
  if(value<low)return {level:hbLevel===2?2:1,stage:'Low reticulocyte count'};
  if(value<=high)return {level:0,stage:'Within range'};
  const level=value<=5?1:value<=15?2:3;
  return {level,stage:['','Slightly raised red-cell turnover','Raised red-cell turnover','Very high red-cell turnover'][level]};
}
function assessBilirubin(row){
  if(!row)return unassessed('Add the total bilirubin result');
  const fallback={'mg/dl':1.2,'umol/l':20.5}[unitOf(row)];if(!fallback)return unassessed('Use mg/dL or µmol/L');
  const ratio=Math.round(Number(row.value)/(positive(row.high)??fallback)*1000)/1000;
  const level=ratio<=1?0:ratio<=1.5?1:ratio<=3?2:3;
  return {level,stage:['Within upper limit','Up to 1.5× upper limit','1.5–3× upper limit','More than 3× upper limit'][level]};
}
function assessHistory({crises,complications}){
  if(crises===''&&!complications.length)return unassessed('Add the clinical history');
  const count=Number(crises||0),major=complicationOptions.some(item=>item.major&&complications.includes(item.key));
  const level=Math.max(Math.min(count,3),major?3:complications.length?2:0);
  return {level,stage:major?'Major complication reported':count>=3?'Frequent pain crises':complications.length?'Complication reported':['No crises or complications reported','Occasional pain crisis','Repeated pain crises'][count]};
}

export function assessSeverity({rows,patient,history=emptyHistory()}){
  const row=key=>rows.find(item=>item.key===key);
  const shown=item=>item?`${item.value} ${item.unit}`:'';
  const hb=assessHb(row('hb'),patient);
  const parameters=[
    {key:'hb',label:'Haemoglobin level (CBC)',result:shown(row('hb')),...hb},
    {key:'hbs',label:'Hb electrophoresis / HPLC',result:[row('hbs')&&'HbS '+shown(row('hbs')),row('hba')&&'HbA '+shown(row('hba')),row('hbf')&&'HbF '+shown(row('hbf'))].filter(Boolean).join(' · '),...assessHbS(row('hbs'),row('hba'))},
    {key:'retic',label:'Reticulocyte count',result:shown(row('retic')),...assessRetic(row('retic'),hb.level)},
    {key:'bilirubin',label:'Total bilirubin',result:shown(row('bilirubin')),...assessBilirubin(row('bilirubin'))},
    {key:'history',label:'Pain crises and complications',result:'',history:{crises:history.crises,complications:complicationOptions.filter(item=>history.complications.includes(item.key)).map(item=>item.label)},...assessHistory(history)}
  ];
  const known=parameters.filter(item=>item.level!==null),highest=known.length?Math.max(...known.map(item=>item.level)):null;
  // "Normal" overall is only claimed when nothing is missing.
  const level=highest===0&&known.length<parameters.length?null:highest;
  return {parameters,level,assessed:known.length,total:parameters.length,drivers:level?known.filter(item=>item.level===level).map(item=>item.label):[]};
}
export function parameterResult(parameter,tr){
  if(!parameter.history)return parameter.result||tr('Not supplied');
  const {crises,complications}=parameter.history;
  return [crises!==''&&`${tr('Pain crises in the last 12 months')}: ${crises}`,complications.map(tr).join(', ')].filter(Boolean).join(' · ')||tr('Not supplied');
}
export const stageText=(level,tr)=>level===null?tr('Not determined'):`${tr('Stage')} ${level}`;
