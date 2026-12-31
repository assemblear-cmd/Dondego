// Repairs a page whose stylesheet or script reached the browser empty.
//
// On 2026-12-31 a request made while Render was swapping one deploy for the
// next was answered with a 200, a year of `immutable` caching and no body. The
// browser kept that empty stylesheet and showed the site as bare text. Reloading
// does not help: an immutable file is never asked for again. Neither does
// deploying: the file's name comes from its contents, so the next build links to
// the same address.
//
// So the page looks for itself. A stylesheet of ours that was applied and holds
// no rules is fetched again past the browser's cache, which replaces the copy
// kept there, and the page reloads once. A script shows no such sign, only a
// size of zero in the browser's timings, which is not proof on its own; so a
// script counts only if the copy in the cache is empty too.
//
// A minute has to pass before the same tab may reload again, so a server that
// keeps answering with nothing cannot send a reader round in circles.
//
// It is inline and depends on no other script, because the file that arrives
// empty may be one of the site's own scripts.

/** When this tab last repaired itself, in milliseconds. */
export const ASSET_GUARD_KEY = 'asset-guard';

export const assetGuardInit = `(function(){
var busy=false;
function size(url,cache){return fetch(url,{cache:cache}).then(function(r){return r.ok?r.text():''}).then(function(t){return t.length})}
function check(){
if(busy)return;
try{
var ours=location.origin+'/_next/static/';
var sheets=[].filter.call(document.querySelectorAll('link[rel="stylesheet"]'),function(l){
return l.href.indexOf(ours)===0&&l.sheet&&l.sheet.cssRules.length===0
}).map(function(l){return size(l.href,'reload')});
var scripts=performance.getEntriesByType('resource').filter(function(e){
return e.name.indexOf(ours)===0&&/\\.js(\\?|$)/.test(e.name)&&e.decodedBodySize===0&&(e.responseStatus===200||e.responseStatus===undefined)
}).map(function(e){return size(e.name,'force-cache').then(function(n){return n?0:size(e.name,'reload')})});
if(!sheets.length&&!scripts.length)return;
busy=true;
Promise.all(sheets.concat(scripts)).then(function(sizes){
busy=false;
if(!sizes.some(Boolean)||Date.now()-Number(sessionStorage.getItem('${ASSET_GUARD_KEY}')||0)<60000)return;
sessionStorage.setItem('${ASSET_GUARD_KEY}',String(Date.now()));
location.reload()
}).catch(function(){busy=false})
}catch(e){}
}
document.addEventListener('DOMContentLoaded',check);
window.addEventListener('load',check);
})();`;
