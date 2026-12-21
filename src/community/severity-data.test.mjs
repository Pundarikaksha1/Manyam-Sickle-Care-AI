// Run with: node --test src/community/severity-data.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {assessSeverity,validateHistory} from './severity-data.js';

const woman={age:24,gender:'Female'},man={age:32,gender:'Male'};
const row=(key,value,unit,low='',high='')=>({key,value:String(value),unit,low,high});
const run=(rows,{patient=woman,history}={})=>assessSeverity({rows,patient,history});
const level=(key,rows,options)=>run(rows,options).parameters.find(item=>item.key===key).level;
const each=(cases,fn)=>cases.forEach(([input,expected])=>assert.equal(fn(input),expected,`input ${input}`));

test('haemoglobin follows the WHO bands for women, men and children',()=>{
  each([[12,0],[11.9,1],[11,1],[10.9,2],[8,2],[7.9,3]],v=>level('hb',[row('hb',v,'g/dL')]));
  each([[13,0],[12.9,1],[10.9,2],[7.9,3]],v=>level('hb',[row('hb',v,'g/dL')],{patient:man}));
  each([[11,0],[10,1],[9.9,2],[7,2],[6.9,3]],v=>level('hb',[row('hb',v,'g/dL')],{patient:{age:3,gender:'Male'}}));
  assert.equal(level('hb',[row('hb',94,'g/L')]),2);
});
test('haemoglobin is not guessed without age, sex or a known unit',()=>{
  for(const patient of [{},{age:'',gender:'Female'},{age:30,gender:'Other'},{age:0,gender:'Male'}])assert.equal(level('hb',[row('hb',9,'g/dL')],{patient}),null);
  assert.equal(level('hb',[row('hb',9,'mmol/L')]),null);
});
test('HbS uses the fraction and its relation to HbA',()=>{
  const hbs=(s,a)=>level('hbs',[row('hbs',s,'%'),...(a===undefined?[]:[row('hba',a,'%')])]);
  assert.equal(hbs(0),0);assert.equal(hbs(38,58),1);assert.equal(hbs(45,40),2);assert.equal(hbs(38),null);assert.equal(hbs(60),2);assert.equal(hbs(80),3);
});
test('reticulocytes flag high counts and a low count with severe anaemia',()=>{
  each([[1.5,0],[2.5,0],[4,1],[5,1],[8,2],[15,2],[16,3],[0.3,1]],v=>level('retic',[row('retic',v,'%')]));
  assert.equal(level('retic',[row('hb',6,'g/dL'),row('retic',0.8,'%')]),3);
  assert.equal(level('retic',[row('retic',90,'10^9/L')]),null);
});
test('bilirubin uses multiples of the supplied or default upper limit',()=>{
  each([[1.2,0],[1.8,1],[3.6,2],[3.7,3]],v=>level('bilirubin',[row('bilirubin',v,'mg/dL')]));
  assert.equal(level('bilirubin',[row('bilirubin',1.5,'mg/dL','0.2','1.0')]),1);
  assert.equal(level('bilirubin',[row('bilirubin',50,'µmol/L')]),2);
  assert.equal(level('bilirubin',[row('bilirubin',2,'g/dL')]),null);
});
test('history distinguishes zero crises from no history',()=>{
  const history=(crises,...complications)=>level('history',[],{history:{crises,complications}});
  assert.equal(history(''),null);assert.equal(history('0'),0);assert.equal(history('1'),1);assert.equal(history('2'),2);assert.equal(history('3'),3);assert.equal(history('9'),3);
  assert.equal(history('0','ulcer'),2);assert.equal(history('','stroke'),3);
  assert.equal(validateHistory({crises:''}),'');assert.equal(validateHistory({crises:'12'}),'');
  for(const crises of ['-1','1.5','400','x'])assert.notEqual(validateHistory({crises}),'');
});
test('overall level is the highest one and is never normal while results are missing',()=>{
  const partial=run([row('hb',13,'g/dL')]);assert.equal(partial.level,null);assert.equal(partial.assessed,1);
  const complete=run([row('hb',13,'g/dL'),row('hbs',0,'%'),row('retic',1,'%'),row('bilirubin',0.8,'mg/dL')],{history:{crises:'0',complications:[]}});
  assert.equal(complete.level,0);assert.deepEqual(complete.drivers,[]);
  const mixed=run([row('hb',9.4,'g/dL'),row('hbs',38,'%'),row('hba',58,'%')]);
  assert.equal(mixed.level,2);assert.deepEqual(mixed.drivers,['Haemoglobin level (CBC)']);
  assert.equal(run([]).level,null);
});
