(() => {
"use strict";
const $=id=>document.getElementById(id),audio=$("audio");
const ROOTS=["https://de1.api.radio-browser.info/json","https://fr1.api.radio-browser.info/json","https://nl1.api.radio-browser.info/json","https://all.api.radio-browser.info/json"];
const state={stations:[],countries:[],visible:[],current:null,genre:"",network:"",favorites:new Set(),favoritesOnly:false,page:0,pageSize:48,controller:null,request:0};
try{state.favorites=new Set(JSON.parse(localStorage.getItem("neradio-favorites")||"[]"))}catch(e){}
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const splitTags=s=>String(s.tags||"").split(",").map(x=>x.trim()).filter(Boolean);
const unwanted=/news|talk|speech|politic|religio|church|worship|kids|children|sport|weather|traffic|shopping|новост|полит|религ|детск|спорт|погод|трафик/i;
let searchTimer;
function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove("show"),3100)}
async function api(path,signal){
 const controllers=[];
 const jobs=ROOTS.map(async root=>{const c=new AbortController();controllers.push(c);const timeout=setTimeout(()=>c.abort(),7000);const stop=()=>c.abort();signal?.addEventListener("abort",stop,{once:true});try{const response=await fetch(root+path,{signal:c.signal,headers:{Accept:"application/json"}});if(!response.ok)throw Error("HTTP "+response.status);const data=await response.json();if(data===null)throw Error("Empty response");return data}finally{clearTimeout(timeout);signal?.removeEventListener("abort",stop)}});
 try{const result=await Promise.any(jobs);controllers.forEach(c=>c.abort());return result}catch(error){if(signal?.aborted)throw new DOMException("Aborted","AbortError");throw Error("Не удалось связаться с каталогом Radio Browser")}
}
function countryLabel(c){try{return new Intl.DisplayNames(["ru"],{type:"region"}).of(c.iso_3166_1)||c.name}catch(e){return c.name}}
function renderCountries(){
 const select=$("countrySelect"),current=select.value;
 const sorted=state.countries.slice().sort((a,b)=>(b.stationcount||0)-(a.stationcount||0));
 select.innerHTML='<option value="">Весь мир</option>'+sorted.filter(c=>c.iso_3166_1).map(c=>'<option value="'+esc(c.iso_3166_1)+'">'+esc(countryLabel(c))+' · '+Number(c.stationcount||0).toLocaleString("ru-RU")+'</option>').join("");
 select.value=current||"";
 $("countryCount").textContent=state.countries.length?state.countries.length+" стран в каталоге":"Список стран не загружен";
}
async function loadCountries(){
 try{const data=await api("/countries?order=stationcount&reverse=true");if(Array.isArray(data)){state.countries=data.filter(c=>c.iso_3166_1&&c.name);renderCountries()}}
 catch(e){$("countryCount").textContent="Страны временно недоступны"}
}
function filteredStations(){
 let list=state.stations.filter(s=>!unwanted.test([s.name,s.tags,s.language].join(" ")));
 if(state.genre){const needle=state.genre.toLowerCase();const aliases=(needle==="drum and bass"||needle==="drum & bass")?["drum and bass","drum & bass","dnb"]:needle==="liquid funk"?["liquid funk","liquid dnb"]: [needle];list=list.filter(s=>aliases.some(tag=>String(s.tags||"").toLowerCase().includes(tag)))}
 const q=$("searchInput").value.trim().toLowerCase();
 if(q)list=list.filter(s=>[s.name,s.country,s.state,s.tags,s.language].join(" ").toLowerCase().includes(q));
 if(state.favoritesOnly)list=list.filter(s=>state.favorites.has(s.stationuuid));
 return list;
}
function stationCard(s){
 const favorite=state.favorites.has(s.stationuuid),selected=state.current?.stationuuid===s.stationuuid;
 const logo=s.favicon?'<img loading="lazy" src="'+esc(s.favicon)+'" alt="" referrerpolicy="no-referrer" onerror="this.remove()">':'н.';
 return '<article class="station '+(selected?"selected":"")+'" data-station="'+esc(s.stationuuid)+'" tabindex="0" role="button" aria-pressed="'+selected+'"><div class="station-logo">'+logo+'</div><div class="station-copy"><h3>'+esc(s.name||"Без названия")+'</h3><p>'+esc([s.country,s.state].filter(Boolean).join(" · ")||"Страна не указана")+'</p><small>'+esc(splitTags(s).slice(0,2).join(" · ")||s.codec||"Интернет-радио")+'</small></div><button class="station-fav '+(favorite?"active":"")+'" data-favorite="'+esc(s.stationuuid)+'" aria-label="Избранное">'+(favorite?"♥":"♡")+'</button></article>';
}
function render(){
 const list=filteredStations();state.visible=list;
 const shown=list.slice(0,(state.page+1)*state.pageSize);
 $("stationGrid").innerHTML=shown.length?shown.map(stationCard).join(""):'<div class="empty"><strong>'+(state.favoritesOnly?"В избранном пока пусто":"Станции не найдены")+'</strong><span>Попробуй другой жанр, запрос или выбери другую страну.</span></div>';
 $("resultCount").textContent=list.length.toLocaleString("ru-RU")+" станций";
 $("loadMore").hidden=shown.length>=list.length||!list.length;
 $("favoritesBtn").classList.toggle("active",state.favoritesOnly);
 const genreSelect=$("genreSelect");if(genreSelect)genreSelect.value=state.network?state.network:state.genre?"genre:"+state.genre:"";
}
function saveFavorites(){try{localStorage.setItem("neradio-favorites",JSON.stringify([...state.favorites]))}catch(e){}}
function syncFavorite(){if(!state.current)return;const yes=state.favorites.has(state.current.stationuuid);$("playerFav").textContent=yes?"♥":"♡";$("playerFav").classList.toggle("active",yes)}
function toggleFavorite(id){state.favorites.has(id)?state.favorites.delete(id):state.favorites.add(id);saveFavorites();render();if(state.current?.stationuuid===id)syncFavorite()}
function updatePlayer(s){
 $("liveLine").hidden=false;$("playerMeta").hidden=false;
 state.current=s;$("playerName").textContent=s.name||"Без названия";$("playerSub").textContent="Название трека может не передаваться станцией";$("playerCountry").textContent=s.country||"Интернет-радио";$("playerQuality").textContent=s.bitrate?s.bitrate+" kbps":(s.codec||"LIVE");
 $("miniName").textContent=s.name||"Радио";$("miniSub").textContent=[s.country,s.bitrate?s.bitrate+" kbps":""].filter(Boolean).join(" · ");
 $("playBtn").disabled=$("miniPlay").disabled=$("playerFav").disabled=false;
 $("recordArt").innerHTML=s.favicon?'<img src="'+esc(s.favicon)+'" alt="" referrerpolicy="no-referrer" onerror="this.remove()"><div class="record-ring"></div>':'<div class="record-ring"></div><strong>н.</strong><small>НЕРАДИО</small>';
 syncFavorite();render();
}
async function playStation(s){
 updatePlayer(s);const url=s.url_resolved||s.url;
 if(!url){toast("У этой станции нет адреса потока");return}
 audio.pause();audio.src=url;audio.load();$("playStatus").textContent="ПОДКЛЮЧАЕМСЯ К ЭФИРУ";
 try{await audio.play()}catch(e){$("playStatus").textContent="НЕ УДАЛОСЬ ЗАПУСТИТЬ";toast("Поток не отвечает. Попробуй другую станцию.")}
}
function togglePlayback(){if(!state.current)return;if(audio.paused)audio.play().catch(()=>toast("Браузер не смог возобновить эфир"));else audio.pause()}
async function loadStations(){
 const request=++state.request;state.controller?.abort();const controller=new AbortController();state.controller=controller;state.page=0;
 $("stationGrid").innerHTML='<div class="loading"><span class="spinner"></span><span>Загружаем радиостанции…</span></div>';$("resultCount").textContent="Ищем станции…";
 const country=$("countrySelect").value;const params=new URLSearchParams({limit:"500",order:"clickcount",reverse:"true",hidebroken:"true"});if(country&&!state.network)params.set("countrycode",country);
 try{const data=await api("/stations/search?"+params.toString(),controller.signal);if(request!==state.request)return;state.stations=Array.isArray(data)?data.filter(s=>s.stationuuid&&(s.url_resolved||s.url)):[];render();if(!state.stations.length)toast("В этой выборке нет станций. Попробуй другую страну или весь мир")}
 catch(error){if(error.name==="AbortError"||request!==state.request)return;$("stationGrid").innerHTML='<div class="empty"><strong>Каталог временно недоступен</strong><span>Не получилось получить список станций. Проверь соединение и попробуй ещё раз.</span><button id="retryLoad" type="button">Повторить загрузку</button></div>';$("resultCount").textContent="Нет соединения";$("retryLoad").addEventListener("click",loadStations)}
}
$("stationGrid").addEventListener("click",event=>{
 const favorite=event.target.closest("[data-favorite]");if(favorite){event.stopPropagation();toggleFavorite(favorite.dataset.favorite);return}
 const card=event.target.closest("[data-station]");if(card){const station=state.visible.find(s=>s.stationuuid===card.dataset.station);if(station)playStation(station)}
});
$("stationGrid").addEventListener("keydown",event=>{if((event.key==="Enter"||event.key===" ")&&event.target.matches("[data-station]")){event.preventDefault();event.target.click()}});
$("countrySelect").addEventListener("change",()=>{state.network="";state.genre="";$("genreSelect").value="";loadStations()});
$("searchInput").addEventListener("input",()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{state.page=0;render()},160)});
$("clearSearch").addEventListener("click",()=>{$("searchInput").value="";state.page=0;render()});
async function loadNetworkStations(value){
 const network=value==="record:all"?"record":"dfm";
 const label=network==="record"?"Radio Record":"DFM";
 state.network=value;state.genre="";state.favoritesOnly=false;state.page=0;
 $("stationGrid").innerHTML='<div class="loading"><span class="spinner"></span><span>Загружаем каналы '+label+'…</span></div>';
 $("resultCount").textContent="Ищем станции "+label+"…";
 const queries=network==="record"?["Radio Record","Record"]:["DFM","DFM 101"];
 try{
  const found=await Promise.all(queries.map(q=>api("/stations/search?"+new URLSearchParams({name:q,limit:"500",hidebroken:"true",order:"clickcount",reverse:"true"}))));
  const all=found.flat().filter(s=>s.stationuuid&&(s.url_resolved||s.url));
  const key=network==="record"?/record|рекорд/i:/dfm|dance fm/i;
  const matching=all.filter(s=>key.test([s.name,s.tags,s.homepage,s.url].join(" ")));
  state.stations=[...new Map((matching.length?matching:all).map(s=>[s.stationuuid,s])).values()];
  render();
  if(!state.stations.length){
   $("stationGrid").innerHTML='<div class="empty"><strong>Каналы не найдены в каталоге</strong><span>Radio Browser пока не вернул доступные прямые потоки этой радиосети. Можно открыть официальный эфир.</span><button id="openNetworkSite" type="button">Открыть официальный эфир</button></div>';
   $("openNetworkSite").addEventListener("click",()=>window.open(network==="record"?"https://www.radiorecord.ru/":"https://dfm.ru/online","_blank","noopener"));
   $("resultCount").textContent="Нет доступных потоков";
  }else{
   $("countryCount").textContent=label+" · найденные потоки в Radio Browser";
  }
 }catch(e){toast("Не удалось загрузить каналы "+label+". Попробуй ещё раз.")}
}

