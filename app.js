(() => {
  const API = "https://all.api.radio-browser.info/json";
  const audio = document.getElementById("audio"), list = document.getElementById("stationList");
  const searchInput = document.getElementById("searchInput"), countrySelect = document.getElementById("countrySelect"), genreSelect = document.getElementById("genreSelect"), loadMore = document.getElementById("loadMore");
  const state = {stations:[],current:null,playing:false,offset:0,limit:30,view:"all",loading:false};
  let favorites; try { favorites = new Set(JSON.parse(localStorage.getItem("neradio-favorites") || "[]")); } catch { favorites = new Set(); }
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let searchTimer,toastTimer,pendingLoad=false,pendingReset=false;
  async function api(path) {
    const response = await fetch(API+path);
    if (!response.ok) throw new Error("Radio Browser: "+response.status);
    return response.json();
  }
  function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),2500);}
  function stationId(s){return s.stationuuid||s.url;}
  function stationMeta(s){return [s.country,s.tags].filter(Boolean).join(" · ")||"Интернет-радио";}
  function saveFavorites(){try{localStorage.setItem("neradio-favorites",JSON.stringify([...favorites]));return true;}catch(e){console.warn("Не удалось сохранить избранное",e);return false;}}
  async function loadFilters(){
    try{
      const [countriesResult,tagsResult]=await Promise.allSettled([api("/countries?order=stationcount&reverse=true"),api("/tags?limit=100&order=stationcount&reverse=true")]);
      if(countriesResult.status==="fulfilled")countriesResult.value.filter(c=>c.name&&c.stationcount>0).forEach(c=>{const o=document.createElement("option");o.value=c.name;o.textContent=c.name+" ("+c.stationcount+")";countrySelect.append(o);});
      else console.warn("Не удалось загрузить список стран",countriesResult.reason);
      if(tagsResult.status==="fulfilled")tagsResult.value.filter(t=>t.name&&t.stationcount>5).slice(0,70).forEach(t=>{const o=document.createElement("option");o.value=t.name;o.textContent=t.name;genreSelect.append(o);});
      else console.warn("Не удалось загрузить список жанров",tagsResult.reason);
    }catch(e){console.warn("Не удалось загрузить фильтры",e);}
  }
  async function loadStations(reset=true){
    if(state.loading){pendingLoad=true;pendingReset=pendingReset||reset;return;}state.loading=true;if(reset)list.innerHTML='<div class="loading-state"><span class="loader"></span><span>Загружаем радиостанции...</span></div>';loadMore.classList.add("hidden");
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
      $("listTitle").textContent=state.view==="favorites"?"Избранные станции":searchInput.value.trim()||countrySelect.value||genreSelect.value?"Результаты поиска":"Популярные станции";
      $("stationCount").textContent=state.stations.length+" станций";
      $("favoritesButton").textContent=state.view==="favorites"?"Все станции":"Избранное";
    }catch(e){list.innerHTML='<div class="empty-state">Не удалось загрузить каталог. Проверь подключение и попробуй ещё раз.</div>';toast("Каталог временно недоступен");}
    finally{state.loading=false;if(pendingLoad){const nextReset=pendingReset;pendingLoad=false;pendingReset=false;loadStations(nextReset);}}
  }
  function renderStations(){
    if(!state.stations.length){list.innerHTML='<div class="empty-state">'+(state.view==="favorites"?"Здесь пока нет избранных станций.":"Ничего не найдено. Измени запрос или фильтры.")+'</div>';return;}
    list.innerHTML=state.stations.map(s=>{
      const id=stationId(s),active=state.current&&stationId(state.current)===id&&state.playing,fav=favorites.has(id);
      const logo=s.favicon?'<img src="'+esc(s.favicon)+'" alt="" loading="lazy">':'<svg viewBox="0 0 24 24"><path d="M4 8v8m4-12v16m4-12v8m4-12v16m4-12v8"/></svg>';
      return '<article class="station-row '+(active?"is-playing":"")+'" data-id="'+esc(id)+'"><div class="station-logo">'+logo+'</div><div class="station-copy"><div class="station-name">'+esc(s.name||"Без названия")+'</div><div class="station-meta">'+esc(stationMeta(s))+'</div></div><div class="station-actions"><button class="station-fav '+(fav?"active":"")+'" data-fav="'+esc(id)+'" aria-label="Избранное"><svg viewBox="0 0 24 24"><path d="M20.8 8.8c0 4.2-8.8 10-8.8 10S3.2 13 3.2 8.8A4.4 4.4 0 0 1 12 6.5a4.4 4.4 0 0 1 8.8 2.3Z"/></svg></button><button class="station-play" data-play="'+esc(id)+'" aria-label="Воспроизвести">'+(active?'<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zm8 0h4v16h-4z"/></svg>':'<svg viewBox="0 0 24 24"><path d="m7 4 13 8-13 8z"/></svg>')+'</button></div></article>';
    }).join("");
    list.querySelectorAll(".station-logo img").forEach(img=>img.addEventListener("error",()=>{const row=img.closest(".station-row"),station=state.stations.find(s=>stationId(s)===row?.dataset.id);img.remove();const logo=row?.querySelector(".station-logo");if(logo)logo.textContent=(station?.name||"R").trim().slice(0,1)||"R";},{once:true}));
    list.querySelectorAll(".station-row").forEach(row=>row.addEventListener("click",e=>{
      const fav=e.target.closest("[data-fav]");if(fav){e.stopPropagation();toggleFavorite(fav.dataset.fav);return;}
      const station=state.stations.find(s=>stationId(s)===row.dataset.id);if(station)playStation(station);
    }));
  }
  function updatePlayer(){
    $("mainPlay").querySelector(".play-icon").classList.toggle("hidden",state.playing);$("mainPlay").querySelector(".pause-icon").classList.toggle("hidden",!state.playing);
    const nowPlaying=$("nowPlaying");
    nowPlaying.querySelector(".now-playing-label").textContent=state.playing?"СЕЙЧАС ИГРАЕТ":state.current?"ВЫБРАННАЯ СТАНЦИЯ":"СЕЙЧАС ИГРАЕТ";
    nowPlaying.querySelector(".now-playing-name").textContent=state.current?.name||"Станция не выбрана";
    renderStations();
  }
  async function playStation(s){
    if(!s||(!s.url_resolved&&!s.url)){toast("У станции нет доступного потока");return;}
    if(state.current&&stationId(state.current)===stationId(s)&&state.playing){audio.pause();return;}
    state.current=s;audio.src=s.url_resolved||s.url;
    try{await audio.play();state.playing=true;updatePlayer();}catch(e){state.playing=false;updatePlayer();toast("Не удалось запустить поток этой станции");}
  }
  function toggleFavorite(id){if(favorites.has(id))favorites.delete(id);else favorites.add(id);const saved=saveFavorites();updatePlayer();if(state.view==="favorites")loadStations(true);toast(saved?(favorites.has(id)?"Добавлено в избранное":"Удалено из избранного"):"Не удалось сохранить избранное в браузере");}
  audio.addEventListener("playing",()=>{state.playing=true;updatePlayer();});audio.addEventListener("pause",()=>{state.playing=false;updatePlayer();});audio.addEventListener("error",()=>{state.playing=false;updatePlayer();toast("Станция временно недоступна");});
  $("mainPlay").addEventListener("click",()=>{if(!state.current){toast("Сначала выбери станцию");return;}if(state.playing)audio.pause();else audio.play().catch(()=>toast("Не удалось запустить эфир"));});
  function stepStation(direction){const items=state.stations;if(!items.length){toast("Список станций пуст");return;}let index=state.current?items.findIndex(s=>stationId(s)===stationId(state.current)):-1;index=(index+direction+items.length)%items.length;playStation(items[index]);}
  $("previousStation").addEventListener("click",()=>stepStation(-1));
  $("nextStation").addEventListener("click",()=>stepStation(1));
  [countrySelect,genreSelect].forEach(el=>el.addEventListener("change",()=>{state.view="all";loadStations(true);}));
  searchInput.addEventListener("input",()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{state.view="all";loadStations(true);},350);});
  loadMore.addEventListener("click",()=>{state.offset+=state.limit;loadStations(false);});
  $("favoritesButton").addEventListener("click",()=>{state.view=state.view==="favorites"?"all":"favorites";if(state.view==="favorites"){searchInput.value="";countrySelect.value="";genreSelect.value="";}loadStations(true);});
  loadFilters().then(()=>loadStations(true));
})();