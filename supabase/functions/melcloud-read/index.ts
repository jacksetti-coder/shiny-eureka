// PhytoLog: experimental, read-only MELCloud Classic adapter.
// No credentials, account identifiers or complete provider payloads leave this function.
const ORIGIN = 'https://jacksetti-coder.github.io';
const MEL = 'https://app.melcloud.com/Mitsubishi.Wifi.Client';
const cors = {
  'Access-Control-Allow-Origin': ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json'
};
function response(status, data) {
  return new Response(JSON.stringify(data), {status, headers: cors});
}
function env(key) { return Deno.env.get(key); }
const modeMap = {1:'heat', 2:'dry', 3:'cool', 7:'fan', 8:'auto'};
function temp(n) { return typeof n === 'number' && Number.isFinite(n) && n >= -10 && n <= 60 ? n : null; }
function communication(t) {
  if(typeof t !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/.test(t)) return null;
  // Classic's timezone-less communication timestamps are treated as UTC.
  const ms = Date.parse(/(Z|[+-]\d{2}:\d{2})$/.test(t) ? t : t+'Z');
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}
function readings(buildings, receivedAt) {
  if(!Array.isArray(buildings)) throw Error('invalid_payload');
  const records = new Map();
  function visit(o) {
    if(!o || typeof o !== 'object') return;
    if(Array.isArray(o)) {o.forEach(visit); return;}
    const d=o.Device;
    if(d && typeof d === 'object' && (d.DeviceType===0 || o.Type===0)) {
      const deviceId=String(o.DeviceID ?? d.DeviceID ?? '');
      if(!/^\d{1,20}$/.test(deviceId)) return;
      const name=String(o.DeviceName || d.Name || 'Unità MELCloud').slice(0,120);
      const power=typeof d.Power==='boolean'?d.Power:null;
      const mode=power===false?'off':power===true?(modeMap[d.OperationMode]||'unknown'):'unknown';
      const lastCommunication=communication(d.LastCommunication);
      const age=lastCommunication?(Date.parse(receivedAt)-Date.parse(lastCommunication))/60000:null;
      const fresh=d.Offline===false && d.HasPendingCommand!==true && age!==null && age>=-2 && age<=30;
      records.set(deviceId,{deviceId,name,power,mode,temp:temp(d.RoomTemperature),setpoint:temp(d.SetTemperature),
        lastCommunication,receivedAt,offline:typeof d.Offline==='boolean'?d.Offline:null,fresh});
      return;
    }
    for(const k of ['Structure','Floors','Areas','Devices']) visit(o[k]);
  }
  visit(buildings);
  return [...records.values()];
}
async function requestJson(url, options={}) {
  const r=await fetch(url,{...options,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
  if(!r.ok) {const e=Error('upstream');e.status=r.status;throw e;}
  return await r.json();
}
async function handler(req) {
  if(req.method==='OPTIONS') return new Response(null,{status:204,headers:cors});
  if(req.method!=='POST') return response(405,{message:'Metodo non consentito.'});
  const auth=req.headers.get('Authorization')||'';
  if(!/^Bearer [A-Za-z0-9._-]+$/.test(auth)) return response(401,{message:'Accedi a PhytoLog.'});
  const url=env('SUPABASE_URL'), key=env('SUPABASE_ANON_KEY') || (()=>{try{return JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS')||'{}').default}catch{return null}})();
  if(!url||!key) return response(503,{message:'Servizio non disponibile.'});
  // Data API verifies JWT and members' RLS allows only their own row.
  try {
    const m=await requestJson(url+'/rest/v1/phytolog_members?select=user_id&limit=1',{headers:{apikey:key,Authorization:auth}});
    if(!Array.isArray(m)||m.length!==1) return response(403,{message:'Non autorizzato.'});
  } catch {return response(403,{message:'Non autorizzato.'});}
  const email=env('MELCLOUD_EMAIL'), password=env('MELCLOUD_PASSWORD');
  if(!email||!password) return response(503,{message:'MELCloud non ancora configurato nei segreti Supabase.'});
  // One manual read, no command endpoints, no polling/retries and no logging of provider response.
  try {
    const login=await requestJson(MEL+'/Login/ClientLogin',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},
      body:JSON.stringify({Email:email,Password:password,Language:0,AppVersion:'1.19.1.1',Persist:false,CaptchaResponse:null})});
    const context=login?.LoginData?.ContextKey;
    if(typeof context!=='string'||!context||login?.ErrorId) return response(502,{message:'Accesso MELCloud rifiutato. Verifica account ospite, credenziali e condizioni del servizio.'});
    const buildings=await requestJson(MEL+'/User/ListDevices',{headers:{'X-MitsContextKey':context,'Accept':'application/json'}});
    return response(200,{readings:readings(buildings,new Date().toISOString())});
  } catch(e) {return response(e?.status===429?429:502,{message:e?.status===429?'MELCloud limita le richieste. Attendi prima di riprovare.':'Lettura MELCloud non riuscita. Non sono stati acquisiti dati.'});}
}
Deno.serve(handler);
