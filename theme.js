document.getElementById('theme-toggle').addEventListener('click',()=>{
  const root=document.documentElement;
  root.dataset.theme=root.dataset.theme==='dark'?'light':'dark';
  try{localStorage.setItem('layerlab-theme',root.dataset.theme)}catch(e){}
});
