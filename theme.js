const root=document.documentElement;
const palette={Blau:'#1d5fa8',Violett:'#7041c8',Grün:'#18794e',Orange:'#b65313',Pink:'#b52a71',Türkis:'#087a83'};
function rgb(h){return [1,3,5].map(i=>parseInt(h.slice(i,i+2),16))}
function mix(a,b,t){return '#'+rgb(a).map((v,i)=>Math.round(v*(1-t)+rgb(b)[i]*t).toString(16).padStart(2,'0')).join('')}
function lum(h){return rgb(h).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0)}
function contrast(a,b){const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
let color='#1d5fa8';
try{const saved=localStorage.getItem('layerlab-accent');if(/^#[0-9a-f]{6}$/i.test(saved||''))color=saved}catch{}
function applyColor(){
 const dark=root.dataset.theme==='dark',bg=dark?'#12171a':'#e9ecee',target=dark?'#ffffff':'#000000';
 let accent=color;for(let t=0;contrast(accent,bg)<4.5&&t<1;t+=.05)accent=mix(color,target,t);
 root.style.setProperty('--accent',accent);
 root.style.setProperty('--accent-soft',mix(dark?'#1c2327':'#ffffff',color,dark?.25:.12));
 root.style.setProperty('--purple-dark',accent);
 root.style.setProperty('--accent-ink',contrast(accent,'#ffffff')>=contrast(accent,'#12171a')?'#ffffff':'#12171a');
 root.style.setProperty('--hero-color',color);
}
const toggle=document.getElementById('theme-toggle');
toggle.addEventListener('click',()=>{
 root.dataset.theme=root.dataset.theme==='dark'?'light':'dark';
 try{localStorage.setItem('layerlab-theme',root.dataset.theme)}catch{}
 applyColor();
});
const picker=document.createElement('details');picker.className='color-picker';
picker.innerHTML='<summary>Farben</summary><div class="color-panel"><strong>Akzentfarbe</strong><div class="color-options"></div><label>Eigene Farbe <input type="color" aria-label="Eigene Akzentfarbe"></label></div>';
toggle.after(picker);
const options=picker.querySelector('.color-options'),custom=picker.querySelector('input');
function choose(v){color=v;custom.value=v;applyColor();try{localStorage.setItem('layerlab-accent',v)}catch{}options.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.color===v)))}
for(const [name,value] of Object.entries(palette)){
 const b=document.createElement('button');b.type='button';b.title=name;b.setAttribute('aria-label',name);b.dataset.color=value;b.style.background=value;b.onclick=()=>choose(value);options.append(b);
}
custom.oninput=()=>choose(custom.value);
choose(color);
document.addEventListener('click',e=>{if(!picker.contains(e.target))picker.open=false});
