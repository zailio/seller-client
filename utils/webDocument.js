// Builds the HTML page for user-written HTML / CSS / JS (admin app loaders, seller
// product web views). Every copy builds the exact same document so previews match what
// customers see:
//   client/lib/webDocument.js            (this file — the source)
//   zailio-seller/utils/webDocument.js   (seller web preview)
//   aajteq/lib/widgets/web_document.dart (customer app)
//   sellers/lib/widgets/web_document.dart (seller app preview)
// The runtime scripts below (PASSIVE, BRIDGE, SOUND, ENFORCE) are copied verbatim.
//
// fit: 'screen'  → fills the frame, no scrolling (full-page loaders)
//      'content' → grows with its content; reports its height to the host
//                  (iframe parent via postMessage, Flutter via the WVBridge channel)
// theme: 'light' | 'dark' → <html data-theme>, color-scheme and the --wv-* tokens, so
//        sellers can match the site / app with var(--wv-fg) or [data-theme="dark"].
//        The host can switch it live: postMessage({ wv: 'theme', value }) / __wvTheme(value).
// sound (content mode): every <video>/<audio> and Web Audio context stays muted until the
//        host turns sound on — postMessage({ wv: 'sound', value: true|false }) / __wvSound(v).
//        The page answers { wv: 'sound', value: 'on' | 'off' | 'blocked' }; 'blocked' means the
//        browser wants a tap inside the page (iOS), and the next tap there starts the sound.
//        Seller scripts can listen for the 'wvsound' event (event.detail.on).

export const WEB_VIEW_MAX_HEIGHT = 5000;

const BASE = {
  screen: 'html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:transparent;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}',
  // overflow-x:clip (not hidden): hidden turns html/body into scroll containers, and on iOS
  // a scroll container inside the frame swallows the swipe, so the product page can't scroll.
  content: 'html,body{margin:0;padding:0;background:transparent;overflow-x:clip;overscroll-behavior:auto;-webkit-tap-highlight-color:transparent}'
    + 'body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:14px;line-height:1.5;color:var(--wv-fg)}'
    + '#wv-root{display:flow-root}img,video,iframe{max-width:100%}img,video{height:auto}a{color:var(--wv-accent)}',
};

const TOKENS = ':root{color-scheme:light;--wv-fg:#14141a;--wv-muted:#6b6b78;--wv-accent:#2f5fe0;--wv-surface:#ffffff;--wv-border:#e6e9ef}'
  + ':root[data-theme="dark"]{color-scheme:dark;--wv-fg:#f5f5f7;--wv-muted:#8e8e9a;--wv-accent:#5574f5;--wv-surface:#15151b;--wv-border:#2a2a32}';

// Runs before the author's JS: reports height, applies the theme, relays sound on/off.
const BRIDGE = `(function(){var d=document.documentElement,last=-1;
window.__wvPost=function(m){if(window.WVBridge)WVBridge.postMessage(JSON.stringify(m));else if(parent!==window)parent.postMessage(m,'*')};
window.__wvTheme=function(t){d.setAttribute('data-theme',t==='dark'?'dark':'light')};
addEventListener('message',function(e){var m=e.data;if(!m)return;if(m.wv==='theme')__wvTheme(m.value);else if(m.wv==='sound'&&window.__wvSound)__wvSound(m.value)});
function send(){var r=document.getElementById('wv-root');if(!r)return;var h=Math.min(${WEB_VIEW_MAX_HEIGHT},Math.ceil(r.getBoundingClientRect().height));
if(h===last)return;last=h;__wvPost({wv:'height',value:h})}
addEventListener('load',send);addEventListener('DOMContentLoaded',function(){send();
if(window.ResizeObserver)new ResizeObserver(send).observe(document.getElementById('wv-root'));else setInterval(send,500)})})();`;

