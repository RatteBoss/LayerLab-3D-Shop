(()=>{
'use strict';
const cfg=window.LAYERLAB_CLOUD||{}, base=(cfg.url||'').replace(/\/$/,'');
const ready=/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base)&&!!cfg.key;
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const Q=s=>document.querySelector(s), money=c=>(c/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
const labels={neu:'Neu',in_bearbeitung:'In Bearbeitung',fertig:'Fertig',versendet:'Versendet',storniert:'Storniert'};
let session=null,user=null,admin=false,tokenRefresh=null;
try{session=JSON.parse(sessionStorage.getItem('layerlab-session')||'null')}catch{}
function save(s){session=s;try{if(s)sessionStorage.setItem('layerlab-session',JSON.stringify(s));else sessionStorage.removeItem('layerlab-session')}catch{}}
async function request(path,{method='GET',body,token,headers={}}={}){
 if(!ready)throw Error('Cloud-Anbindung noch nicht eingerichtet.');
 const r=await fetch(base+path,{method,headers:{apikey:cfg.key,...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined&&!(body instanceof Blob)?{'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:body instanceof Blob?body:JSON.stringify(body)});
 if(!r.ok){let v={};try{v=await r.json()}catch{}throw Error(v.msg||v.message||v.error_description||v.error||'Anfrage fehlgeschlagen ('+r.status+')')}
 if(r.status===204)return null;
 const t=await r.text();return t?JSON.parse(t):null;
}
async function access(){
 if(!session)throw Error('Bitte zuerst anmelden.');
 if(session.expires_at*1000>Date.now()+60000)return session.access_token;
 if(!tokenRefresh)tokenRefresh=request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token}}).then(s=>{save(s);return s.access_token}).catch(e=>{save(null);user=null;throw e}).finally(()=>tokenRefresh=null);
 return tokenRefresh;
}
const isAdmin=()=>admin;
const modal=document.createElement('dialog');modal.className='orders-dialog cloud-dialog';document.body.append(modal);
const accountBtn=document.createElement('button');accountBtn.textContent='Mein Konto';Q('#ideen').before(accountBtn);
const adminBtn=Q('#admin-open');adminBtn.hidden=true;
const msg=(s)=>{const el=modal.querySelector('#cloud-msg');if(el)el.textContent=s};
function shell(content){modal.innerHTML='<div class="drawer-head"><h2>LayerLab Konto</h2><button type="button" id="cloud-close">×</button></div>'+content+'<p id="cloud-msg" role="status"></p>';modal.querySelector('#cloud-close').onclick=()=>modal.close()}
function show(){if(!modal.open)modal.showModal()}
function loginView(){
 shell(ready?'<form id="cloud-login"><label class="field">E-Mail<input type="email" name="email" required autocomplete="email"></label><label class="field">Passwort<input type="password" name="password" minlength="8" required autocomplete="current-password"></label><button class="primary" type="submit">Anmelden</button> <button type="button" id="cloud-signup">Konto erstellen</button></form>':'<p>Die Online-Anmeldung ist noch nicht eingerichtet.</p>');
 const form=modal.querySelector('#cloud-login');if(!form)return;
 async function auth(signup){
  if(!form.reportValidity())return;
  const f=new FormData(form);msg('Bitte warten …');
  try{
   const body={email:f.get('email'),password:f.get('password')};
   const s=await request(signup?'/auth/v1/signup?redirect_to='+encodeURIComponent(location.origin+location.pathname):'/auth/v1/token?grant_type=password',{method:'POST',body});
   form.elements.password.value='';
   if(s.access_token){save(s);await identify();accountView()}else msg('Bitte bestätige die E-Mail über den Link in deinem Postfach.');
  }catch(e){msg(e.message)}
 }
 form.onsubmit=e=>{e.preventDefault();auth(false)};modal.querySelector('#cloud-signup').onclick=()=>auth(true);
}
async function identify(){user=await request('/auth/v1/user',{token:await access()});admin=await request('/rest/v1/rpc/layerlab_is_admin',{method:'POST',token:await access(),body:{}});adminBtn.hidden=!isAdmin();accountBtn.textContent='Mein Konto';document.dispatchEvent(new Event('layerlab-auth'))}
async function orders(admin=false){
 const token=await access();
 return await request('/rest/v1/layerlab_orders?select=*&order=created_at.desc',{token});
}
function card(o,admin){
 const items=o.items.map(i=>'<li>'+E(i.q)+' × '+E(i.name)+' · '+E(i.material)+(admin?' <button data-file="'+E(i.object)+'" data-name="'+E(i.name)+'">STL laden</button>':'')+'</li>').join('');
 return '<section class="order-entry"><b>#'+E(o.id.slice(0,8))+' · '+money(o.total_cents)+'</b><p>'+E(new Date(o.created_at).toLocaleString('de-DE'))+' · '+E(labels[o.status])+' · '+(o.paid?'Bezahlt':'Offen')+'</p><ul>'+items+'</ul>'+(admin?'<p>Kunde: '+E(o.customer_email)+'</p>':'')+(o.note?'<p>'+E(o.note)+'</p>':'')+(admin?'<form data-order="'+E(o.id)+'"><label class="field">Status<select name="status">'+Object.entries(labels).map(([v,l])=>'<option value="'+v+'" '+(v===o.status?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label><input name="paid" type="checkbox" '+(o.paid?'checked':'')+'> Bezahlt</label><label class="field">Notiz für Kunden<textarea name="note" maxlength="2000">'+E(o.note)+'</textarea></label><button>Speichern</button></form>':'')+'</section>';
}
async function accountView(admin=false){
 if(!user){loginView();show();return}
 shell('<p>Angemeldet als '+E(user.email)+'</p><div class="preview-tools"><button id="mine">Meine Bestellungen</button>'+(isAdmin()?'<button id="dashboard">Admin-Übersicht</button>':'')+'<button id="logout">Abmelden</button></div><div id="cloud-orders">Laden …</div>');show();
 modal.querySelector('#mine').onclick=()=>accountView(false);
 const dash=modal.querySelector('#dashboard');if(dash)dash.onclick=()=>accountView(true);
 modal.querySelector('#logout').onclick=async()=>{try{await request('/auth/v1/logout',{method:'POST',token:await access()})}catch{}save(null);user=null;admin=false;adminBtn.hidden=true;document.dispatchEvent(new Event('layerlab-auth'));loginView()};
 const box=modal.querySelector('#cloud-orders');
 try{
  const rows=await orders(admin);
  if(!box.isConnected)return;
  const list=admin?rows:rows.filter(o=>o.customer_id===user.id);
  const paid=list.filter(o=>o.paid&&o.status!=='storniert').reduce((s,o)=>s+o.total_cents,0);
  box.innerHTML=(admin?'<h3>Admin-Übersicht</h3><p>'+list.length+' Bestellungen · '+list.filter(o=>o.status==='neu').length+' neu · '+money(paid)+' bezahlt</p>':'<h3>Meine Bestellungen</h3>')+(list.map(o=>card(o,admin)).join('')||'<p>Keine Bestellungen vorhanden.</p>');
  box.querySelectorAll('form[data-order]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const d=new FormData(f);try{await request('/rest/v1/rpc/layerlab_update_order',{method:'POST',token:await access(),body:{p_id:f.dataset.order,p_status:d.get('status'),p_paid:d.has('paid'),p_note:d.get('note')}});accountView(true)}catch(err){msg(err.message)}});
  box.querySelectorAll('[data-file]').forEach(b=>b.onclick=async()=>{try{await downloadModel(b.dataset.file,b.dataset.name)}catch(e){msg(e.message)}});
 }catch(e){msg(e.message);box.textContent='';}
}
async function downloadModel(path,name){
 const r=await fetch(base+'/storage/v1/object/authenticated/layerlab-models/'+path.split('/').map(encodeURIComponent).join('/'),{headers:{apikey:cfg.key,Authorization:'Bearer '+await access()}});
 if(!r.ok)throw Error('STL konnte nicht geladen werden.');
 const url=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=url;a.download=name.endsWith('.stl')?name:name+'.stl';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
accountBtn.textContent='Einloggen / Registrieren';
accountBtn.className='primary';
accountBtn.onclick=()=>accountView();
window.LayerLabCloud={ready,request,access,isAdmin,get user(){return user},accountView};
let fileBuffer=null;const originalLoad=loadMesh;
loadMesh=function(buf,name){originalLoad(buf,name);fileBuffer=buf.slice(0)};
Q('#slicer-order').onclick=()=>{if(current&&fileBuffer&&!isExample){cart.push({...current,name:fileName,file:new Blob([fileBuffer],{type:'model/stl'})});render();renderCart();Q('#cart').showModal()}};
const originalCart=renderCart;
renderCart=function(){
 originalCart();const button=Q('#receipt');if(!button)return;
 button.textContent='Bestellung senden';button.nextElementSibling.textContent='Preis ist eine Schätzung. STL und Bestelldaten werden an den Shop übertragen. Es startet kein Druck automatisch.';
 button.onclick=async()=>{
  if(!user){loginView();show();msg('Bitte anmelden und danach die Bestellung erneut öffnen.');return}
  button.disabled=true;
  try{
   const token=await access(),items=[];
   for(const x of cart){
    if(!x.file)throw Error('Bitte STL erneut hinzufügen.');
    const path=user.id+'/'+crypto.randomUUID()+'.stl';
    await request('/storage/v1/object/layerlab-models/'+path,{method:'POST',token,body:x.file,headers:{'Content-Type':'model/stl'}});
    items.push({name:x.name,material:x.material,q:x.q,grams:x.grams,hours:x.hours,object:path});
   }
   const id=await request('/rest/v1/rpc/layerlab_place_order',{method:'POST',token,body:{p_items:items}});
   cart=[];render();renderCart();Q('#cart').close();toast('Bestellung eingegangen · '+String(id).slice(0,8));accountView();
  }catch(e){toast(e.message)}finally{button.disabled=false}
 };
};
(async()=>{
 try{
  const hash=new URLSearchParams(location.hash.slice(1));
  if(hash.get('access_token')){save({access_token:hash.get('access_token'),refresh_token:hash.get('refresh_token'),expires_at:Math.floor(Date.now()/1000)+Number(hash.get('expires_in')||3600)});history.replaceState(null,'',location.pathname+location.search)}
  if(session)await identify();
  document.dispatchEvent(new Event('layerlab-auth'));
 }catch{save(null);user=null;adminBtn.hidden=true}
})();
})();