$("genreSelect").addEventListener("change",event=>{
 const value=event.target.value;state.page=0;state.favoritesOnly=false;
 if(value==="record:all"||value==="dfm:all"){loadNetworkStations(value);return}
 state.network="";state.genre=value.startsWith("genre:")?value.slice(6):"";
 loadStations();
});
$("favoritesBtn").addEventListener("click",()=>{state.favoritesOnly=!state.favoritesOnly;state.page=0;render()});
$("playerFav").addEventListener("click",()=>{if(state.current)toggleFavorite(state.current.stationuuid)});
$("playBtn").addEventListener("click",togglePlayback);$("miniPlay").addEventListener("click",togglePlayback);
$("loadMore").addEventListener("click",()=>{state.page++;render()});
$("refreshBtn").addEventListener("click",()=>{state.network="";state.genre="";$("genreSelect").value="";loadCountries();loadStations()});
$("themeBtn").addEventListener("click",()=>{document.body.classList.toggle("light");try{localStorage.setItem("neradio-theme",document.body.classList.contains("light")?"light":"dark")}catch(e){}});
audio.addEventListener("play",()=>{$("playBtn").textContent=$("miniPlay").textContent="Ⅱ";$("playStatus").textContent="СЕЙЧАС В ЭФИРЕ"});
audio.addEventListener("pause",()=>{$("playBtn").textContent=$("miniPlay").textContent="▶";if(state.current)$("playStatus").textContent="ПАУЗА"});
audio.addEventListener("error",()=>{if(state.current){$("playStatus").textContent="ОШИБКА ПОТОКА";toast("Станция не отдаёт поток. Выбери другую.")}});
try{if(localStorage.getItem("neradio-theme")==="light")document.body.classList.add("light")}catch(e){}
const telegram=window.Telegram?.WebApp;if(telegram){telegram.ready();telegram.expand()}
(async()=>{await loadCountries();await loadStations()})();
})();