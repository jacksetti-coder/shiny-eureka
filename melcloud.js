/* MELCloud Classic: manual, read-only acquisition and optional climate-zone mapping. */
'use strict';
let melBusy=false, melLastAttempt=0;
function plantClimate(p, before=null) {
  return db.climate.filter(c=>{
    if(before&&Date.parse(c.time)>Date.parse(before))return false;
    if(c.source==='melcloud'){
      if(c.room!==(p.climateZone||p.room)) return false;
      if(before&&Date.parse(before)-Date.parse(c.time)>90*60000)return false;
      return true;
    }
    return c.room===p.room;
  }).sort((a,b)=>Date.parse(b.time)-Date.parse(a.time))[0]||null;
}
function melPanel(){
  return '<section><h2>MELCloud · lettura sperimentale</h2><p class="muted">Acquisisce temperatura e modalità degli split senza modificarli. Le letture valide vengono salvate con il nome del dispositivo come zona climatica. Nessun aggiornamento automatico.</p><button id="melRead" class="alt">Leggi e salva MELCloud</button><div id="melResult" aria-live="polite"></div></section>';
}
function melEligible(r){
  const age=Date.now()-Date.parse(r?.lastCommunication);
  return typeof r?.deviceId==='string' && /^\d{1,20}$/.test(r.deviceId) && typeof r.name==='string' && r.name.trim() &&
    r.fresh===true && Number.isFinite(r.temp) && r.temp>=-10 && r.temp<=60 && r.offline===false &&
    Number.isFinite(age) && age>=-120000 && age<=1800000 && modes.some(m=>m[0]===r.mode);
}
function melSnapshot(r){
  return {id:'melcloud:'+r.deviceId+':'+r.lastCommunication,room:r.name.trim().slice(0,120),time:r.lastCommunication,author:'MELCloud',source:'melcloud',deviceId:r.deviceId,receivedAt:r.receivedAt,temp:r.temp,humidity:null,mode:r.mode,hours:null,setpoint:Number.isFinite(r.setpoint)?r.setpoint:null,notes:'Ultima comunicazione dello split; non è una misura indipendente della temperatura vicino alla pianta.'};
}
async function readMelcloud(){
  if(!member||busy||syncBusy||melBusy)return;
  const panel=$('#melResult'),button=$('#melRead');
  if(Date.now()-melLastAttempt<60000){panel.textContent='Attendi almeno un minuto prima di riprovare.';return;}
  melBusy=true;melLastAttempt=Date.now();button.disabled=true;panel.textContent='Lettura in corso…';
  const uid=session?.user?.id;
  try{
    const result=await api('/functions/v1/melcloud-read',{method:'POST',body:{}});
    if(!member||session?.user?.id!==uid||screen!=='climate')return;
    if(!Array.isArray(result?.readings))throw Error('Risposta non valida.');
    const eligible=result.readings.filter(melEligible), existing=new Set(db.climate.map(c=>c.id)), snapshots=eligible.map(melSnapshot).filter(c=>!existing.has(c.id));
    if(snapshots.length){
      if(!await update(d=>{const ids=new Set(d.climate.map(c=>c.id));for(let c of snapshots)if(!ids.has(c.id)){d.climate.push(c);ids.add(c.id)}}))throw Error('Salvataggio non confermato.');
      if(screen==='climate')render();
    }
    if(screen!=='climate')return;
    const target=$('#melResult');
    target.innerHTML=result.readings.length?result.readings.map(r=>'<p><strong>'+esc(r.name)+'</strong> · '+esc(r.temp??'—')+' °C · '+esc(r.mode==='auto'?'Automatica':label(modes,r.mode))+'<br><small>'+esc(r.lastCommunication?fmt(r.lastCommunication):'Ora di comunicazione non disponibile')+' · '+(melEligible(r)?(existing.has(melSnapshot(r).id)?'Già acquisita':'Acquisita'):'Non salvata: dato non recente, indisponibile o modalità non supportata')+'</small></p>').join(''):'<p>Nessuna unità aria-aria trovata.</p>';
  }catch(e){if(screen==='climate'&&$('#melResult'))$('#melResult').textContent=e.message||'Lettura non riuscita.';}
  finally{melBusy=false;if(screen==='climate'&&$('#melRead'))$('#melRead').disabled=false;}
}
