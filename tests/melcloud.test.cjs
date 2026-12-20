const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.join(__dirname,'..');
const src=fs.readFileSync(path.join(root,'supabase/functions/melcloud-read/index.ts'),'utf8');
let call,secret={SUPABASE_URL:'https://test.supabase.co',SUPABASE_ANON_KEY:'test-key'},requests=[],member=true,badLogin=false,online=true;
const iso=new Date(Date.now()-60000).toISOString();
const payload=[{Structure:{Floors:[{Areas:[{Devices:[{Type:0,DeviceID:1,DeviceName:'Zona A',Device:{Power:false,DeviceType:0,RoomTemperature:19.5,SetTemperature:19,LastCommunication:iso,Offline:false}},{Type:0,DeviceID:2,DeviceName:'Zona B',Device:{Power:true,OperationMode:1,RoomTemperature:20.5,LastCommunication:iso,Offline:!online}}]}]}]}}];
const ctx=vm.createContext({Deno:{env:{get:k=>secret[k]},serve:f=>{call=f}},Response,Date,JSON,AbortSignal,fetch:async(url,opt)=>{
 requests.push([url,opt]);let data;
 if(url.includes('phytolog_members'))data=member?[{user_id:'test'}]:[];
 else if(url.endsWith('/ClientLogin'))data=badLogin?{}:{LoginData:{ContextKey:'private-token'}};
 else if(url.endsWith('/ListDevices')){data=JSON.parse(JSON.stringify(payload));data[0].Structure.Floors[0].Areas[0].Devices[1].Device.Offline=!online;}
 else throw Error('Unexpected request');
 return {ok:true,json:async()=>data};
}});
vm.runInContext(src,ctx);
function req(auth=true){return new Request('https://test.supabase.co/functions/v1/melcloud-read',{method:'POST',headers:auth?{Authorization:'Bearer test.jwt'}:{}})}
(async()=>{
 assert.equal((await call(req(false))).status,401);assert.equal(requests.length,0);
 member=false;assert.equal((await call(req())).status,403);assert.equal(requests.length,1);
 member=true;assert.equal((await call(req())).status,503);assert.equal(requests.filter(x=>x[0].includes('melcloud.com')).length,0);
 secret.MELCLOUD_EMAIL='test@example.invalid';secret.MELCLOUD_PASSWORD='not-real';badLogin=true;
 assert.equal((await call(req())).status,502);assert.ok(!requests.some(x=>x[0].endsWith('ListDevices')));
 badLogin=false;const result=await call(req());assert.equal(result.status,200);const json=await result.json();
 assert.equal(json.readings.length,2);assert.equal(json.readings[0].temp,19.5);assert.equal(json.readings[0].mode,'off');assert.equal(json.readings[0].fresh,true);assert.equal(json.readings[1].mode,'heat');assert.ok(!JSON.stringify(json).includes('private-token'));assert.ok(!JSON.stringify(json).includes('not-real'));
 online=false;assert.equal((await (await call(req())).json()).readings[1].fresh,false);
 assert.equal(vm.runInContext('communication("2026-12-20T15:00:00")',ctx),'2026-12-20T15:00:00.000Z');
 assert.ok(requests.filter(x=>x[0].includes('melcloud.com')).every(x=>x[0].endsWith('ListDevices')||x[0].endsWith('ClientLogin')));
 const client=vm.createContext({Date,db:{climate:[]},modes:[['off','Spento'],['heat','Caldo']],console});
 vm.runInContext(fs.readFileSync(path.join(root,'melcloud.js'),'utf8'),client);
 client.r=json.readings[0];
 assert.equal(vm.runInContext('melEligible(r)',client),true);
 assert.equal(vm.runInContext('melEligible({...r,fresh:false})',client),false);
 assert.equal(vm.runInContext('melEligible({...r,mode:"auto"})',client),false);
 assert.equal(vm.runInContext('melEligible({...r,lastCommunication:"2020-01-01T00:00:00Z"})',client),false);
 assert.equal(vm.runInContext('melSnapshot(r).humidity',client),null);
 assert.equal(vm.runInContext('melSnapshot(r).hours',client),null);
 vm.runInContext('db.climate=[melSnapshot(r)]',client);
 assert.equal(vm.runInContext('plantClimate({room:"Stanza B",climateZone:"Zona A"}).temp',client),19.5);
 assert.equal(vm.runInContext('plantClimate({room:"Stanza B"})',client),null);
 assert.equal(vm.runInContext('plantClimate({room:"Stanza B",climateZone:"Zona A"},new Date(Date.now()+91*60000).toISOString())',client),null);
 console.log('PASS: authenticated family only; no secrets/no network to provider when disabled; read-only adapter; off temperature, heat, stale/offline rejection, unknown mode, private response, zone mapping, time filter.');
})().catch(e=>{console.error(e);process.exit(1)});
