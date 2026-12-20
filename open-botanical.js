/* Public, anonymous botanical lookup, independent of the family database.
 * GBIF identifies taxa; Plantfolio supplies unvalidated noncommercial care notes.
 * Wikimedia supplies article links, not care prescriptions.
 */
'use strict';
const PF_URL='https://raw.githubusercontent.com/Luminoid/plantfolio-common-plants/main/dist/common_plants.json';
const PF_HOME='https://github.com/Luminoid/plantfolio-common-plants';
const PF_LICENSE='https://creativecommons.org/licenses/by-nc-sa/4.0/';
let pfIndex=null,pfLoading=null;
async function botanicalJSON(url){
 const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',cache:'default',signal:typeof AbortSignal==='undefined'||!AbortSignal.timeout?undefined:AbortSignal.timeout(9000)});
 if(!r.ok)throw Error('Fonte non disponibile');
 return r.json();
}
function botanicalUrl(base,params){const url=new URL(base);for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);return url.href}
function botanicalExamples(text){
 let parts=[],depth=0,buf='';
 for(const ch of profileText(text,3000)){
  if(ch==='(')depth++;
  if(ch===')')depth=Math.max(0,depth-1);
  if(ch===','&&!depth){if(buf.trim())parts.push(buf.trim());buf='';}else buf+=ch;
 }
 if(buf.trim())parts.push(buf.trim());
 return parts;
}
function pfEntry(x){
 if(!validSlug(x?.id)||!profileText(x.typeName,180)||!profileText(x.commonExamples,180))return null;
 const examples=botanicalExamples(x.commonExamples);
 const first=profileText(examples[0]?.split('(')[0],180);
 // Multi-species/cultivar profiles are deliberately labelled as groups.
 const group=examples.length!==1||!first||!/^\p{Lu}[\p{L}-]+\s+(?:[×x]\s*)?\p{Ll}[\p{L}-]+/u.test(first);
 return {x,group,name:group?profileText(x.typeName,150)+' (gruppo)':first,common:profileText(x.typeName,180),search:[x.typeName,x.commonExamples,x.id].join(' ')};
}
async function loadPlantfolio(){
 if(pfIndex)return pfIndex;
 if(!pfLoading)pfLoading=botanicalJSON(PF_URL).then(a=>{
  if(!Array.isArray(a)||a.length>10000)throw Error('Indice non valido');
  const version=profileText(a[0]?._metadata?.version,40);
  if(!version)throw Error('Versione della fonte non disponibile');
  const rows=a.map(pfEntry).filter(Boolean).map(e=>({...e,version}));
  if(!rows.length)throw Error('Nessuna scheda valida');
  return pfIndex=rows;
 }).finally(()=>{pfLoading=null});
 return pfLoading;
}
function pfMatches(rows,name){
 let q=catalogNorm(name),terms=q.split(' ').filter(Boolean);
 if(!terms.length)return [];
 return rows.filter(r=>terms.every(t=>catalogNorm(r.search).includes(t)))
  .sort((a,b)=>Number(catalogNorm(b.name)===q)-Number(catalogNorm(a.name)===q)).slice(0,8);
}
async function matchGBIF(name){
 let q=profileText(name,180);
 if(!q||!q.includes(' '))return null;
 const j=await botanicalJSON(botanicalUrl('https://api.gbif.org/v1/species/match',{name:q,kingdom:'Plantae',verbose:'true'}));
 // Never treat a higher-rank or low-confidence match as an identified species.
 if(j?.kingdom!=='Plantae'||j.rank!=='SPECIES'||!['EXACT','FUZZY'].includes(j.matchType)||!(j.confidence>=70)||!Number.isSafeInteger(j.usageKey)||j.usageKey<=0)return null;
 let accepted=j;
 if(j.status==='SYNONYM'||j.acceptedUsageKey){
  if(!Number.isSafeInteger(j.acceptedUsageKey)||j.acceptedUsageKey<=0)return null;
  accepted=await botanicalJSON('https://api.gbif.org/v1/species/'+j.acceptedUsageKey);
  if(accepted?.kingdom!=='Plantae'||accepted.rank!=='SPECIES'||accepted.taxonomicStatus!=='ACCEPTED')return null;
 }else if(j.status!=='ACCEPTED')return null;
 const key=accepted.key??accepted.usageKey,nameAccepted=profileText(accepted.canonicalName,180);
 if(!Number.isSafeInteger(key)||key<=0||!nameAccepted)return null;
 return {name:nameAccepted,key,family:profileText(accepted.family,180),confidence:j.confidence,matchType:j.matchType};
}
async function wikipediaLinks(name){
 const q=profileText(name,180);
 if(!q)return [];
 const j=await botanicalJSON(botanicalUrl('https://it.wikipedia.org/w/api.php',{action:'query',list:'search',srsearch:q,srnamespace:0,srlimit:4,format:'json',origin:'*'}));
 return (Array.isArray(j?.query?.search)?j.query.search:[]).filter(x=>Number.isSafeInteger(x?.pageid)&&x.pageid>0&&profileText(x.title,180)).slice(0,4)
  .map(x=>({title:profileText(x.title,180),url:'https://it.wikipedia.org/?curid='+x.pageid}));
}
function taxonProfile(t,wiki=[]){
 const n=newProfile(t.name);
 return {...n,rank:'Specie proposta da GBIF · da confermare',family:t.family,sources:[['GBIF · identificazione tassonomica','https://www.gbif.org/species/'+t.key],...wiki.filter(w=>catalogNorm(w.title)===catalogNorm(t.name)).map(w=>['Wikipedia · '+w.title,w.url])],
 attention:'Il nome è stato individuato, ma non sono state trovate informazioni colturali specifiche. Consulta le fonti e completa i campi; non ricavare una frequenza di irrigazione dalla sola tassonomia.'};
}
function plantfolioProfile(e,t=null,wiki=[]){
 const x=e.x,n=newProfile(e.name),sameTaxon=t&&catalogNorm(t.name)===catalogNorm(e.name)&&!e.group;
 const light={fullSun:'Sole pieno',brightIndirect:'Luce indiretta intensa',medium:'Luce media',low:'Luce debole',partialShade:'Mezz’ombra',shade:'Ombra',direct:'Luce diretta'};
 const humidity={low:'Bassa',medium:'Media',high:'Alta'};
 const drain={wellDraining:'Drenante',excellent:'Molto drenante',moistureRetentive:'Mantiene umidità',moderate:'Moderato'};
 // Keep care prose distinct from verified taxonomy. Omit toxicity/edibility
 // sentences and do not import seasonal watering intervals or toxicity flags.
 const sentences=profileText(x.careTips,2000).split(/(?<=[.!?])\s+/).filter(s=>!/(toxic|poison|pet[- ]?safe|safe for (pets|cats|dogs)|edible|ingest)/i.test(s));
 const by=(re)=>sentences.filter(s=>re.test(s)).join(' ');
 const water=by(/\bwater(?:ing|ed)?\b|\bsoil.*\bdry\b/i),feed=by(/\bfertili[sz]\w*|\bfeed(?:ing)?\b|\bfertiliser\b|\bfertilizer\b/i),repot=by(/\brepot\w*|\bre-pot\w*/i);
 const tips=sentences.filter(s=>!water.includes(s)&&!feed.includes(s)&&!repot.includes(s)).join(' ');
 const tt=x.temperaturePreference;
 const temp=Array.isArray(tt)&&tt.length===2&&tt.every(Number.isFinite)&&tt[0]<=tt[1]?tt.join('–')+' °C (indicativi)':'';
 return {...n,common:e.common,rank:e.group?'Gruppo colturale · non una singola specie':'Nomenclatura della fonte · da confermare',family:sameTaxon?t.family:'',status:'provisional',retrievedAt:now(),license:'CC BY-NC-SA 4.0',sourceLanguage:'en',
 aliases:e.group?[]:[profileText(x.typeName,180)],
 sources:[['Plantfolio (Luminoid) · v'+e.version+' · dati rielaborati, uso non commerciale',PF_HOME],['Archivio originale Plantfolio',PF_URL],['Licenza CC BY-NC-SA 4.0',PF_LICENSE],...(sameTaxon?[['GBIF · tassonomia','https://www.gbif.org/species/'+t.key]]:[]),...wiki.filter(w=>catalogNorm(w.title)===catalogNorm(e.name)).map(w=>['Wikipedia · '+w.title,w.url])],
 water:water?profileText(water+' (Indicazioni della fonte; non un calendario automatico.)'): 'Verifica il substrato; informazioni specifiche da completare.',feed:profileText(feed),repotting:profileText(repot),
 light:light[x.lightPreference]||'',humidity:humidity[x.humidityPreference]||'',temp,substrate:drain[x.drainagePreference]||'',
 attention:profileText((e.group?'Profilo di gruppo, esempi: '+profileText(x.commonExamples,300)+'. Non attribuire automaticamente le esigenze a una specie. ':'')+'Indicazioni Plantfolio estratte e non validate. Non usare un calendario fisso; verificare tossicità da fonti specifiche. '+tips,2000)};
}
async function openBotanicalSearch(name){
 const settled=await Promise.allSettled([loadPlantfolio(),matchGBIF(name)]);
 const rows=settled[0].status==='fulfilled'?settled[0].value:[],taxon=settled[1].status==='fulfilled'?settled[1].value:null;
 let queries=pfMatches(rows,name);
 if(taxon){const extra=pfMatches(rows,taxon.name);queries=[...extra,...queries.filter(e=>!extra.some(x=>x.x.id===e.x.id))].slice(0,8)}
 let wiki=[],wikiFailed=false;
 try{wiki=await wikipediaLinks(taxon?.name||name)}catch(_){wikiFailed=true}
 return {taxon,care:queries,wiki,failed:settled.filter(x=>x.status==='rejected').length+Number(wikiFailed),count:rows.length};
}
