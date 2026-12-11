// Esporta la galleria GIF come UN SOLO file .html autonomo: le GIF sono incorporate
// (base64), quindi si apre con doppio clic, offline, e si può inoltrare.
// Stesso mosaico della pagina /galleria: colonne senza spazi (5→2) + schermo intero.
//
// Con password: GIF, nomi e titolo sono cifrati AES-256-GCM con chiave derivata dalla
// password (PBKDF2-SHA256). Il file mostra solo la richiesta password; senza quella
// il contenuto non è leggibile nemmeno aprendo il sorgente.

const PBKDF2_ITER = 250000
const te = new TextEncoder()

const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const toB64 = (data) => new Promise((resolve, reject) => {
  const fr = new FileReader()
  fr.onload = () => resolve(String(fr.result).split(',')[1] || '')
  fr.onerror = () => reject(fr.error)
  fr.readAsDataURL(data instanceof Blob ? data : new Blob([data]))
})

async function deriveKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', te.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITER, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt'],
  )
}

async function encrypt(key, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes)
  return `${await toB64(iv)}.${await toB64(ct)}`
}

const STYLE = `
*{box-sizing:border-box}html,body{margin:0;background:#000;color:#e8e9ec;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
#m{display:flex;align-items:flex-start}.c{flex:1 1 0;min-width:0;display:flex;flex-direction:column}
.c img{width:100%;display:block;cursor:zoom-in;background:#111}
#lb{position:fixed;inset:0;background:rgba(0,0,0,.92);display:none;flex-direction:column;align-items:center;justify-content:center;cursor:zoom-out;z-index:9}
#lb.on{display:flex}#lb img{max-width:92vw;max-height:84vh;object-fit:contain;cursor:default}
#lbt{margin-top:14px;font-size:13px;color:#d4d6db;display:flex;gap:14px}#lbt i{font-style:normal;color:#8b8f98}
.n{position:absolute;top:50%;transform:translateY(-50%);width:44px;height:44px;border:0;border-radius:50%;background:rgba(255,255,255,.1);color:#fff;font-size:28px;line-height:1;cursor:pointer}
.n:hover,#fs:hover,#x:hover{background:rgba(255,255,255,.2)}#p{left:18px}#nx{right:18px}
#fs,#x{position:absolute;top:18px;width:36px;height:36px;border:0;border-radius:50%;background:rgba(255,255,255,.1);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:15px}
#fs{right:62px}#x{right:18px}
#lb.full{background:#000}#lb.full img{width:100vw;height:100vh;max-width:none;max-height:none}#lb.full #lbt{display:none}
#lb.full .n,#lb.full #fs,#lb.full #x{opacity:0;transition:opacity .2s;background:rgba(0,0,0,.45)}#lb.full:hover .n,#lb.full:hover #fs,#lb.full:hover #x{opacity:1}
#lock{position:fixed;inset:0;display:flex;align-items:center;justify-content:center}
#lock form{display:flex;flex-direction:column;gap:12px;width:280px;text-align:center}
#lock h1{font-size:17px;font-weight:600;margin:0 0 4px}
#lock input{padding:11px 13px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:#15171b;color:#fff;font-size:15px;outline:none}
#lock input:focus{border-color:rgba(255,255,255,.45)}
#lock button{padding:11px;border-radius:10px;border:0;background:#fff;color:#000;font-size:14px;font-weight:600;cursor:pointer}
#lock button:disabled{opacity:.5;cursor:default}#err{color:#ff7b7b;font-size:13px;min-height:16px}
`

