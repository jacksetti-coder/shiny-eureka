/* Private, reusable family profiles. Search is performed locally over an attributed snapshot of public PlantSolve JSON (CC BY 4.0). */
'use strict';
const PLANT_SOURCE='https://www.plantsolve.com';
const PROFILE_FIELDS=[['water','Irrigazione'],['light','Luce / posizionamento'],['temp','Temperatura'],['humidity','Umidità dell’aria'],['substrate','Substrato'],['feed','Fertilizzazione'],['repotting','Rinvaso'],['toxicity','Tossicità (da verificare)'],['attention','Attenzioni']];
const profileText=(x,max=2000)=>typeof x==='string'?x.trim().slice(0,max):'';
function safeSourceURL(x){try{let u=new URL(x);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch(_){return null}}
const profileState=c=>!c.shared?'Profilo di riferimento':c.status==='pending'?'Da completare':c.status==='provisional'?'Fonte esterna · da verificare':'Scheda familiare · da verificare';
function exactProfile(name,list=allCatalog()){let q=catalogNorm(name);return q?list.find(c=>catalogNorm(c.name)===q)||null:null}
function newProfile(name){return {id:'custom-'+id(),shared:true,name:profileText(name,180),common:profileText(name,180),aliases:[],rank:'Identificazione da confermare',family:'',waterClass:null,status:'pending',createdAt:now(),sources:[],...Object.fromEntries(PROFILE_FIELDS.map(([key])=>[key,'']))}}
function validSharedProfiles(a){const str=(v,max=2000)=>typeof v==='string'&&v.length<=max;return Array.isArray(a)&&a.every(c=>c&&str(c.id,120)&&c.id.startsWith('custom-')&&c.shared===true&&str(c.name,180)&&!!catalogNorm(c.name)&&str(c.common,180)&&str(c.family,180)&&str(c.rank,180)&&['pending','provisional','manual'].includes(c.status)&&Array.isArray(c.aliases)&&c.aliases.length<=30&&c.aliases.every(v=>str(v,180))&&c.waterClass===null&&PROFILE_FIELDS.every(([k])=>str(c[k]))&&Array.isArray(c.sources)&&c.sources.length<=20&&c.sources.every(s=>Array.isArray(s)&&s.length===2&&str(s[0],250)&&str(s[1],2000)&&safeSourceURL(s[1]))&&['createdAt','retrievedAt','lastReviewed','license','sourceLanguage','snapshotDate','editedAt'].every(k=>c[k]===undefined||str(c[k],100)))&&new Set(a.map(c=>c.id)).size===a.length&&new Set(a.map(c=>catalogNorm(c.name))).size===a.length}
let plantSourceIndex=null,plantSourceLoading=null;
const validSlug=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9-]{0,100}$/.test(s);
const PLANT_SOURCE_FILES=[1,2,3,4].map(i=>'./plant-source-'+i+'.json');
async function loadPlantSource(){
 if(plantSourceIndex)return plantSourceIndex;
 if(!plantSourceLoading)plantSourceLoading=Promise.all(PLANT_SOURCE_FILES.map(async path=>{
  const r=await fetch(path,{credentials:'same-origin',cache:'default'});
  if(!r.ok)throw Error('Copia della libreria non disponibile');
  const j=await r.json();
  if(j.source!=='PlantSolve'||j.license!=='CC BY 4.0'||!Array.isArray(j.entries))throw Error('Indice non valido');
  return j.entries.filter(x=>x&&validSlug(x.slug)&&profileText(x.scientificName,180)&&x.detail).map(x=>({...x,snapshotDate:j.snapshotDate}));
 })).then(a=>plantSourceIndex=a.flat()).finally(()=>plantSourceLoading=null);
 return plantSourceLoading;
}
async function onlinePlantMatches(name){
 const q=catalogNorm(name),terms=q.split(' ').filter(Boolean);
 if(!terms.length)return [];
 const entries=await loadPlantSource();
 return entries.filter(x=>terms.every(t=>catalogNorm([x.scientificName,x.searchName,x.slug,x.commonName,...(x.aliases||[])].join(' ')).includes(t)))
  .sort((a,b)=>Number(catalogNorm(b.scientificName)===q)-Number(catalogNorm(a.scientificName)===q)).slice(0,8);
}
function sourceField(v){return profileText(v)||profileText(v?.value)||profileText(v?.label)||profileText(v?.text)}
function convertPlantSource(d,entry){if(!d||!entry||!validSlug(entry.slug))throw Error('Scheda non valida');let name=profileText(d.taxonomy?.sciName,180);if(!name||catalogNorm(name)!==catalogNorm(entry.scientificName))throw Error('La nomenclatura della scheda non coincide con l’indice');const c=d.citation||{},u=safeSourceURL(c.canonicalUrl);if(c.source!=='PlantSolve'||c.license!=='CC BY 4.0'||!u||new URL(u).origin!==PLANT_SOURCE||!new URL(u).pathname.startsWith('/plants/'))throw Error('Attribuzione della fonte non disponibile');let h=d.plantHero||{};return {...newProfile(name),common:profileText(d.commonName,180)||name,rank:profileText(d.taxonomy?.taxonType,180)||'Identificazione da confermare',family:profileText(d.taxonomy?.family||d.facts?.family,180),status:'provisional',retrievedAt:now(),lastReviewed:profileText(c.lastReviewed,100),license:'CC BY 4.0',sourceLanguage:'en',snapshotDate:profileText(entry.snapshotDate,100),aliases:(entry.aliases||[]).map(x=>profileText(x,180)).filter(Boolean).slice(0,30),sources:[['PlantSolve',u],['Licenza CC BY 4.0','https://creativecommons.org/licenses/by/4.0/']],water:sourceField(h.water),light:sourceField(h.light),temp:sourceField(h.temperature),humidity:sourceField(h.humidity),substrate:sourceField(h.soil),feed:sourceField(h.fertilizer),repotting:sourceField(h.repottingFrequency),toxicity:sourceField(h.petSafety),attention:''}}
async function fetchPlantProfile(entry){if(!validSlug(entry?.slug))throw Error('Identificatore non valido');return convertPlantSource(entry.detail,entry)}
function attachProfileLookup(f,choose,selected){
 let panel=$('#profileLookupPanel'),species=f.elements.species,button=$('#profileLookup'),request=0,skipFor=null,loading=false;
 const current=()=>catalogNorm(species.value),stillCurrent=(token,q)=>token===request&&current()===q&&$('#plantForm')===f;
 function reset(){request++;loading=false;skipFor=null;panel.innerHTML=''}
 function action(label,fn,alt=true){let b=document.createElement('button');b.type='button';b.textContent=label;if(alt)b.className='alt';b.onclick=fn;panel.appendChild(b)}
 function alternatives(q){
  action('Crea scheda da completare',()=>{if(current()!==q)return;request++;loading=false;let p=newProfile(species.value);choose(exactProfile(p.name)||p);panel.innerHTML='<p class="muted">Scheda da completare: verrà salvata nella libreria con la pianta.</p>'});
  action('Salva solo il nome',()=>{if(current()!==q)return;request++;loading=false;skipFor=q;panel.innerHTML='<p class="muted">Nessun profilo verrà aggiunto. Premi Salva pianta.</p>'});
 }
 function preview(c,q){
  panel.innerHTML='<div class="catalog-select"><strong>'+esc(c.name)+'</strong><p class="muted">'+esc(profileState(c))+'</p>'+profileBody(c)+'</div>';
  action(c.rank?.toLowerCase().startsWith('gruppo')?'Conferma profilo di gruppo':'Conferma specie e usa scheda',()=>{if(current()!==q)return;request++;loading=false;choose(exactProfile(c.name)||c);panel.innerHTML='<p class="muted">Scheda selezionata. Premi Salva pianta.</p>'},false);
  alternatives(q);
 }
 function bundledAction(entry,q,token){
  action(entry.scientificName+' · '+(entry.commonName||entry.slug.replace(/-/g,' '))+' · PlantSolve',async()=>{
   if(!stillCurrent(token,q))return;
   const detailToken=++request;loading=true;panel.textContent='Caricamento scheda…';
   try{let c=await fetchPlantProfile(entry);if(stillCurrent(detailToken,q)){loading=false;preview(c,q)}}catch(_){if(stillCurrent(detailToken,q)){loading=false;panel.innerHTML='<p class="warn">Scheda non disponibile o nomenclatura non coerente.</p>';alternatives(q)}}
  });
 }
 function linkList(name,wiki=[]){
  let urls=[...wiki.map(w=>[w.title+' · Wikipedia',w.url]),['Cerca indicazioni orticole (RHS)','https://www.google.com/search?q='+encodeURIComponent(name+' site:rhs.org.uk')],['Cerca altre fonti botaniche','https://www.google.com/search?q='+encodeURIComponent(name+' coltivazione irrigazione')]];
  let el=document.createElement('div');el.innerHTML='<p class="muted">Fonti da consultare separatamente (non importate come istruzioni):</p><ul class="source-links">'+urls.filter(x=>safeSourceURL(x[1])).map(([label,url])=>'<li><a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a></li>').join('')+'</ul>';panel.appendChild(el);
 }
 async function lookupOpen(){
  const q=current();if(!q)return;
  const name=species.value.trim(),token=++request;loading=true;
  panel.innerHTML='<p>Ricerca nelle fonti botaniche aperte…</p><p class="muted">Puoi comunque proseguire con una scheda manuale.</p>';alternatives(q);
  let result;
  try{result=await openBotanicalSearch(name)}catch(_){result={care:[],wiki:[],taxon:null,failed:3,count:0}}
  if(!stillCurrent(token,q))return;
  loading=false;
  const t=result.taxon,corrected=t?exactProfile(t.name):null;
  let bundle=[];
  if(t&&!corrected){try{bundle=(await onlinePlantMatches(t.name)).filter(x=>catalogNorm(x.scientificName)===catalogNorm(t.name))}catch(_){}}
  if(!stillCurrent(token,q))return;
  panel.innerHTML='<p>'+((corrected||bundle.length||result.care.length||t)?'Conferma il profilo corretto. Nomi simili e gruppi non equivalgono a una specie.':'Nessuna corrispondenza botanica trovata.')+'</p>'+
   (result.count?'<p class="muted">Plantfolio: '+result.count+' profili consultati (uso non commerciale, dati da verificare).</p>':'')+
   (t?'<p class="muted">GBIF propone <strong>'+esc(t.name)+'</strong> ('+(t.matchType==='FUZZY'?'nome simile':'nome corrispondente')+').</p>':'')+
   (result.failed?'<p class="warn">Una o più fonti non hanno risposto; puoi usare i risultati disponibili o completare la scheda manualmente.</p>':'');
  if(corrected)action(corrected.name+' · Libreria PhytoLog',()=>{if(stillCurrent(token,q))preview(corrected,q)},false);
  for(const entry of bundle)bundledAction(entry,q,token);
  for(const entry of result.care){
   if(corrected&&catalogNorm(entry.name)===catalogNorm(corrected.name))continue;
   if(bundle.some(x=>catalogNorm(x.scientificName)===catalogNorm(entry.name)))continue;
   action(entry.name+' · '+entry.common+' · Plantfolio',()=>{if(stillCurrent(token,q))preview(plantfolioProfile(entry,t,result.wiki),q)});
  }
  if(t&&!corrected&&!bundle.length&&!result.care.some(x=>!x.group&&catalogNorm(x.name)===catalogNorm(t.name)))action(t.name+' · GBIF (solo tassonomia, cura da completare)',()=>{if(stillCurrent(token,q))preview(taxonProfile(t,result.wiki),q)});
  linkList(t?.name||name,result.wiki);alternatives(q);
 }
 async function lookup(){
  const q=current();if(!q){panel.textContent='Scrivi prima il nome della specie.';return}
  const token=++request;loading=true;panel.textContent='Ricerca della scheda…';
  let local=exactProfile(species.value);
  if(!local){
   const aliases=allCatalog().filter(c=>[c.common,...c.aliases].some(x=>catalogNorm(x)===q));
   if(aliases.length===1&&!(q.includes(' ')&&/^(gruppo|genere)/i.test(aliases[0].rank)))local=aliases[0];
  }
  if(local){loading=false;preview(local,q);return}
  let entries=[];
  try{entries=await onlinePlantMatches(species.value)}catch(_){}
  if(!stillCurrent(token,q))return;
  loading=false;
  if(!entries.length)return lookupOpen();
  panel.innerHTML='<p>Conferma il profilo corretto; le schede non sono identificazioni certe.</p>';
  entries.forEach(entry=>bundledAction(entry,q,token));
  action('Cerca anche tra le fonti aperte',lookupOpen);alternatives(q);
 }
 button.onclick=()=>{let q=$('#catalogSearch');if(!current()&&q?.value.trim())species.value=q.value.trim();return lookup()};species.addEventListener('input',reset);
 return {async beforeSave(){if(selected()||!current()||skipFor===current())return true;if(!loading)await lookup();return false},reset};
}
function profileEdit(){let c=catalogById(active);if(!c?.shared){go('library');return}view.innerHTML=`<section><button class="alt" data-profile="${esc(c.id)}">Torna alla scheda</button><h2 style="margin-top:14px">Completa profilo condiviso</h2><p class="muted">Le modifiche valgono per tutte le piante associate. Non modificano lo storico né i promemoria individuali. L’identità della specie resta invariata.</p><form id="profileEditForm"><label>Specie</label><p><strong>${esc(c.name)}</strong></p><label>Nome comune</label><input name="common" maxlength="180" required value="${esc(c.common)}"><label>Famiglia</label><input name="family" maxlength="180" value="${esc(c.family)}">${PROFILE_FIELDS.map(([k,label])=>`<label>${esc(label)}</label><textarea name="${k}" maxlength="2000">${esc(c[k])}</textarea>`).join('')}<label>Fonte aggiuntiva (URL HTTPS, facoltativa)</label><input name="source" type="url" maxlength="2000" placeholder="https://..."><button>Salva profilo per la famiglia</button></form></section>`;let f=$('#profileEditForm');f.onsubmit=async e=>{e.preventDefault();let url=val(f,'source'),src=url?safeSourceURL(url):null;if(url&&!src)return alert('Inserisci un indirizzo HTTPS valido.');let n={...c,common:val(f,'common'),family:val(f,'family'),status:'manual',editedAt:now(),sources:[...c.sources]};for(let [k] of PROFILE_FIELDS)n[k]=val(f,k);if(src&&!n.sources.some(s=>s[1]===src)){if(n.sources.length>=20)return alert('Limite di fonti raggiunto.');n.sources.push(['Fonte indicata dalla famiglia',src])}if(!validSharedProfiles([n]))return alert('Controlla i campi del profilo.');if(await update(d=>{let i=d.profiles.findIndex(x=>x.id===c.id);if(i>=0)d.profiles[i]=n}))go('profile',c.id)}}