// Runs before the author's JS: no sound until the buyer turns it on. <video>/<audio> (in the
// page or made with new Audio()) are kept muted and Web Audio contexts suspended; __wvSound(true)
// unmutes and resumes them. Muted autoplay still works, so videos play silently until then.
const SOUND = `(function(){var on=false,ctxs=[],seen=[],retry=null,M=/^(VIDEO|AUDIO)$/,mp=HTMLMediaElement.prototype,play=mp.play;
function media(n){return n&&n.tagName&&M.test(n.tagName)}
function guard(el){if(!on&&!el.muted)el.muted=true}
function all(f){var l=[].slice.call(document.querySelectorAll('video,audio'));seen.forEach(function(el){if(l.indexOf(el)<0)l.push(el)});l.forEach(f)}
mp.play=function(){if(seen.indexOf(this)<0)seen.push(this);guard(this);return play.apply(this,arguments)};
['play','playing','volumechange','loadedmetadata'].forEach(function(t){document.addEventListener(t,function(e){if(media(e.target))guard(e.target)},true)});
new MutationObserver(function(){if(!on)all(guard)}).observe(document.documentElement,{childList:true,subtree:true});
['AudioContext','webkitAudioContext'].forEach(function(n){var A=window[n];if(!A)return;
function W(o){var c=o===undefined?new A():new A(o);ctxs.push(c);function hush(){if(!on&&c.state==='running')c.suspend()}hush();if(c.addEventListener)c.addEventListener('statechange',hush);return c}
W.prototype=A.prototype;window[n]=W});
function report(v){if(window.__wvPost)__wvPost({wv:'sound',value:v})}
window.__wvSound=function(v){on=v===true||v==='on';var blocked=false,jobs=[];
all(function(el){var was=!el.paused;el.muted=!on;if(on&&(was||el.autoplay)){var p=play.call(el);if(p&&p.catch)jobs.push(p.catch(function(){blocked=true}))}});
ctxs.forEach(function(c){try{var p=on?c.resume():c.suspend();if(on&&p&&p.then)jobs.push(p.then(function(){if(c.state!=='running')blocked=true},function(){blocked=true}))}catch(e){}});
try{dispatchEvent(new CustomEvent('wvsound',{detail:{on:on}}))}catch(e){}
var wait=new Promise(function(r){setTimeout(function(){blocked=blocked||jobs.length>0&&!done;r()},700)}),done=false;
Promise.race([Promise.all(jobs).then(function(){done=true}),wait]).then(function(){if(on&&blocked){report('blocked');if(!retry){retry=function(){document.removeEventListener('pointerdown',retry,true);retry=null;if(on)__wvSound(true)};document.addEventListener('pointerdown',retry,true)}}else report(on?'on':'off')})};
window.wvSound={get on(){return on}}})();`;

// After the author's CSS (content mode only): the frame is as tall as its content and the
// product page scrolls it, so the author can't lock the page height or block touch scrolling.
const ENFORCE = 'html,body{height:auto!important;min-height:0!important;max-height:none!important;overflow-x:clip!important;overflow-y:visible!important}'
  + '*{touch-action:auto!important}';

// Runs before the author's JS (content mode only): touch / wheel listeners are always passive,
// so an author script calling preventDefault() can never stop the page from scrolling.
const PASSIVE = `(function(){var add=EventTarget.prototype.addEventListener,T={touchstart:1,touchmove:1,wheel:1,mousewheel:1};
EventTarget.prototype.addEventListener=function(type,fn,opt){if(T[type]){opt=typeof opt==='object'&&opt?Object.assign({},opt,{passive:true}):{capture:!!opt,passive:true}}return add.call(this,type,fn,opt)}})();`;

const escapeTag = (code, tag) => String(code || '').replace(new RegExp(`</${tag}`, 'gi'), `<\\/${tag}`);

export function webDocument({ html = '', css = '', js = '' }, { fit = 'screen', theme = 'light' } = {}) {
  const content = fit === 'content';
  return `<!doctype html>
<html data-theme="${theme === 'dark' ? 'dark' : 'light'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>${content ? TOKENS : ''}${BASE[content ? 'content' : 'screen']}</style>
<style>${escapeTag(css, 'style')}</style>
${content ? `<style>${ENFORCE}</style><script>${PASSIVE}${BRIDGE}${SOUND}</script>` : ''}
</head>
<body>
${content ? `<div id="wv-root">${html}</div>` : html}
<script>${escapeTag(js, 'script')}</script>
</body>
</html>`;
}

// The runtime pieces, verbatim, for the other copies (aajteq / sellers web_document.dart are
// generated from these: node -e "import('./lib/webDocument.js').then(m=>console.log(JSON.stringify(m.WEB_RUNTIME)))").
export const WEB_RUNTIME = { contentBase: BASE.content, screenBase: BASE.screen, enforce: ENFORCE, passive: PASSIVE, bridge: BRIDGE, sound: SOUND };
