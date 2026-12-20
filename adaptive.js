/* PhytoLog — conservative check scheduling from observed wet/dry intervals.
 * No estimated watering need, volume prescription or unvalidated climate coefficient. */
'use strict';
const DAY_MS=86400000;
function adaptiveMedian(xs){const a=[...xs].sort((a,b)=>a-b);return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:null}
function adaptiveStamp(x){const t=Date.parse(x);return Number.isFinite(t)?t:null}
function adaptiveMoist(s){return s==='wet'||s==='moist'}
function adaptiveAnalysis(p,events,asOf=Date.now(),waterClass=null){
 const initial=Number.isFinite(p.checkDays)?Math.max(1,Math.min(90,p.checkDays)):3;
 const phase=adaptiveStamp(p.adaptiveSince)??-Infinity;
 const es=events.map(e=>({e,t:adaptiveStamp(e.time)})).filter(x=>x.t!==null&&x.t<=asOf).sort((a,b)=>a.t-b.t);
 const waters=es.filter(x=>x.e.type==='water'),last=waters.at(-1),latest=es.at(-1);
 const historicalIntervals=waters.slice(1).map((w,i)=>(w.t-waters[i].t)/DAY_MS).filter(x=>x>0);
 const historicalVolumes=waters.map(x=>x.e.ml).filter(x=>Number.isFinite(x)&&x>0);
 const cutoff=Math.max(phase,asOf-120*DAY_MS),cycles=[];
 let cycle=null;
 function close(){if(cycle)cycles.push(cycle);cycle=null}
 for(const {e,t} of es){
  // Soil recorded with an irrigation describes the previous cycle, before adding water.
  if(cycle&&t>cycle.start){
   const d=(t-cycle.start)/DAY_MS;
   if(e.health==='bad')cycle.bad=true;
   if(e.soil==='dry'){if(cycle.upper===null)cycle.upper=d}
   else if(adaptiveMoist(e.soil)){if(cycle.upper===null)cycle.lower=d;else cycle.conflict=true}
  }
  if(e.type==='water'){close();if(t>=cutoff)cycle={start:t,lower:null,upper:null,bad:e.health==='bad',conflict:false}}
 }
 close();
 const recent=cycles.slice(-8),usable=recent.filter(c=>!c.bad&&!c.conflict&&c.upper!==null);
 const tight=usable.filter(c=>c.lower!==null&&c.upper-c.lower<=Math.max(1,c.upper*0.25));
 const excluded=recent.filter(c=>c.bad||c.conflict).length;
 const censored=recent.filter(c=>!c.bad&&!c.conflict&&c.upper===null&&c.lower!==null).length;
 const targets=usable.map(c=>c.lower===null?c.upper*0.65:Math.min(c.upper*0.8,c.lower+(c.upper-c.lower)*0.25));
 let proposed=initial;
 if(targets.length>=3){
  proposed=adaptiveMedian(targets);
  // Only reliable paired controls on a known dry-tolerant profile justify longer checks.
  const canExtend=tight.length>=3&&['dry_thorough','surface_dry','nearly_dry'].includes(waterClass);
  const ceiling=canExtend?Math.max(initial,Math.min(initial+2,initial*1.5,adaptiveMedian(tight.map(c=>c.lower)))):initial;
  proposed=Math.min(ceiling,proposed);
 }else if(targets.length)proposed=Math.min(initial,...targets);
 const base=Math.max(0.5,Math.min(90,Math.floor(proposed*2)/2));
 const recentWater=last&&last.t>=phase?last:null;
 const lastCheck=latest&&latest.e.type==='check'&&latest.t>=phase?latest:null;
 let nextAt=recentWater?recentWater.t+base*DAY_MS:asOf;
 let reason='planned';
 if(!recentWater)reason='baseline';
 if(lastCheck&&adaptiveMoist(lastCheck.e.soil)&&(!recentWater||lastCheck.t>=nextAt-DAY_MS/2)){
  // Do not reset the irrigation clock. Recheck one day after the actual moist observation.
  nextAt=Math.max(nextAt,lastCheck.t+DAY_MS);reason='moist';
 }
 if(latest&&latest.e.health==='bad'&&latest.t>=phase){nextAt=asOf;reason='health'}
 else if(lastCheck&&lastCheck.e.soil==='dry'){nextAt=asOf;reason='dry'}
 return {last:last?.e??null,latest:latest?.e??null,elapsed:last?(asOf-last.t)/DAY_MS:null,
  interval:adaptiveMedian(historicalIntervals),volume:adaptiveMedian(historicalVolumes),
  base,nextAt,due:nextAt<=asOf,remaining:Math.max(0,(nextAt-asOf)/DAY_MS),reason,
  n:usable.length,bracketed:usable.filter(c=>c.lower!==null).length,tight:tight.length,
  censored,excluded,confidence:usable.length>=3?(tight.length>=3?'moderata':'limitata'):'iniziale',
  phaseChanged:phase!==-Infinity};
}
function adaptiveClimateSummary(p,records,asOf=Date.now()){
 const xs=records.filter(c=>{const t=adaptiveStamp(c.time);return t!==null&&t<=asOf&&t>=asOf-7*DAY_MS&&(c.source==='melcloud'?c.room===(p.climateZone||p.room):c.room===p.room)&&Number.isFinite(c.temp)});
 return {count:xs.length,days:new Set(xs.map(c=>new Date(c.time).toISOString().slice(0,10))).size,paired:xs.filter(c=>Number.isFinite(c.humidity)).length};
}
function adaptiveConditionsChanged(old,p){
 const norm=(x,k)=>k==='pot'?(x??null):String(x??'').trim().toLowerCase();
 return ['pot','substrate','room','climateZone','light','drain','air','species','catalogId','soilMethod'].some(k=>{
  const a=norm(old[k],k),b=norm(p[k],k);
  return a!==b&&!(['light','drain','air'].includes(k)&&[a,b].every(v=>v===''||v==='unknown'));
 });
}
