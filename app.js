(() => {
  "use strict";
  const API = "https://all.api.radio-browser.info/json";
  const $ = (id) => document.getElementById(id);
  const audio = $("audio");
  const state = { stations: [], filtered: [], favorites: new Set(JSON.parse(localStorage.getItem("neradio-favorites") || "[]")), current: null, specialStations: [], page: 0, pageSize: 60, favoritesOnly: false, russiaOnly: true, genre: "", searchTimer: null, loading: false };
  const excluded = /news|talk|speech|politic|religio|church|worship|gospel|kids|children|sport|shopping|teleshop|weather|traffic|инфо|новост|полит|религ|детск|спорт|погод|телемагаз/i;
  const genres = ["electronic","dance","house","techno","trance","drum and bass","dnb","jungle","liquid funk","disco","edm","rock","alternative","metal","pop","indie","hip hop","rap","r&b","soul","funk","jazz","blues","classical","ambient","chillout","lounge","reggae","latin","folk"];
  const safe = (v) => String(v || "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove("show"),2600);}
  function saveFavorites(){localStorage.setItem("neradio-favorites",JSON.stringify([...state.favorites]));}
  function stationTags(s){return (s.tags||"").split(",").map(x=>x.trim()).filter(Boolean);}
  function isMusicStation(s){const text=[s.name,s.tags,s.language,s.homepage].join(" ");return !excluded.test(text);}
  function quality(s){return s.bitrate ? s.bitrate+" kbps" : "битрейт н/д";}
  function stationCard(s){
    const fav=state.favorites.has(s.stationuuid), logo=s.favicon?'<img loading="lazy" src="'+safe(s.favicon)+'" alt="" onerror="this.remove()">':"н";
    const tags=stationTags(s).slice(0,2).join(" · ") || s.codec || "Интернет-радио";
    const selected=state.current?.stationuuid===s.stationuuid;
    return '<article class="station-card '+(selected?"selected":"")+'" data-play="'+safe(s.stationuuid)+'" role="button" tabindex="0" aria-pressed="'+(selected?"true":"false")+'" aria-label="Выбрать станцию '+safe(s.name)+'"><div class="station-logo">'+logo+'</div><div class="station-details"><h3>'+safe(s.name)+'</h3><p>'+safe([s.country,s.state].filter(Boolean).join(" · ")||"Страна не указана")+'</p><div class="station-bottom">'+safe(tags)+' <span class="station-bitrate"> · '+safe(quality(s))+'</span></div></div><button class="station-fav '+(fav?"saved":"")+'" data-fav="'+safe(s.stationuuid)+'" aria-label="Избранное">'+(fav?"♥":"♡")+'</button></article>';
  }
  function render(){
    let list=state.genre==="kino-tsoi"?state.specialStations.slice():state.stations.filter(isMusicStation);
    if(state.genre!=="kino-tsoi"&&state.russiaOnly) list=list.filter(s=>(s.countrycode||"").toUpperCase()==="RU");
    if(state.genre&&state.genre!=="kino-tsoi"){const tags=(s)=>(s.tags||"").toLowerCase();const aliases=state.genre==="dnb"?["dnb","drum and bass","drum & bass"]:state.genre==="drum and bass"?["drum and bass","drum & bass","dnb"]:[state.genre];list=list.filter(s=>aliases.some(g=>tags(s).includes(g)));}
    if(state.favoritesOnly) list=list.filter(s=>state.favorites.has(s.stationuuid));
    const q=$("searchInput").value.trim().toLowerCase();
    if(q) list=list.filter(s=>[s.name,s.country,s.state,s.tags,s.language].join(" ").toLowerCase().includes(q));
    state.filtered=list;
    const visible=list.slice(0,(state.page+1)*state.pageSize);
    $("stationGrid").innerHTML=visible.length?visible.map(stationCard).join(""):'<div class="empty-state">Ничего не найдено. Попробуй изменить фильтры.</div>';
    $("resultCount").textContent=list.length+" станций";
    $("loadMore").hidden=visible.length>=list.length||list.length===0;
    $("favoritesBtn").classList.toggle("active",state.favoritesOnly);
    $("russiaBtn").classList.toggle("active",state.russiaOnly);
    $("genreStrip").querySelectorAll("[data-genre]").forEach(b=>b.classList.toggle("selected",b.dataset.genre===state.genre));
  }
  async function api(path){const r=await fetch(API+path,{headers:{"User-Agent":"neRadio/1.0 (Telegram Mini App)"}});if(!r.ok)throw new Error("Radio catalog error "+r.status);return r.json();}
  async function loadStations(reset=true){
    if(state.loading)return;state.loading=true;
    if(reset){state.page=0;$("stationGrid").innerHTML='<div class="loading-state"><div class="loader"></div><p>Ищем станции…</p></div>';}
    const params=new URLSearchParams({limit:"300",order:"clickcount",reverse:"true",hidebroken:"true"});
    const q=$("searchInput").value.trim();if(q)params.set("name",q);
    const country=$("countrySelect").value;if(country)params.set("countrycode",country);
    const genre=$("genreSelect").value||(state.genre==="kino-tsoi"?"":state.genre);if(genre)params.set("tag",genre==="dnb"?"drum and bass":genre);
    try{
      const data=await api("/stations/search?"+params.toString());
      const unique=new Map();data.forEach(s=>{if(s.stationuuid)unique.set(s.stationuuid,s);});
      state.stations=[...unique.values()].filter(isMusicStation);
      if(!state.stations.length&&state.russiaOnly){state.stations=[];}
      render();
    }catch(e){$("stationGrid").innerHTML='<div class="empty-state">Не удалось загрузить каталог. Проверь подключение и попробуй ещё раз.<br><br><button class="filter-chip" id="retryBtn">Повторить</button></div>';const b=$("retryBtn");if(b)b.onclick=()=>loadStations();}
    finally{state.loading=false;}
  }
  async function loadFilters(){
    try{
      const countries=await api("/countries?order=stationcount&reverse=true");
      const ru=countries.filter(c=>c.iso_3166_1==="RU");
      const rest=countries.filter(c=>c.iso_3166_1!=="RU");
      $("countrySelect").innerHTML='<option value="">Весь мир</option>'+[...ru,...rest].map(c=>'<option value="'+safe(c.iso_3166_1)+'">'+safe(c.iso_3166_1==='RU'?'Россия':c.name)+' ('+c.stationcount+')</option>').join("");
      $("countrySelect").value="RU";
    }catch(e){toast("Список стран временно недоступен");}
    try{
      const tags=await api("/tags?order=stationcount&reverse=true&limit=250");
      const available=new Set(tags.map(t=>t.name.toLowerCase()));
      const curated=genres.filter(g=>available.has(g)||["jungle","dnb","drum and bass","liquid funk"].includes(g));
      $("genreSelect").innerHTML='<option value="">Все жанры</option>'+curated.map(g=>'<option value="'+safe(g)+'">'+safe(g.replace(/\b\w/g,c=>c.toUpperCase()))+'</option>').join("");
    }catch(e){}
  }
  async function loadKinoStations(){
    const queries=[
      {name:"Кино",limit:"40",order:"clickcount",reverse:"true",hidebroken:"true"},
      {name:"Виктор Цой",limit:"30",order:"clickcount",reverse:"true",hidebroken:"true"},
      {name:"Цой",limit:"30",order:"clickcount",reverse:"true",hidebroken:"true"},
      {tag:"русский рок",limit:"40",order:"clickcount",reverse:"true",hidebroken:"true"},
      {tag:"russian rock",limit:"30",order:"clickcount",reverse:"true",hidebroken:"true"}
    ];
    try{
      const batches=await Promise.all(queries.map(q=>api("/stations/search?"+new URLSearchParams(q).toString()).catch(()=>[])));
      const unique=new Map();
      batches.flat().forEach(s=>{if(s.stationuuid)unique.set(s.stationuuid,s);});
      const matches=[...unique.values()].filter(s=>{
        const stream=s.url_resolved||s.url;
        let online=false;try{const u=new URL(stream);online=(u.protocol==="http:"||u.protocol==="https:")&&!!u.hostname;}catch(e){}
        const text=[s.name,s.tags,s.homepage].join(" ").toLowerCase();
        return online&&/кино|виктор\s*цой|цой|kino|tsoi|viktor\s*ts[oо]i/.test(text);
      }).sort((a,b)=>(b.clickcount||0)-(a.clickcount||0)).slice(0,60);
      state.specialStations=matches;
      if(state.genre==="kino-tsoi")render();
    }catch(e){
      if(state.genre==="kino-tsoi")render();
    }
  }
  async function playStation(uuid){
    const s=state.stations.find(x=>x.stationuuid===uuid)||state.filtered.find(x=>x.stationuuid===uuid)||state.specialStations.find(x=>x.stationuuid===uuid);
    if(!s)return;
    state.current=s;render();$("playerName").textContent=s.name;$("trackName").textContent="Название трека не передаётся станцией";$("playerCountry").textContent=s.country||"—";$("playerQuality").textContent=quality(s);$("playerCodec").textContent=s.codec||"кодек н/д";
    $("playerArt").innerHTML=s.favicon?'<img src="'+safe(s.favicon)+'" alt="" style="width:100%;height:100%;object-fit:contain;background:#fff;border-radius:inherit" onerror="this.remove()">':"н<span>R</span>";
    $("playBtn").disabled=false;$("playerFav").disabled=false;$("dockPlayBtn").disabled=false;$("dockTitle").textContent=s.name;$("dockSubtitle").textContent=[s.country,quality(s)].filter(Boolean).join(" · ");updateFavPlayer();
    const url=s.url_resolved||s.url;
    if(!url){toast("У станции нет доступного адреса потока");return;}
    audio.pause();audio.src=url;audio.load();
    $("playStatus").textContent="ПОДКЛЮЧЕНИЕ…";
    try{await audio.play();$("playBtn").textContent="Ⅱ";$("playStatus").textContent="ВОСПРОИЗВОДИТСЯ";$("playerCard").classList.add("is-playing");api("/url/"+encodeURIComponent(uuid)).catch(()=>{});}
    catch(e){$("playBtn").textContent="▶";$("playStatus").textContent="НЕ УДАЛОСЬ ЗАПУСТИТЬ";$("playerCard").classList.remove("is-playing");toast("Поток не запустился. Попробуй другую станцию.");}
  }
  function updateFavPlayer(){if(!state.current)return;const yes=state.favorites.has(state.current.stationuuid);$("playerFav").textContent=yes?"♥":"♡";$("playerFav").classList.toggle("saved",yes);}
  function toggleFav(uuid){if(state.favorites.has(uuid))state.favorites.delete(uuid);else state.favorites.add(uuid);saveFavorites();render();updateFavPlayer();}
  function handleStationGridClick(e){const fav=e.target.closest("[data-fav]");if(fav){e.stopPropagation();toggleFav(fav.dataset.fav);return;}const play=e.target.closest("[data-play]");if(play)playStation(play.dataset.play);}
  function handleStationGridKey(e){if((e.key==="Enter"||e.key===" ")&&e.target.matches("[data-play]")){e.preventDefault();playStation(e.target.dataset.play);}}
  $("stationGrid").addEventListener("click",handleStationGridClick);
  $("kinoGrid").addEventListener("click",handleStationGridClick);
  $("stationGrid").addEventListener("keydown",handleStationGridKey);
  $("kinoGrid").addEventListener("keydown",handleStationGridKey);
  async function togglePlayback(){if(!state.current)return;if(audio.paused){try{await audio.play();}catch(e){toast("Не удалось возобновить поток");}}else audio.pause();}
  $("playBtn").addEventListener("click",togglePlayback);
  $("dockPlayBtn").addEventListener("click",togglePlayback);
  audio.addEventListener("play",()=>{$("playBtn").textContent="Ⅱ";$("dockPlayBtn").textContent="Ⅱ";$("playStatus").textContent="ВОСПРОИЗВОДИТСЯ";$("playerCard").classList.add("is-playing");});
  audio.addEventListener("pause",()=>{$("playBtn").textContent="▶";$("dockPlayBtn").textContent="▶";$("playStatus").textContent="ПАУЗА";$("playerCard").classList.remove("is-playing");});
  audio.addEventListener("error",()=>{if(state.current){$("playStatus").textContent="ОШИБКА ПОТОКА";$("playerCard").classList.remove("is-playing");toast("Поток недоступен или заблокирован источником");}});
  $("playerFav").addEventListener("click",()=>{if(state.current)toggleFav(state.current.stationuuid);});
  $("russiaBtn").addEventListener("click",()=>{state.russiaOnly=!state.russiaOnly;if(state.russiaOnly)$("countrySelect").value="RU";else $("countrySelect").value="";loadStations();});
  $("favoritesBtn").addEventListener("click",()=>{state.favoritesOnly=!state.favoritesOnly;render();});
  $("countrySelect").addEventListener("change",()=>{state.russiaOnly=$("countrySelect").value==="RU";loadStations();});
  $("genreSelect").addEventListener("change",()=>{state.genre=$("genreSelect").value;loadStations();});
  $("genreStrip").addEventListener("click",e=>{const b=e.target.closest("[data-genre]");if(!b)return;state.genre=b.dataset.genre;$("genreSelect").value=state.genre==="kino-tsoi"?"":state.genre;state.favoritesOnly=false;state.page=0;if(state.genre==="kino-tsoi"){render();if(!state.specialStations.length)loadKinoStations();}else loadStations();});
  $("searchInput").addEventListener("input",()=>{clearTimeout(state.searchTimer);state.searchTimer=setTimeout(()=>loadStations(),350);});
  $("loadMore").addEventListener("click",()=>{state.page++;render();});
  $("themeBtn").addEventListener("click",()=>document.body.classList.toggle("light"));
  $("navRadio").addEventListener("click",()=>{state.favoritesOnly=false;render();$("catalogSection").scrollIntoView({behavior:"smooth"});});
  $("navGenres").addEventListener("click",()=>$("genreStrip").scrollIntoView({behavior:"smooth",block:"center"}));
  $("navFavorites").addEventListener("click",()=>{state.favoritesOnly=true;render();$("catalogSection").scrollIntoView({behavior:"smooth"});});
  $("navSearch").addEventListener("click",()=>{$("searchArea").scrollIntoView({behavior:"smooth",block:"center"});setTimeout(()=>$("searchInput").focus(),250);});
  document.addEventListener("keydown",e=>{if(e.key==="/"&&!["INPUT","TEXTAREA"].includes(document.activeElement.tagName)){e.preventDefault();$("searchInput").focus();}});
  const tg=window.Telegram?.WebApp;if(tg){tg.ready();tg.expand();try{tg.setHeaderColor("#101116");tg.setBackgroundColor("#101116");}catch(e){}}
  loadFilters().then(()=>{loadStations();loadKinoStations();});
})();