// Mosaico + lightbox; init(items) riceve gli <img> già pronti
const VIEWER = `
function init(items){
var m=document.getElementById('m'),cols=0;
function cf(w){return w>=1600?5:w>=1200?4:w>=800?3:2}
function layout(){var n=cf(window.innerWidth);if(n===cols)return;cols=n;m.innerHTML='';var cs=[],h=[];
for(var i=0;i<n;i++){var d=document.createElement('div');d.className='c';m.appendChild(d);cs.push(d);h.push(0)}
items.forEach(function(im){var k=0;for(var j=1;j<n;j++)if(h[j]<h[k])k=j;cs[k].appendChild(im);h[k]+=parseFloat(im.dataset.r)||.75})}
layout();window.addEventListener('resize',layout);
var lb=document.getElementById('lb'),li=lb.querySelector('img'),lt=document.getElementById('lbn'),lx=document.getElementById('lbi'),cur=-1;
function show(i){cur=i;var im=items[i];li.src=im.src;lt.textContent=im.alt;lx.textContent=(i+1)+' / '+items.length;
document.getElementById('p').style.display=i>0?'':'none';document.getElementById('nx').style.display=i<items.length-1?'':'none';lb.classList.add('on')}
function fsEl(){return document.fullscreenElement||document.webkitFullscreenElement}
function setFull(v){lb.classList.toggle('full',v)}
function toggleFull(){if(fsEl()){(document.exitFullscreen||document.webkitExitFullscreen).call(document);return}
var r=lb.requestFullscreen||lb.webkitRequestFullscreen;if(r)Promise.resolve(r.call(lb)).catch(function(){setFull(!lb.classList.contains('full'))});else setFull(!lb.classList.contains('full'))}
document.addEventListener('fullscreenchange',function(){setFull(!!fsEl())});document.addEventListener('webkitfullscreenchange',function(){setFull(!!fsEl())});
function close(){if(fsEl())(document.exitFullscreen||document.webkitExitFullscreen).call(document);setFull(false);lb.classList.remove('on');li.removeAttribute('src');cur=-1}
items.forEach(function(im,i){im.addEventListener('click',function(){show(i)})});
lb.addEventListener('click',close);li.addEventListener('click',function(e){e.stopPropagation()});li.addEventListener('dblclick',toggleFull);
document.getElementById('fs').addEventListener('click',function(e){e.stopPropagation();toggleFull()});
document.getElementById('x').addEventListener('click',function(e){e.stopPropagation();close()});
document.getElementById('p').addEventListener('click',function(e){e.stopPropagation();show(cur-1)});
document.getElementById('nx').addEventListener('click',function(e){e.stopPropagation();show(cur+1)});
document.addEventListener('keydown',function(e){if(cur<0)return;if(e.key==='Escape'){if(!fsEl())close()}else if(e.key==='f'||e.key==='F')toggleFull();
else if(e.key==='ArrowRight'&&cur<items.length-1)show(cur+1);else if(e.key==='ArrowLeft'&&cur>0)show(cur-1)});
}
`

const OPEN_SCRIPT = `init([].slice.call(document.querySelectorAll('#src img')));`

// Sblocco: la password si verifica SOLO sui metadati (piccoli). Se sono giusti la galleria
// compare subito con le caselle già dimensionate, e le GIF si decifrano UNA ALLA VOLTA,
// liberando il testo cifrato man mano: così anche file da centinaia di MB non esauriscono
// la memoria. Un errore su una GIF non viene più scambiato per "password errata".
const LOCKED_SCRIPT = `
(function(){
function b64(s){var bin=atob(s),n=bin.length,u=new Uint8Array(n);for(var i=0;i<n;i++)u[i]=bin.charCodeAt(i);return u}
function b64big(s){return fetch('data:application/octet-stream;base64,'+s).then(function(r){return r.arrayBuffer()}).catch(function(){return b64(s)})}
var f=document.querySelector('#lock form'),inp=f.querySelector('input'),btn=f.querySelector('button'),err=document.getElementById('err');
inp.focus();
f.addEventListener('submit',function(e){e.preventDefault();
if(!window.crypto||!crypto.subtle){err.textContent='Questo browser non può aprire file protetti: prova con Chrome.';return}
btn.disabled=true;btn.textContent='Sblocco…';err.textContent='';
var salt=b64(document.getElementById('salt').textContent.trim()),key;
crypto.subtle.importKey('raw',new TextEncoder().encode(inp.value),'PBKDF2',false,['deriveKey']).then(function(base){
return crypto.subtle.deriveKey({name:'PBKDF2',salt:salt,iterations:${PBKDF2_ITER},hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['decrypt'])
}).then(function(k){key=k;var p=document.getElementById('meta').textContent.trim().split('.');
return crypto.subtle.decrypt({name:'AES-GCM',iv:b64(p[0])},key,b64(p[1]))
}).then(function(buf){
var meta=JSON.parse(new TextDecoder().decode(buf));
document.title=meta.title;document.getElementById('lock').remove();
var items=meta.items.map(function(it){var im=document.createElement('img');im.alt=it.n;im.dataset.r=it.r;
im.style.aspectRatio='1 / '+it.r;return im});
init(items);
var i=0;(function next(){if(i>=items.length)return;var idx=i++,node=document.getElementById('g'+idx);
var p=node.textContent.trim().split('.');node.textContent='';node.remove();
b64big(p[1]).then(function(ct){return crypto.subtle.decrypt({name:'AES-GCM',iv:b64(p[0])},key,ct)})
.then(function(b){items[idx].src=URL.createObjectURL(new Blob([b],{type:'image/gif'}));items[idx].style.aspectRatio=''})
.catch(function(e){console.error('GIF '+idx,e);items[idx].alt='⚠ '+items[idx].alt})
.then(function(){setTimeout(next,0)})})();
},function(e){btn.disabled=false;btn.textContent='Apri';
err.textContent=(e&&e.name==='OperationError')?'Password errata':'Errore di apertura: '+((e&&(e.name+' '+e.message))||e);inp.select()})
});
})();
`

