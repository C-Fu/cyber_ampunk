const fs = require('fs');

function patchBundle(filePath) {
  let s = fs.readFileSync(filePath, 'utf8');

  // 1. Rm query-parameter driven
  const oldRm = 'const Rm="/maps/metro/",cB=2';
  const newRm = 'const Rm=(typeof location!=="undefined"&&new URLSearchParams(location.search).get("map")==="ampang")?"/maps/ampang/":"/maps/metro/",cB=2';
  if (s.includes(oldRm)) {
    s = s.replace(oldRm, newRm);
    console.log('Patched Rm in', filePath);
  }

  // 2. Dual button HTML
  const oldActions = '<div class="intro-actions">\n        <button type="button" class="intro-button" disabled>ENTER</button>\n      </div>';
  const newActions = '<div class="intro-actions">\n        <button type="button" class="intro-button intro-button--metro" data-world="metro" disabled>ENTER METRO</button>\n        <button type="button" class="intro-button intro-button--ampang" data-world="ampang" disabled>ENTER AMPANG</button>\n      </div>';
  if (s.includes(oldActions)) {
    s = s.replace(oldActions, newActions);
    console.log('Patched intro-actions in', filePath);
  }

  // 3. Query selector
  const oldBinding = 'const n=s.querySelector(".intro-button"),i=s.querySelector(".intro-kicker")';
  const newBinding = 'const btns=[...s.querySelectorAll(".intro-button")],n=btns[0],n2=btns[1],i=s.querySelector(".intro-kicker")';
  if (s.includes(oldBinding)) {
    s = s.replace(oldBinding, newBinding);
    console.log('Patched binding in', filePath);
  }

  // 4. Initial set
  const oldSet = 'So.set(n,{opacity:0,y:10})';
  const newSet = 'So.set(btns,{opacity:0,y:10})';
  if (s.includes(oldSet)) {
    s = s.replace(oldSet, newSet);
    console.log('Patched initial set in', filePath);
  }

  // 5. Timeline animation
  const oldAnim = '.to(n,{opacity:1,y:0,duration:.65,ease:"power2.out",onComplete:()=>{n.disabled=!1}}';
  const newAnim = '.to(btns,{opacity:1,y:0,duration:.65,ease:"power2.out",onComplete:()=>{btns.forEach(b=>b.disabled=!1)}}';
  if (s.includes(oldAnim)) {
    s = s.replace(oldAnim, newAnim);
    console.log('Patched timeline animation in', filePath);
  }

  // 6. Click handlers
  const oldA = 'function A(){h||n.disabled||(h=!0,window.removeEventListener("keydown",g,!0),n.disabled=!0,n.style.pointerEvents="none",(async()=>(await m(),await(r==null?void 0:r())))())}';
  const newA = 'function chooseWorld(w){if(h||n.disabled)return;h=!0;window.removeEventListener("keydown",g,!0);btns.forEach(b=>{b.disabled=!0;b.style.pointerEvents="none";});const cur=(new URLSearchParams(location.search).get("map")==="ampang")?"ampang":"metro";if(w!==cur){const u=new URL(location.href);u.searchParams.set("map",w);location.href=u.toString();return;} (async()=>(await m(),await(r==null?void 0:r())))(); } function A(){chooseWorld((new URLSearchParams(location.search).get("map")==="ampang")?"ampang":"metro");}';
  if (s.includes(oldA)) {
    s = s.replace(oldA, newA);
    console.log('Patched chooseWorld in', filePath);
  }

  // 7. Event listeners
  const oldListener = 'return n.addEventListener("click",A)';
  const newListener = 'return btns.forEach(b=>b.addEventListener("click",()=>chooseWorld(b.dataset.world))),n.addEventListener("click",A)';
  if (s.includes(oldListener)) {
    s = s.replace(oldListener, newListener);
    console.log('Patched listeners in', filePath);
  }

  fs.writeFileSync(filePath, s);
}

patchBundle('captures/live/assets/index-BF0aHqAk.js');
if (fs.existsSync('mods/ampang/overlay/assets/index-BF0aHqAk.js')) {
  patchBundle('mods/ampang/overlay/assets/index-BF0aHqAk.js');
}
console.log('ALL PATCHES APPLIED SUCCESSFULLY!');
