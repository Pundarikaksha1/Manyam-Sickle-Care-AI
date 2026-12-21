// Comparisons here use only the range supplied by the laboratory. Fixed severity
// cut-offs live in severity-data.js. No genotype classification, treatment or
// confirmed diagnosis is generated.
export const bloodTests=[
  {key:'hba2',label:'HbA2',match:/^(?:hb\s*a\s*2|ha?emoglobin\s*a\s*2)\b/i},
  {key:'hbs',label:'HbS',match:/^(?:hb\s*s|ha?emoglobin\s*s)\b/i},
  {key:'hbf',label:'HbF',match:/^(?:hb\s*f|ha?emoglobin\s*f)\b/i},
  {key:'hba',label:'HbA',match:/^(?:hb\s*a|ha?emoglobin\s*a)\b/i},
  {key:'hb',label:'Hemoglobin',match:/^(?:(?:total\s+)?ha?emoglobin(?!\s+(?:[asf]|a\d)\b)|hgb|hb(?!\s*[a-z\d]))\b/i},
  {key:'wbc',label:'White blood cells',match:/^(?:total\s+(?:leucocyte|leukocyte|wbc)(?:\s+count)?|(?:white\s+blood\s+cells?|wbc|tlc)(?:\s+count)?)\b/i},
  {key:'rbc',label:'Red blood cells',match:/^(?:(?:red\s+blood\s+cells?|rbc)(?:\s+count)?)\b/i},
  {key:'platelets',label:'Platelets',match:/^(?:platelets?(?:\s+count)?|plt)\b/i},
  {key:'hct',label:'Hematocrit',match:/^(?:ha?ematocrit|hct|pcv|packed\s+cell\s+volume)\b/i},
  {key:'mcv',label:'MCV',match:/^(?:mcv|mean\s+(?:cell|corpuscular)\s+volume)\b/i},
  {key:'mch',label:'MCH',match:/^(?:mch|mean\s+corpuscular\s+ha?emoglobin)\b(?!\s+concentration)/i},
  {key:'mchc',label:'MCHC',match:/^(?:mchc|mean\s+corpuscular\s+ha?emoglobin\s+concentration)\b/i},
  {key:'rdw',label:'RDW',match:/^(?:rdw(?:-cv)?|red\s+cell\s+distribution\s+width)\b/i},
  {key:'retic',label:'Reticulocytes',match:/^(?:reticulocytes?(?:\s+count)?|retic(?:ulocyte)?\s*%)\b/i},
  {key:'bilirubin',label:'Total bilirubin',match:/^(?:(?:serum|s\.?)\s+)?(?:total\s+)?bilirubin\b(?![\s,:(-]*(?:direct|indirect|conjugated|unconjugated)\b)(?:[\s,(-]*total\b\)?)?/i}
];
export const redactIDs=text=>String(text||'').replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g,'[ID removed]');
export function parseBloodText(text){
  const rows=[];const seen=new Set();
  for(const [index,original] of String(text).split(/[\r\n]+/).entries()){
    const line=original.replace(/[–—−]/g,'-').replace(/[µμ]/g,'u').replace(/\s+/g,' ').trim().replace(/^\d{1,2}[.)]\s*/,'');
    const test=bloodTests.find(t=>t.match.test(line));if(!test)continue;const alias=line.match(test.match)[0];
    const tail=line.slice(alias.length).replace(/^\s*[:=]\s*/,'').replace(/^\s*\([^)]*\)\s*/,'');
    const result=tail.match(/^\s*(-?\d+(?:\.\d+)?)(?![\d.,])/);if(!result)continue;
    const after=tail.slice(result[0].length);const range=after.match(/(-?\d+(?:\.\d+)?)\s*(?:-|\bto\b)\s*(-?\d+(?:\.\d+)?)/i);
    const unit=after.match(/(?:x\s*)?10\s*\^?\s*[369]\s*\/?\s*u?l\b|(?:million|lakh|lakhs|thousand|cells|k)\s*\/\s*(?:ul|cumm|mm3)|mg\s*\/\s*dl|umol\s*\/\s*l|g\s*\/\s*(?:dl|l)|\bfl\b|\bpg\b|%|\/\s*(?:cumm|mm3|ul)/i)?.[0]?.replace(/\s+/g,'')||'';
    const row={id:'blood-'+index,key:test.key,value:result[1],unit,low:range?.[1]||'',high:range?.[2]||'',source:redactIDs(original).slice(0,200)};
    const signature=[row.key,row.value,row.unit,row.low,row.high].join('|');if(!seen.has(signature)){rows.push(row);seen.add(signature)}
  }
  return rows.slice(0,40);
}
export function validateBloodRows(rows){
  if(!rows.length)return 'No supported blood-test values were found. Upload a clearer CBC or haemoglobin report.';
  const keys=new Set();
  for(const row of rows){
    if(keys.has(row.key))return 'Duplicate test names found. Keep one result per test before generating.';keys.add(row.key);
    if(!bloodTests.some(t=>t.key===row.key)||row.value===''||!Number.isFinite(Number(row.value))||Number(row.value)<0||!row.unit.trim())return 'Check every result and unit before generating.';
    if(['hba','hbs','hbf','hba2','hct','rdw','retic'].includes(row.key)&&row.unit.trim()==='%'&&Number(row.value)>100)return 'Percentage values must be between 0 and 100.';
    if((row.low===''&&row.high!=='')||(row.high===''&&row.low!==''))return 'Supply both range limits or leave both empty.';
    if(row.low!==''&&(!Number.isFinite(Number(row.low))||!Number.isFinite(Number(row.high))||Number(row.low)<0||Number(row.low)>Number(row.high)))return 'Check the laboratory reference range limits.';
  }
  return '';
}
export function classifyBloodRow(row){
  if(row.low===''||row.high==='')return 'Range unavailable';
  return Number(row.value)<Number(row.low)?'Below supplied lab range':Number(row.value)>Number(row.high)?'Above supplied lab range':'Within supplied lab range';
}
export function summarizeBloodRows(rows){
  const findings=rows.map(row=>({key:row.key,label:bloodTests.find(t=>t.key===row.key)?.label||row.key,status:classifyBloodRow(row)}));
  const notes=[];
  const hb=rows.find(r=>r.key==='hb');if(hb&&classifyBloodRow(hb)==='Below supplied lab range'&&/^g\/(?:dl|l)$/i.test(hb.unit.replace(/\s/g,'')))notes.push('Hemoglobin is below the supplied laboratory range. This may be consistent with anemia; a clinician must assess the cause.');
  const hbs=rows.find(r=>r.key==='hbs');if(hbs&&hbs.unit.trim()==='%'&&Number(hbs.value)>0)notes.push('The reviewed report includes a non-zero HbS fraction. A clinician must interpret the haemoglobin assay and any need for confirmatory testing.');
  if(!notes.length)notes.push('No disease diagnosis is generated from these values. Review the full report, symptoms and clinical history with a clinician.');
  notes.push('A CBC alone cannot determine sickle cell disease or carrier status. Appropriate haemoglobin testing and clinical review are needed.');
  notes.push('Reference intervals are taken from the supplied report. A result inside an interval does not rule out illness.');
  notes.push('Only supported extracted tests are included. Check the original report for any omitted results.');
  return {findings,notes};
}