const LIGHTBOX = `<div id="lb"><img alt=""><div id="lbt"><span id="lbn"></span><i id="lbi"></i></div>`
  + `<button class="n" id="p" aria-label="Precedente">‹</button><button class="n" id="nx" aria-label="Successiva">›</button>`
  + `<button id="fs" title="Schermo intero al 100% (F)" aria-label="Schermo intero"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6"/></svg></button>`
  + `<button id="x" aria-label="Chiudi">✕</button></div>`

const ratioOf = (f) => {
  const w = f.imageMediaMetadata?.width, h = f.imageMediaMetadata?.height
  return (w && h ? h / w : 0.75).toFixed(4)
}
const labelOf = (f) => f.name.replace(/\.gif$/i, '')

/**
 * @param {string} title
 * @param {Array<{file, blob}>} entries  in ordine
 * @param {{password?: string, onProgress?: (done:number,total:number)=>void}} opts
 * @returns {Promise<Blob>} text/html
 */
export async function buildGalleryHtml(title, entries, { password, onProgress } = {}) {
  const head = `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
  const total = entries.length

  if (!password) {
    const parts = [head, `<title>${esc(title)}</title><style>${STYLE}</style></head><body><div id="m"></div><div id="src" hidden>`]
    for (let i = 0; i < total; i++) {
      const { file, blob } = entries[i]
      parts.push(`<img alt="${esc(labelOf(file))}" data-r="${ratioOf(file)}" decoding="async" src="data:image/gif;base64,${await toB64(blob)}">`)
      onProgress?.(i + 1, total)
    }
    parts.push(`</div>${LIGHTBOX}<script>${VIEWER}${OPEN_SCRIPT}</script></body></html>`)
    return new Blob(parts, { type: 'text/html' })
  }

  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await deriveKey(password, salt)
  const meta = { title, items: entries.map(({ file }) => ({ n: labelOf(file), r: ratioOf(file) })) }
  const parts = [
    head,
    `<title>Galleria protetta</title><style>${STYLE}</style></head><body>`,
    `<div id="lock"><form autocomplete="off"><h1>🔒 Galleria protetta</h1>`,
    `<input type="password" placeholder="Password" autofocus autocapitalize="off" autocorrect="off" spellcheck="false"><button type="submit">Apri</button><div id="err"></div></form></div>`,
    `<div id="m"></div>${LIGHTBOX}`,
    `<script type="text/plain" id="salt">${await toB64(salt)}</script>`,
    `<script type="text/plain" id="meta">${await encrypt(key, te.encode(JSON.stringify(meta)))}</script>`,
  ]
  for (let i = 0; i < total; i++) {
    const bytes = await entries[i].blob.arrayBuffer()
    parts.push(`<script type="text/plain" id="g${i}">${await encrypt(key, bytes)}</script>`)
    onProgress?.(i + 1, total)
  }
  parts.push(`<script>${VIEWER}${LOCKED_SCRIPT}</script></body></html>`)
  return new Blob(parts, { type: 'text/html' })
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
