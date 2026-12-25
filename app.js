'use strict';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const euro=n=>n.toLocaleString('de-DE',{style:'currency',currency:'EUR'});
const rates={PLA:{minimum:5,density:1.24,gram:.06,hour:1.5,flow:8},PETG:{minimum:6,density:1.27,gram:.08,hour:1.8,flow:7},ABS:{minimum:6.5,density:1.04,gram:.09,hour:2,flow:7},TPU:{minimum:7.5,density:1.21,gram:.13,hour:2.5,flow:4}};
let isExample=true;
let catalog=[], email='', mesh=null, fileName='', current=null, mode='3d', angle=.55, tilt=.65, cart=[], db;
function toast(s){$('#toast').textContent=s;$('#toast').classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').classList.remove('show'),2500)}
function database(){return new Promise((ok,no)=>{const r=indexedDB.open('layerlab-admin',1);r.onupgradeneeded=()=>r.result.createObjectStore('data');r.onsuccess=()=>{db=r.result;ok()};r.onerror=()=>no(r.error)})}
function store(value){return new Promise((ok,no)=>{const t=db.transaction('data','readwrite');t.objectStore('data').put(value,'catalog');t.oncomplete=ok;t.onerror=()=>no(t.error)})}
function read(){return new Promise((ok,no)=>{const r=db.transaction('data').objectStore('data').get('catalog');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
function dataURL(f){return new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(r.error);r.readAsDataURL(f)})}
function decode(url){const str=atob(url.split(',')[1]);return Uint8Array.from(str,c=>c.charCodeAt(0)).buffer}
function download(name,data,type){const u=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function parseSTL(buffer){
  const v=new DataView(buffer);let a=[];
  if(buffer.byteLength>=84 && 84+50*v.getUint32(80,true)===buffer.byteLength){
    const n=v.getUint32(80,true);if(n>150000)throw Error('Maximal 150.000 Dreiecke.');
    a=new Float32Array(n*9);for(let i=0;i<n;i++)for(let j=0;j<9;j++)a[i*9+j]=v.getFloat32(84+i*50+12+j*4,true);
  }else{
    const text=new TextDecoder().decode(buffer),re=/\bvertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g;let m;
    while((m=re.exec(text))){a.push(+m[1],+m[2],+m[3]);if(a.length>1350000)throw Error('Maximal 150.000 Dreiecke.')}
    a=Float32Array.from(a);
  }
  if(!a.length||a.length%9)throw Error('Ungültige STL-Datei.');
  let min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity],volume=0,area=0;
  for(let i=0;i<a.length;i+=9){
    for(let j=0;j<9;j++){if(!Number.isFinite(a[i+j]))throw Error('Ungültige Koordinaten.');let k=j%3;min[k]=Math.min(min[k],a[i+j]);max[k]=Math.max(max[k],a[i+j])}
    const [x,y,z,X,Y,Z,u,w,t]=a.slice(i,i+9),p=[X-x,Y-y,Z-z],q=[u-x,w-y,t-z];
    area+=Math.hypot(p[1]*q[2]-p[2]*q[1],p[2]*q[0]-p[0]*q[2],p[0]*q[1]-p[1]*q[0])/2;
    volume+=(x*(Y*t-Z*w)+y*(Z*u-X*t)+z*(X*w-Y*u))/6;
  }
  if(!area||!Math.abs(volume))throw Error('Das Modell hat kein berechenbares Volumen.');
  return {a,min,max,area,volume:Math.abs(volume)};
}
function estimate(){
  $('#infill-label').textContent=$('#infill').value+' %';if(!mesh){$('#slicer-order').disabled=true;return}
  const h=.2,w=3,inf=+$('#infill').value/100,s=+$('#support').value/100,q=+$('#qty').value,mat=rates[$('#material').value];
  if(s<0||s>1||q<1||q>100||!Number.isInteger(q)||!Number.isFinite(s+q+inf)||!mat){current=null;$('#slicer-order').disabled=true;$('#estimate').textContent='Bitte gültige Werte eingeben.';return}
  const shell=Math.min(mesh.volume,mesh.area*w*.42/2),vol=(shell+(mesh.volume-shell)*inf)*(1+s);
  const layers=Math.max(1,Math.ceil((mesh.max[2]-mesh.min[2])/h));
  const grams=vol/1000*mat.density,hours=vol/(mat.flow*3600)*1.35+layers*1.1/3600;
  const materialCost=grams*mat.gram, machineCost=hours*mat.hour;
  const price=Math.round((3+materialCost+machineCost)*q*100)/100;
  current={grams,hours,layers,price,q,material:$('#material').value};
  $('#estimate').innerHTML=`<b>${euro(price)} Kosten</b><br>Pro Stück ca. ${grams.toFixed(1)} g · ${hours.toFixed(1)} h<br>Gesamt ${(grams*q).toFixed(1)} g · ${(hours*q).toFixed(1)} h<br>${layers} Schichten · ${q} Stück<br>Material ${euro(mat.gram)}/g · Maschinenzeit ${euro(mat.hour)}/h<br>Materialkosten ${euro(materialCost*q)} · Maschinenkosten ${euro(machineCost*q)}<br>Grundpreis ${euro(3*q)}`;
  $('#layer').max=layers-1;$('#layer').disabled=false;$('#slicer-order').disabled=isExample;draw();
}
function loadMesh(buf,name){
  const parsed=parseSTL(buf);mesh=parsed;isExample=false;fileName=name;mode='3d';$('#layer').value=0;
  $('#file-info').textContent=name+' · '+mesh.max.map((x,i)=>(x-mesh.min[i]).toFixed(1)).join(' × ')+' mm';
  estimate();
}
function draw(){
  const c=$('#preview'),ctx=c.getContext('2d'),W=c.width,H=c.height;ctx.clearRect(0,0,W,H);
  if(!mesh){ctx.fillStyle='#72658e';ctx.font='20px sans-serif';ctx.fillText('STL-Vorschau',W/2-60,H/2);return}
  const {a,min,max}=mesh,center=min.map((x,i)=>(x+max[i])/2),scale=Math.min(W,H)*.65/Math.max(...max.map((x,i)=>x-min[i]));
  const project=(x,y,z)=>{
    x-=center[0];y-=center[1];z-=center[2];
    let u=x*Math.cos(angle)-y*Math.sin(angle),v=x*Math.sin(angle)+y*Math.cos(angle);
    return [W/2+u*scale,H/2+(v*Math.sin(tilt)-z*Math.cos(tilt))*scale,v*Math.cos(tilt)+z*Math.sin(tilt)];
  };
  if(mode==='layer'){
    const z=min[2]+(+$('#layer').value+.5)*(max[2]-min[2])/Math.max(1,current.layers);
    $('#layer-label').textContent=(+$('#layer').value+1)+' / '+current.layers;
    ctx.strokeStyle='#6542d6';ctx.lineWidth=2;ctx.beginPath();
    for(let i=0;i<a.length;i+=9){
      let pts=[];for(let j=0;j<3;j++){let k=i+j*3,l=i+((j+1)%3)*3;
        if((a[k+2]<=z&&a[l+2]>z)||(a[l+2]<=z&&a[k+2]>z)){
          let t=(z-a[k+2])/(a[l+2]-a[k+2]);pts.push([a[k]+t*(a[l]-a[k]),a[k+1]+t*(a[l+1]-a[k+1])]);
        }}
      if(pts.length===2){let sc=Math.min(W,H)*.75/Math.max(max[0]-min[0],max[1]-min[1]);ctx.moveTo(W/2+(pts[0][0]-center[0])*sc,H/2-(pts[0][1]-center[1])*sc);ctx.lineTo(W/2+(pts[1][0]-center[0])*sc,H/2-(pts[1][1]-center[1])*sc)}
    }ctx.stroke();return;
  }
  $('#layer-label').textContent=(+$('#layer').value+1)+' / '+(current?.layers||1);
  let faces=[],step=Math.max(1,Math.ceil(a.length/9/18000));
  for(let i=0;i<a.length;i+=9*step){
    const p=project(a[i],a[i+1],a[i+2]),q=project(a[i+3],a[i+4],a[i+5]),r=project(a[i+6],a[i+7],a[i+8]);
    let light=Math.max(0,Math.min(1,((q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]))/(scale*scale*12)));
    faces.push({p,q,r,z:(p[2]+q[2]+r[2])/3,light});
  }
  faces.sort((a,b)=>a.z-b.z);
  for(const f of faces){ctx.beginPath();ctx.moveTo(...f.p.slice(0,2));ctx.lineTo(...f.q.slice(0,2));ctx.lineTo(...f.r.slice(0,2));ctx.closePath();ctx.fillStyle='hsl(256 69% '+(43+f.light*28)+'%)';ctx.fill();ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=.6;ctx.stroke()}
}
$('#stl-file').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>8000000)throw Error('Datei maximal 8 MB.');loadMesh(await f.arrayBuffer(),f.name)}catch(err){toast(err.message)}};
for(const id of ['infill','support','qty','material']){const el=$('#'+id);el.addEventListener('input',estimate);el.addEventListener('change',estimate)}
$('#mode-3d').onclick=()=>{mode='3d';draw()};$('#mode-layer').onclick=()=>{mode='layer';draw()};
$('#layer').oninput=()=>{mode='layer';draw()};
let drag=null;$('#preview').onpointerdown=e=>{drag=[e.clientX,e.clientY];e.target.setPointerCapture(e.pointerId)};
$('#preview').onpointermove=e=>{if(!drag)return;angle+=(e.clientX-drag[0])*.012;tilt=Math.max(.1,Math.min(1.45,tilt+(e.clientY-drag[1])*.01));drag=[e.clientX,e.clientY];mode='3d';draw()};
$('#preview').onpointerup=$('#preview').onpointercancel=()=>{drag=null};
function render(){
  const q=$('#search').value.toLowerCase(),list=catalog.filter(p=>p.name.toLowerCase().includes(q));
  $('#catalog').innerHTML=list.map(p=>`<article class="product-card"><button type="button" class="product-image catalog-thumb" data-model="${esc(p.id)}" aria-label="${esc(p.name)} im Slicer öffnen" style="--tint:#e9e1fa">${p.image?`<img src="${esc(p.image)}" alt="">`:'<span>3D-Modell</span>'}</button><div class="product-info"><h3>${esc(p.name)}</h3><p>${esc(p.desc)}</p><button class="choose" data-model="${esc(p.id)}">Im Slicer öffnen ↗</button></div></article>`).join('');
  $('#catalog-empty').hidden=!!list.length;
  $('#admin-list').innerHTML='<h3>Katalog</h3>'+catalog.map(p=>`<div class="order-entry"><b>${esc(p.name)}</b> <button data-edit="${esc(p.id)}">Bearbeiten</button> <button data-delete="${esc(p.id)}">Löschen</button></div>`).join('');
  $('#count').textContent=cart.reduce((s,x)=>s+x.q,0);
}
async function persist(){await store({catalog,email});render()}
$('#admin-open').onclick=()=>{$('#admin').showModal();render()};
$('#search').oninput=render;
$('#admin-form').onsubmit=async e=>{
  e.preventDefault();const f=e.target,fd=new FormData(f),id=fd.get('id')||crypto.randomUUID(),old=catalog.find(p=>p.id===id);
  try{
    const im=fd.get('image'),st=fd.get('stl');
    if(im.size && (!['image/png','image/jpeg','image/webp'].includes(im.type)||im.size>3000000))throw Error('Bild maximal 3 MB, PNG/JPEG/WebP.');
    if(st.size>8000000)throw Error('STL maximal 8 MB.');
    if(st.size)parseSTL(await st.arrayBuffer());
    if(!st.size&&!old)throw Error('Bitte eine STL-Datei auswählen.');
    const p={id,name:String(fd.get('name')).trim(),desc:String(fd.get('desc')),image:im.size?await dataURL(im):old?.image||'',stl:st.size?await dataURL(st):old.stl};
    if(old)catalog=catalog.map(x=>x.id===id?p:x);else catalog.push(p);
    await persist();f.reset();$('#admin-status').textContent='Gespeichert.';
  }catch(err){$('#admin-status').textContent=err.message}
};
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.close){$('#'+b.dataset.close).close();return}
  if(b.dataset.model){try{let p=catalog.find(x=>x.id===b.dataset.model);loadMesh(decode(p.stl),p.name+'.stl');$('#slicer').scrollIntoView()}catch(err){toast(err.message)}}
  if(b.dataset.edit){const p=catalog.find(x=>x.id===b.dataset.edit),f=$('#admin-form');f.elements.id.value=p.id;f.elements.name.value=p.name;f.elements.desc.value=p.desc;f.scrollIntoView()}
  if(b.dataset.delete&&confirm('Modell löschen?')){catalog=catalog.filter(x=>x.id!==b.dataset.delete);await persist()}
  if(b.dataset.remove!==undefined){cart.splice(+b.dataset.remove,1);render();renderCart()}
});
$('#export').onclick=()=>download('catalog-data.js','window.LAYERLAB_CATALOG = '+JSON.stringify(catalog).replace(/</g,'\\u003c')+';','text/javascript');
$('#import').onchange=async e=>{try{const a=JSON.parse(await e.target.files[0].text());if(!Array.isArray(a))throw Error('Ungültiger Katalog');for(const p of a){if(!p.id||!p.name||!p.stl?.startsWith('data:'))throw Error('Ungültiger Eintrag');parseSTL(decode(p.stl));if(p.image&&!/^data:image\/(png|jpeg|webp);base64,/.test(p.image))throw Error('Ungültiges Bild')}catalog=a.map(p=>({...p,id:crypto.randomUUID()}));await persist();toast('Importiert')}catch(err){toast(err.message)}};
$('#slicer-order').onclick=()=>{if(current&&mesh){cart.push({...current,name:fileName});render();renderCart();$('#cart').showModal()}};
function renderCart(){
  $('#cart-body').innerHTML=cart.map((x,i)=>`<div class="order-entry"><b>${esc(x.name)}</b><p>${x.q} × ${esc(x.material)} · ${euro(x.price)}</p><button data-remove="${i}">Entfernen</button></div>`).join('')+
  (cart.length?`<div class="total">Gesamt <b>${euro(cart.reduce((s,x)=>s+x.price,0))}</b></div><button id="receipt" class="primary">Bestellanfrage herunterladen</button><p class="muted">Die Anfrage wird als Textdatei gespeichert. Es wird kein Druck gestartet.</p>`:'<p>Warenkorb leer.</p>');
  if(cart.length)$('#receipt').onclick=()=>download('LayerLab-Anfrage.txt',cart.map(x=>`${x.name} · ${x.q} × ${x.material} · ca. ${euro(x.price)}`).join('\n'),'text/plain');
}
$('#cart-open').onclick=()=>{renderCart();$('#cart').showModal()};
const layer=document.getElementById('layers');for(let i=0;i<17;i++){let p=document.createElementNS('http://www.w3.org/2000/svg','path');let y=110+i*8.6;p.setAttribute('d',`M66 ${y} L180 ${y+59} L294 ${y}`);layer.appendChild(p)}
(async()=>{try{await database();const saved=await read();catalog=Array.isArray(saved?.catalog)?saved.catalog:(window.LAYERLAB_CATALOG||[])}catch{catalog=window.LAYERLAB_CATALOG||[];toast('Lokaler Speicher nicht verfügbar.')}render();draw()})();

function startExample(){
  const v=[[0,0,0],[40,0,0],[40,40,0],[0,40,0],[0,0,40],[40,0,40],[40,40,40],[0,40,40]];
  const faces=[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];
  const tris=[];for(const [a,b,c,d] of faces)for(const i of [a,b,c,a,c,d])tris.push(...v[i]);
  mesh={a:Float32Array.from(tris),min:[0,0,0],max:[40,40,40],volume:64000,area:9600};
  $('#file-info').textContent='Beispielrechnung · Würfel 40 × 40 × 40 mm. STL laden für dein Modell.';
  estimate();
}
startExample();
