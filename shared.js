(()=>{
'use strict';
const C=window.LayerLabCloud, box=document.querySelector('#ideas-content');
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let revision=null;
async function syncCatalog(){
 if(!C.ready)return;
 const rows=await C.request('/rest/v1/layerlab_catalog?id=eq.1&select=models,revision');
 if(!rows.length)throw Error('Cloud-Katalog fehlt.');
 catalog=rows[0].models;revision=rows[0].revision;render();
}
persist=async function(){
 try{
  if(!C.ready||!C.isAdmin()||revision===null)throw Error('Cloud-Admin-Anmeldung erforderlich.');
  revision=await C.request('/rest/v1/rpc/layerlab_save_catalog',{method:'POST',token:await C.access(),body:{p_models:catalog,p_revision:revision}});
  render();
 }catch(e){try{await syncCatalog()}catch{}throw e}
};
function imageData(f){return new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(f)})}
function status(s){const p=box.querySelector('[role=status]');if(p)p.textContent=s}
async function ideas(){
 if(!C.ready){box.innerHTML='<p>Die Online-Anbindung ist noch nicht eingerichtet.</p>';return}
 if(!C.user){box.innerHTML='<button id="ideas-login">Einloggen / Registrieren</button>';box.querySelector('button').onclick=()=>C.accountView();return}
 box.innerHTML='<form id="idea-form"><label class="field">Deine Idee<textarea name="idea" maxlength="3000" required></textarea></label><label class="field">Bilder (bis 3, je 2 MB)<input name="images" type="file" accept="image/png,image/jpeg,image/webp" multiple></label><button class="primary">Idee senden</button></form><p role="status"></p><div id="idea-list"></div>';
 const form=box.querySelector('form');
 form.onsubmit=async e=>{e.preventDefault();const f=new FormData(form),files=f.getAll('images').filter(x=>x.size);try{
  if(files.length>3||files.some(x=>x.size>2000000||!['image/png','image/jpeg','image/webp'].includes(x.type)))throw Error('Bitte Bildformat und Größe prüfen.');
  await C.request('/rest/v1/rpc/layerlab_submit_idea',{method:'POST',token:await C.access(),body:{p_idea:f.get('idea'),p_images:await Promise.all(files.map(imageData))}});
  form.reset();await listIdeas();status('Idee gesendet.');
 }catch(err){status(err.message)}};
 await listIdeas();
}
async function listIdeas(){
 const list=box.querySelector('#idea-list');if(!list||!C.user)return;
 try{
  const rows=await C.request('/rest/v1/layerlab_ideas?select=*&order=created_at.desc',{token:await C.access()});
  list.innerHTML='<h3>'+(C.isAdmin()?'Alle Ideen':'Meine Ideen')+'</h3>'+rows.map(r=>'<section class="order-entry"><p>'+E(r.idea)+'</p>'+r.images.map(i=>'<img alt="Ideenbild" style="max-width:100px;max-height:90px" src="'+E(i)+'">').join('')+'<p>'+(r.answer?E(r.answer)+' · '+(r.quote_cents/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'}):'Antwort ausstehend')+'</p>'+(C.isAdmin()?'<form data-id="'+E(r.id)+'"><label class="field">Antwort<textarea name="answer" required maxlength="3000">'+E(r.answer)+'</textarea></label><label class="field">Preisvorschlag (€)<input type="number" name="price" min="0" max="100000" step=".01" required value="'+(r.quote_cents===null?'':r.quote_cents/100)+'"></label><button>Antwort speichern</button></form>':'')+'</section>').join('');
  list.querySelectorAll('form').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const d=new FormData(f);try{
   await C.request('/rest/v1/rpc/layerlab_answer_idea',{method:'POST',token:await C.access(),body:{p_id:f.dataset.id,p_answer:d.get('answer'),p_quote:Math.round(Number(d.get('price'))*100)}});await listIdeas();status('Antwort gespeichert.');
  }catch(err){status(err.message)}});
 }catch(e){status(e.message)}
}
document.addEventListener('layerlab-auth',()=>ideas());
(async()=>{
 // Die ursprüngliche lokale Initialisierung zuerst abschließen.
 try{if(!db)await database();await read()}catch{}
 if(C.ready){try{await syncCatalog()}catch(e){catalog=[];render();toast('Cloud-Katalog nicht erreichbar.')}}else{catalog=[];render()}
 await ideas();
})();
})();
