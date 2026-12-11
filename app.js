(() => {
  const API = "https://all.api.radio-browser.info/json";
  const audio = document.getElementById("audio"), list = document.getElementById("stationList");
  const searchInput = document.getElementById("searchInput"), countrySelect = document.getElementById("countrySelect"), genreSelect = document.getElementById("genreSelect"), loadMore = document.getElementById("loadMore");
  const state = {stations:[],current:null,playing:false,offset:0,limit:30,view:"all",loading:false};
  let favorites; try { favorites = new Set(JSON.parse(localStorage.getItem("neradio-favorites") || "[]")); } catch { favorites = new Set(); }
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let searchTimer,toastTimer;
  async function api(path) {
    const response = await fetch(API+path);
    if (!response.ok) throw new Error("Radio Browser: "+response.status);
    return response.json();
  }
  function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),2500);}
  function stationId(s){return s.stationuuid||s.url;}
  function stationMeta(s){return [s.country,s.tags].filter(Boolean).join(" · ")||"Интернет-радио";}
  function saveFavorites(){localStorage.setItem("neradio-favorites",JSON.stringify([...favorites]));}
  async function loadFilters(){
    try{
      const [countries,tags]=await Promise.all([api("/countries?order=stationcount&reverse=true"),api("/tags?limit=100&order=stationcount&reverse=true")]);
      countries.filter(c=>c.name&&c.stationcount>0).forEach(c=>{const o=document.createElement("option");o.value=c.name;o.textContent=c.name+" ("+c.stationcount+")";countrySelect.append(o);});
      tags.filter(t=>t.name&&t.stationcount>5).slice(0,70).forEach(t=>{const o=document.createElement("option");o.value=t.name;o.textContent=t.name;genreSelect.append(o);});
    }catch(e){console.warn("Не удалось загрузить фильтры",e);}
  }
  async function loadStations(reset=true){
    if(state.loading)return;state.loading=true;if(reset)list.innerHTML='<div class="loading-state"><span class="loader"></span><span>Загружаем радиостанции...</span></div>';loadMore.classList.add("hidden");
    try{
      let results=[];
      if(state.view==="favorites"){
        const ids=[...favorites];if(ids.length)results=await api("/stations/byuuid?uuids="+encodeURIComponent(ids.join(",")));
        state.stations=results||[];
      }else{
        if(reset)state.offset=0;
        const p=new URLSearchParams({limit:String(state.limit),offset:String(state.offset),order:"clickcount",reverse:"true",hidebroken:"true"});
        if(searchInput.value.trim())p.set("name",searchInput.value.trim());
        if(countrySelect.value)p.set("country",countrySelect.value);
        if(genreSelect.value)p.set("tag",genreSelect.value);
        results=await api("/stations/search?"+p);
        state.stations=reset?(results||[]):state.stations.concat(results||[]);
      }
      renderStations();loadMore.classList.toggle("hidden",state.view==="favorites"||!results||results.length<state.limit);
      $("listTitle").textContent=state.view==="favorites"?"Избранные станции":state.view==="countries"?"Станции по странам":searchInput.value.trim()||countrySelect.value||genreSelect.value?"Результаты поиска":"Популярные станции";
      $("stationCount").textContent=state.stations.length+" станций";
    }catch(e){list.innerHTML='<div class="empty-state">Не удалось загрузить каталог. Проверь подключение и попробуй ещё раз.</div>';toast("Каталог временно недоступен");}
    finally{state.loading=false;}
  }
  function renderStations(){
    if(!state.stations.length){list.innerHTML='<div class="empty-state">'+(state.view==="favorites"?"Здесь пока нет избранных станций.":"Ничего не найдено. Измени запрос или фильтры.")+'</div>';return;}
    list.innerHTML=state.stations.map(s=>{
      const id=stationId(s),active=state.current&&stationId(state.current)===id&&state.playing,fav=favorites.has(id);
      const logo=s.favicon?'<img src="'+esc(s.favicon)+'" alt="" loading="lazy" onerror="this.style.display=\'none\';this.parentElement.textContent=\''+esc((s.name||"R").slice(0,1))+'\'">':'<svg viewBox="0 0 24 24"><path d="M4 8v8m4-12v16m4-12v8m4-12v16m4-12v8"/></svg>';
      return '<article class="station-row '+(active?"is-playing":"")+'" data-id="'+esc(id)+'"><div class="station-logo">'+logo+'</div><div class="station-copy"><div class="station-name">'+esc(s.name||"Без названия")+'</div><div class="station-meta">'+esc(stationMeta(s))+'</div></div><div class="station-actions"><button class="station-fav '+(fav?"active":"")+'" data-fav="'+esc(id)+'" aria-label="Избранное"><svg viewBox="0 0 24 24"><path d="M20.8 8.8c0 4.2-8.8 10-8.8 10S3.2 13 3.2 8.8A4.4 4.4 0 0 1 12 6.5a4.4 4.4 0 0 1 8.8 2.3Z"/></svg></button><button class="station-play" data-play="'+esc(id)+'" aria-label="Воспроизвести">'+(active?'<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zm8 0h4v16h-4z"/></svg>':'<svg viewBox="0 0 24 24"><path d="m7 4 13 8-13 8z"/></svg>')+'</button></div></article>';
    }).join("");
    list.querySelectorAll(".station-row").forEach(row=>row.addEventListener("click",e=>{
      const fav=e.target.closest("[data-fav]");if(fav){e.stopPropagation();toggleFavorite(fav.dataset.fav);return;}
      const station=state.stations.find(s=>stationId(s)===row.dataset.id);if(station)playStation(station);
    }));
  }
  function updateMiniPlayer(){const s=state.current;const dock=$("miniPlayer");dock.classList.toggle("hidden",!s||window.scrollY<220);$("miniName").textContent=s?(s.name||"Без названия"):"Выбери станцию";$("miniMeta").textContent=s?stationMeta(s):"неРадио";$("miniPlayIcon").textContent=state.playing?"Ⅱ":"▶";}
  function updatePlayer(){
    const s=state.current;$("currentStationName").textContent=s?(s.name||"Без названия"):"Выбери свою станцию";$("currentStationMeta").textContent=s?stationMeta(s):"Радио со всего мира — в одном месте";
    $("favoriteCurrent").classList.toggle("active",!!s&&favorites.has(stationId(s)));$("playbackStatus").textContent=state.playing?"СЕЙЧАС В ЭФИРЕ":s?"ЭФИР НА ПАУЗЕ":"ГОТОВ К ВОСПРОИЗВЕДЕНИЮ";
    $("mainPlay").querySelector(".play-icon").classList.toggle("hidden",state.playing);$("mainPlay").querySelector(".pause-icon").classList.toggle("hidden",!state.playing);renderStations();updateMiniPlayer();
  }
  async function playStation(s){
    if(!s||(!s.url_resolved&&!s.url)){toast("У станции нет доступного потока");return;}
    if(state.current&&stationId(state.current)===stationId(s)&&state.playing){audio.pause();return;}
    state.current=s;audio.src=s.url_resolved||s.url;$("playbackStatus").textContent="ПОДКЛЮЧЕНИЕ К ЭФИРУ";
    try{await audio.play();state.playing=true;updatePlayer();}catch(e){state.playing=false;updatePlayer();toast("Не удалось запустить поток этой станции");}
  }
  function toggleFavorite(id){if(favorites.has(id))favorites.delete(id);else favorites.add(id);saveFavorites();updatePlayer();if(state.view==="favorites")loadStations(true);toast(favorites.has(id)?"Добавлено в избранное":"Удалено из избранного");}
  window.addEventListener("scroll",updateMiniPlayer,{passive:true});
  $("miniPlay").addEventListener("click",()=>{if(!state.current)return;if(state.playing)audio.pause();else audio.play().catch(()=>toast("Не удалось запустить эфир"));});
  $("miniPlayer").addEventListener("click",e=>{if(e.target.closest("button"))return;window.scrollTo({top:0,behavior:"smooth"});});
  audio.addEventListener("playing",()=>{state.playing=true;updatePlayer();});audio.addEventListener("pause",()=>{state.playing=false;updatePlayer();});audio.addEventListener("error",()=>{state.playing=false;$("playbackStatus").textContent="ПОТОК НЕДОСТУПЕН";updatePlayer();toast("Станция временно недоступна");});
  $("mainPlay").addEventListener("click",()=>{if(!state.current){toast("Сначала выбери станцию");return;}if(state.playing)audio.pause();else audio.play().catch(()=>toast("Не удалось запустить эфир"));});
  $("favoriteCurrent").addEventListener("click",()=>state.current?toggleFavorite(stationId(state.current)):toast("Сначала выбери станцию"));
  $("volume").addEventListener("input",e=>{audio.volume=Number(e.target.value);$("volumeValue").textContent=Math.round(audio.volume*100)+"%";});
  $("volumeButton").addEventListener("click",()=>{const v=$("volume");v.value=Number(v.value)>0?0:.8;v.dispatchEvent(new Event("input"));});
  $("refreshButton").addEventListener("click",()=>loadStations(true));
  $("clearFilters").addEventListener("click",()=>{searchInput.value="";countrySelect.value="";genreSelect.value="";state.view="all";setActiveNav("all");loadStations(true);});
  [countrySelect,genreSelect].forEach(el=>el.addEventListener("change",()=>{state.view="all";setActiveNav("all");loadStations(true);}));
  searchInput.addEventListener("input",()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{state.view="all";setActiveNav("all");loadStations(true);},450);});
  loadMore.addEventListener("click",()=>{state.offset+=state.limit;loadStations(false);});
  function setActiveNav(view){document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===view));}
  document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>{state.view=b.dataset.view;setActiveNav(state.view);if(state.view==="countries"){countrySelect.focus();$("catalog").scrollIntoView({behavior:"smooth"});}else{if(state.view==="favorites"){searchInput.value="";countrySelect.value="";genreSelect.value="";}loadStations(true);$("catalog").scrollIntoView({behavior:"smooth"});}}));
  $("settingsButton").addEventListener("click",()=>toast("неРадио · каталог Radio Browser"));
  audio.volume=.8;loadFilters().then(()=>loadStations(true));
})();