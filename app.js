(() => {
"use strict";
const $=id=>document.getElementById(id), audio=$("audio");
const ROOTS=["https://de1.api.radio-browser.info/json","https://fr1.api.radio-browser.info/json","https://nl1.api.radio-browser.info/json","https://all.api.radio-browser.info/json"];
const state={all:[],special:[],visible:[],current:null,genre:"",favorites:new Set(),favoritesOnly:false,page:0,pageSize:40,controller:null,loading:false};
try{state.favorites=new Set(JSON.parse(localStorage.getItem("neradio-favorites")||"[]"))}catch(e){}
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const tags=s=>String(s.tags||"").split(",").map(x=>x.trim()).filter(Boolean);
const blocked=/news|talk|speech|politic|religio|church|worship|kids|sport|weather|traffic|новост|полит|религ|детск|спорт|погод/i;
function toast(msg){const n=$("toast");n.textContent=msg;n.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>n.classList.remove("show"),3000)}
async function api(path,signal){
 const attempts=ROOTS.map(async root=>{const c=new AbortController(),t=setTimeout(()=>c.abort(),6500),abort=()=>c.abort();signal?.addEventListener("abort",abort,{once:true});try{const r=await fetch(root+path,{signal:c.signal,headers:{Accept:"application/json"}});if(!r.ok)throw Error("HTTP "+r.status);const data=await r.json();if(data==null)throw Error("empty");return data}finally{clearTimeout(t);signal?.removeEventListener("abort",abort)}});
 try{return await Promise.any(attempts)}catch(e){if(signal?.aborted)throw new DOMException("Aborted","AbortError");throw Error("Каталог Radio Browser сейчас недоступен")}
}
function music(s){return !blocked.test([s.name,s.tags,s.language].join(" "))}
function filtered(){
 let a=state.genre==="kino"?state.special.slice():state.all.filter(music);
 if(state.genre&&state.genre!=="kino"){const g=state.genre.toLowerCase(),aliases=g==="dnb"?["dnb","drum and bass","drum & bass"]:g==="liquid funk"?["liquid funk","liquid dnb"]: [g];a=a.filter(s=>aliases.some(x=>String(s.tags||"").toLowerCase().includes(x)))}
 const q=$("searchInput").value.trim().toLowerCase();if(q)a=a.filter(s=>[s.name,s.country,s.state,s.tags,s.language].join(" ").toLowerCase().includes(q));
 if(state.favoritesOnly)a=a.filter(s=>state.favorites.has(s.stationuuid));
 return a
}
function card(s){const fav=state.favorites.has(s.stationuuid),sel=state.current?.stationuuid===s.stationuuid;return '<article class="station '+(sel?"selected":"")+'" data-id="'+esc(s.stationuuid)+'" tabindex="0" role="button" aria-pressed="'+sel+'"><div class="station-logo">'+(s.favicon?'<img loading="lazy" src="'+esc(s.favicon)+'" alt="" onerror="this.remove()">':'н')+'</div><div class="station-copy"><h3>'+esc(s.name||"Без названия")+'</h3><p>'+esc([s.country,s.state].filter(Boolean).join(" · ")||"Интернет-радио")+'</p><small>'+esc(tags(s).slice(0,2).join(" · ")||s.codec||"Прямой эфир")+'</small></div><button class="station-fav '+(fav?"active":"")+'" data-fav="'+esc(s.stationuuid)+'" aria-label="Избранное">'+(fav?"♥":"♡")+'</button></article>'}
function render(){
 const a=filtered();state.visible=a;const part=a.slice(0,(state.page+1)*state.pageSize);
 $("stationGrid").innerHTML=part.length?part.map(card).join(""):'<div class="empty"><strong>'+(state.favoritesOnly?"В избранном пока пусто":"Станции не найдены")+'</strong><span>Измени фильтр или выбери другую страну.</span></div>';
 $("resultCount").textContent=a.length.toLocaleString("ru-RU")+" станций";$("loadMore").hidden=part.length>=a.length;
 $("favoritesBtn").classList.toggle("active",state.favoritesOnly);
 $("genres").querySelectorAll("[data-genre]").forEach(b=>b.classList.toggle("active",b.dataset.genre===state.genre))
}
function saveFav(){try{localStorage.setItem("neradio-favorites",JSON.stringify([...state.favorites]))}catch(e){}}
function fav(id){state.favorites.has(id)?state.favorites.delete(id):state.favorites.add(id);saveFav();render();if(state.current?.stationuuid===id)syncFav()}
function syncFav(){const on=state.favorites.has(state.current.stationuuid);$("playerFav").textContent=on?"♥":"♡";$("playerFav").classList.toggle("active",on)}
function selectPlayer(s){state.current=s;$("playerName").textContent=s.name||"Без названия";$("playerSub").textContent="Название трека может не передаваться станцией";$("playerCountry").textContent=s.country||"LIVE RADIO";$("playerQuality").textContent=s.bitrate?s.bitrate+" kbps":(s.codec||"LIVE");$("miniName").textContent=s.name||"Радио";$("miniSub").textContent=s.country||"Прямой эфир";$("playBtn").disabled=$("miniPlay").disabled=$("playerFav").disabled=false;$("cover").innerHTML=s.favicon?'<img src="'+esc(s.favicon)+'" alt="" onerror="this.remove()">':'<span>н</span><small>НЕРАДИО</small>';syncFav();render()}
async function play(s){selectPlayer(s);const url=s.url_resolved||s.url;if(!url){toast("У станции нет адреса потока");return}audio.pause();audio.src=url;audio.load();$("playStatus").textContent="ПОДКЛЮЧАЕМСЯ";try{await audio.play()}catch(e){$("playStatus").textContent="ПОТОК НЕДОСТУПЕН";toast("Не удалось запустить поток. Попробуй другую станцию.")}}
function toggle(){if(!state.current)return;if(audio.paused)audio.play().catch(()=>toast("Браузер не смог запустить поток"));else audio.pause()}
async function load(){
 state.controller?.abort();const c=new AbortController();state.controller=c;state.loading=true;state.page=0;$("stationGrid").innerHTML='<div class="loading"><span class="spinner"></span>Ищем станции…</div>';$("resultCount").textContent="Загружаем…";
 const country=$("countrySelect").value;const p=new URLSearchParams({limit:"500",order:"clickcount",reverse:"true",hidebroken:"true"});if(country)p.set("countrycode",country);
 try{let data=await api("/stations/search?"+p,c.signal);if(c.signal.aborted)return;state.all=Array.isArray(data)?data.filter(s=>s.stationuuid):[];
 if(country==="RU"&&!state.all.length){$("countrySelect").value="";const world=await api("/stations/search?limit=500&order=clickcount&reverse=true&hidebroken=true",c.signal);if(c.signal.aborted)return;state.all=Array.isArray(world)?world.filter(s=>s.stationuuid):[];toast("В России станции не найдены — показан весь мир")}
 state.loading=false;render()
 }catch(e){if(e.name==="AbortError")return;state.loading=false;$("stationGrid").innerHTML='<div class="empty"><strong>Не удалось загрузить каталог</strong><span>Серверы радиокаталога не ответили. Проверь соединение и повтори попытку.</span><button id="retry">Повторить загрузку</button></div>';$("resultCount").textContent="Нет соединения";$("retry").addEventListener("click",load)}
}
async function loadKino(){const terms=["Кино","Виктор Цой","Цой","Kino Tsoi"];const data=await Promise.all(terms.map(q=>api("/stations/search?"+new URLSearchParams({name:q,limit:"30",order:"clickcount",reverse:"true",hidebroken:"true"})).catch(()=>[])));const map=new Map();data.flat().forEach(s=>{if(s.stationuuid&&/кино|цой|kino|tsoi|viktor/i.test([s.name,s.tags].join(" ")))map.set(s.stationuuid,s)});state.special=[...map.values()];if(state.genre==="kino")render()}
$("stationGrid").addEventListener("click",e=>{const f=e.target.closest("[data-fav]");if(f){e.stopPropagation();fav(f.dataset.fav);return}const el=e.target.closest("[data-id]");if(el){const s=state.visible.find(x=>x.stationuuid===el.dataset.id)||state.all.find(x=>x.stationuuid===el.dataset.id)||state.special.find(x=>x.stationuuid===el.dataset.id);if(s)play(s)}});
$("stationGrid").addEventListener("keydown",e=>{if((e.key==="Enter"||e.key===" ")&&e.target.matches("[data-id]")){e.preventDefault();e.target.click()}});
$("genres").addEventListener("click",e=>{const b=e.target.closest("[data-genre]");if(!b)return;state.genre=b.dataset.genre;state.favoritesOnly=false;if(state.genre==="kino"){if(!state.special.length){$("stationGrid").innerHTML='<div class="loading"><span class="spinner"></span>Ищем станции…</div>';loadKino().then(render)}else render()}else render()});
$("countrySelect").addEventListener("change",load);
$("searchInput").addEventListener("input",()=>{state.page=0;render()});
$("clearSearch").addEventListener("click",()=>{$("searchInput").value="";render()});
$("favoritesBtn").addEventListener("click",()=>{state.favoritesOnly=!state.favoritesOnly;render()});
$("playerFav").addEventListener("click",()=>{if(state.current)fav(state.current.stationuuid)});
$("playBtn").addEventListener("click",toggle);$("miniPlay").addEventListener("click",toggle);
$("loadMore").addEventListener("click",()=>{state.page++;render()});
$("refreshBtn").addEventListener("click",load);
$("themeBtn").addEventListener("click",()=>{document.body.classList.toggle("light");try{localStorage.setItem("neradio-theme",document.body.classList.contains("light")?"light":"dark")}catch(e){}});
audio.addEventListener("play",()=>{$("playBtn").textContent=$("miniPlay").textContent="Ⅱ";$("playStatus").textContent="СЕЙЧАС В ЭФИРЕ";$("playerCard").classList.add("playing")});
audio.addEventListener("pause",()=>{$("playBtn").textContent=$("miniPlay").textContent="▶";$("playerCard").classList.remove("playing");if(state.current)$("playStatus").textContent="ПАУЗА"});
audio.addEventListener("error",()=>{if(state.current){$("playStatus").textContent="ОШИБКА ПОТОКА";toast("Поток станции недоступен — выбери другую") }});
try{if(localStorage.getItem("neradio-theme")==="light")document.body.classList.add("light")}catch(e){}
const tg=window.Telegram?.WebApp;if(tg){tg.ready();tg.expand()}
load();
})();
