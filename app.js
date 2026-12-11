(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const audio = $("audio");
  const API_ROOTS = [
    "https://de1.api.radio-browser.info/json",
    "https://all.api.radio-browser.info/json"
  ];
  const state = {
    stations: [], filtered: [], specialStations: [],
    favorites: new Set(readFavorites()),
    current: null, genre: "", favoritesOnly: false,
    requestId: 0, controller: null, page: 0, pageSize: 48,
    searchTimer: null, mirrors: [...API_ROOTS], mirrorReady: false
  };

  function readFavorites() {
    try { return JSON.parse(localStorage.getItem("neradio-favorites") || "[]"); }
    catch (_) { return []; }
  }
  const saveFavorites = () => {
    try { localStorage.setItem("neradio-favorites", JSON.stringify([...state.favorites])); }
    catch (_) { toast("Не удалось сохранить избранное на этом устройстве"); }
  };
  const safe = (v) => String(v ?? "").replace(/[&<>"']/g, c =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const tagsOf = (s) => String(s.tags || "").split(",").map(x => x.trim()).filter(Boolean);
  const excluded = /news|talk|speech|politic|religio|church|worship|gospel|kids|children|sport|shopping|teleshop|weather|traffic|новост|полит|религ|детск|спорт|погод|телемагаз/i;
  const isMusic = (s) => !excluded.test([s.name,s.tags,s.language].join(" "));
  const quality = (s) => s.bitrate ? s.bitrate + " kbps" : "битрейт н/д";
  const genreAliases = {
    dnb: ["dnb","drum and bass","drum & bass"],
    "liquid funk": ["liquid funk","liquid dnb","liquid drum and bass"],
    jungle: ["jungle","oldschool jungle"]
  };

  let toastTimer;
  function toast(message) {
    const node = $("toast");
    node.textContent = message;
    node.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove("show"), 3200);
  }

  async function discoverMirrors() {
    try {
      const response = await fetch(API_ROOTS[1] + "/servers", {headers: {"Accept":"application/json"}});
      if (response.ok) {
        const servers = await response.json();
        const names = servers.map(x => x.name).filter(Boolean)
          .map(name => "https://" + name + "/json");
        state.mirrors = [...new Set([...names, ...API_ROOTS])];
      }
    } catch (_) {
      state.mirrors = [...API_ROOTS];
    }
    state.mirrorReady = true;
  }

  async function api(path, options = {}) {
    if (!state.mirrorReady) await discoverMirrors();
    let lastError;
    for (const root of state.mirrors) {
      if (options.signal?.aborted) throw new DOMException("Aborted","AbortError");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const abortParent = () => controller.abort();
      options.signal?.addEventListener("abort", abortParent, {once:true});
      try {
        const response = await fetch(root + path, {
          signal: controller.signal,
          headers: {"Accept":"application/json"}
        });
        if (!response.ok) throw new Error("Сервер каталога ответил " + response.status);
        const data = await response.json();
        if (data === null || data === undefined) throw new Error("Пустой ответ каталога");
        return data;
      } catch (error) {
        if (options.signal?.aborted) throw error;
        lastError = error;
      } finally {
        clearTimeout(timer);
        options.signal?.removeEventListener("abort", abortParent);
      }
    }
    throw lastError || new Error("Нет доступных серверов каталога");
  }

  function stationCard(s) {
    const favorite = state.favorites.has(s.stationuuid);
    const selected = state.current?.stationuuid === s.stationuuid;
    const logo = s.favicon
      ? '<img loading="lazy" src="' + safe(s.favicon) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">'
      : '<span class="station-logo-letter">н</span>';
    const tags = tagsOf(s).slice(0,2).join(" · ") || s.codec || "Интернет-радио";
    return '<article class="station-card' + (selected ? " selected" : "") + '" data-play="' + safe(s.stationuuid) +
      '" role="button" tabindex="0" aria-pressed="' + selected + '">' +
      '<div class="station-logo">' + logo + '</div>' +
      '<div class="station-info"><h3>' + safe(s.name || "Без названия") + '</h3>' +
      '<p>' + safe([s.country,s.state].filter(Boolean).join(" · ") || "Страна не указана") + '</p>' +
      '<span class="station-tags">' + safe(tags) + '</span></div>' +
      '<button class="favorite-btn' + (favorite ? " active" : "") + '" data-fav="' + safe(s.stationuuid) +
      '" aria-label="' + (favorite ? "Убрать из избранного" : "В избранное") + '">' + (favorite ? "♥" : "♡") + '</button>' +
      '</article>';
  }

  function currentList() {
    let list = state.genre === "kino-tsoi" ? state.specialStations.slice() : state.stations.filter(isMusic);
    const country = $("countrySelect").value;
    if (country) list = list.filter(s => (s.countrycode || "").toUpperCase() === country);
    if (state.genre && state.genre !== "kino-tsoi") {
      const wanted = genreAliases[state.genre] || [state.genre.toLowerCase()];
      list = list.filter(s => {
        const tags = String(s.tags || "").toLowerCase();
        return wanted.some(tag => tags.includes(tag));
      });
    }
    if (state.favoritesOnly) list = list.filter(s => state.favorites.has(s.stationuuid));
    const query = $("searchInput").value.trim().toLowerCase();
    if (query) list = list.filter(s =>
      [s.name,s.country,s.state,s.tags,s.language].join(" ").toLowerCase().includes(query));
    return list;
  }

  function render() {
    const list = currentList();
    state.filtered = list;
    const visible = list.slice(0, (state.page + 1) * state.pageSize);
    $("stationGrid").innerHTML = visible.length
      ? visible.map(stationCard).join("")
      : '<div class="empty-state"><span class="empty-icon">⌕</span><strong>' +
        (state.favoritesOnly ? "Здесь пока пусто" : "Ничего не найдено") +
        '</strong><span>' + (state.favoritesOnly ? "Добавляй станции в избранное сердечком." : "Попробуй изменить фильтр или поисковый запрос.") + '</span></div>';
    $("resultCount").textContent = list.length.toLocaleString("ru-RU") + " станций";
    $("loadMore").hidden = visible.length >= list.length || list.length === 0;
    $("favoritesBtn").classList.toggle("active", state.favoritesOnly);
    $("genreStrip").querySelectorAll("[data-genre]").forEach(button =>
      button.classList.toggle("active", button.dataset.genre === state.genre));
    $("navFavorites").classList.toggle("active", state.favoritesOnly);
  }

  function showLoading() {
    $("stationGrid").innerHTML = '<div class="loading-state"><span class="spinner"></span><span>Загружаем станции…</span></div>';
  }

  async function loadStations() {
    const requestId = ++state.requestId;
    if (state.controller) state.controller.abort();
    state.controller = new AbortController();
    const signal = state.controller.signal;
    state.page = 0;
    showLoading();

    const params = new URLSearchParams({
      limit: "500", order: "clickcount", reverse: "true", hidebroken: "true"
    });
    const country = $("countrySelect").value;
    if (country) params.set("countrycode", country);
    if (state.genre && state.genre !== "kino-tsoi") {
      const tag = state.genre === "dnb" ? "drum and bass" : state.genre;
      params.set("tag", tag);
    }
    const query = $("searchInput").value.trim();
    if (query) params.set("name", query);

    try {
      const data = await api("/stations/search?" + params.toString(), {signal});
      if (requestId !== state.requestId) return;
      const unique = new Map();
      if (Array.isArray(data)) data.forEach(s => { if (s.stationuuid) unique.set(s.stationuuid,s); });
      state.stations = [...unique.values()];
      if (state.genre !== "kino-tsoi") render();
      if (!state.stations.length) $("stationGrid").innerHTML =
        '<div class="empty-state"><strong>Станции не найдены</strong><span>Попробуй выбрать «Весь мир» или другой жанр.</span></div>';
    } catch (error) {
      if (error.name === "AbortError" || requestId !== state.requestId) return;
      $("stationGrid").innerHTML = '<div class="error-state"><strong>Не удалось подключиться к каталогу</strong>' +
        '<span>Сервера Radio Browser временно не отвечают. Попробуй ещё раз.</span>' +
        '<button class="secondary-btn" id="retryBtn">Повторить загрузку</button></div>';
      $("resultCount").textContent = "Нет соединения";
      const retry = $("retryBtn");
      if (retry) retry.addEventListener("click", loadStations);
    }
  }

  async function loadFilters() {
    const countrySelect = $("countrySelect");
    try {
      const countries = await api("/countries?order=stationcount&reverse=true");
      if (Array.isArray(countries) && countries.length) {
        const sorted = countries.slice().sort((a,b) => {
          if (a.iso_3166_1 === "RU") return -1;
          if (b.iso_3166_1 === "RU") return 1;
          return (b.stationcount || 0) - (a.stationcount || 0);
        });
        countrySelect.innerHTML = '<option value="RU">Россия</option><option value="">Весь мир</option>' +
          sorted.filter(c => c.iso_3166_1 && c.iso_3166_1 !== "RU")
            .map(c => '<option value="' + safe(c.iso_3166_1) + '">' + safe(c.name) + ' · ' +
              Number(c.stationcount || 0).toLocaleString("ru-RU") + '</option>').join("");
        countrySelect.value = "RU";
      }
    } catch (_) {
      countrySelect.innerHTML = '<option value="RU">Россия</option><option value="">Весь мир</option>';
      countrySelect.value = "RU";
    }
    try {
      const tags = await api("/tags?order=stationcount&reverse=true&limit=500");
      const available = new Set(Array.isArray(tags) ? tags.map(t => String(t.name).toLowerCase()) : []);
      const known = ["jungle","dnb","liquid funk","electronic","dance","house","techno","rock","pop","hip hop","jazz","chillout"];
      const list = known.filter(tag => available.has(tag) || ["jungle","dnb","liquid funk"].includes(tag));
      $("genreSelect").innerHTML = '<option value="">Все жанры</option>' +
        list.map(tag => '<option value="' + safe(tag) + '">' + safe(tag.toUpperCase()) + '</option>').join("");
    } catch (_) {}
  }

  async function loadKinoStations() {
    const searches = ["Кино","Виктор Цой","Цой","Kino Tsoi"];
    const results = await Promise.all(searches.map(name => {
      const params = new URLSearchParams({name,limit:"35",order:"clickcount",reverse:"true",hidebroken:"true"});
      return api("/stations/search?" + params.toString()).catch(() => []);
    }));
    const unique = new Map();
    results.flat().forEach(s => { if (s.stationuuid) unique.set(s.stationuuid,s); });
    state.specialStations = [...unique.values()].filter(s => {
      const text = [s.name,s.tags,s.homepage].join(" ").toLowerCase();
      const url = s.url_resolved || s.url;
      try {
        const parsed = new URL(url);
        return (parsed.protocol === "https:" || parsed.protocol === "http:") &&
          /кино|цой|kino|tsoi|viktor/.test(text);
      } catch (_) { return false; }
    }).sort((a,b) => (b.clickcount || 0) - (a.clickcount || 0)).slice(0,60);
    if (state.genre === "kino-tsoi") render();
  }

  function updatePlayer(s) {
    $("playerName").textContent = s.name || "Без названия";
    $("playerCountry").textContent = s.country || "—";
    $("playerQuality").textContent = quality(s);
    $("playerCodec").textContent = s.codec || "кодек н/д";
    $("trackName").textContent = "Название трека не передаётся станцией";
    $("dockTitle").textContent = s.name || "Без названия";
    $("dockSubtitle").textContent = [s.country,quality(s)].filter(Boolean).join(" · ");
    $("playBtn").disabled = false;
    $("dockPlayBtn").disabled = false;
    $("playerFav").disabled = false;
    const fav = state.favorites.has(s.stationuuid);
    $("playerFav").textContent = fav ? "♥" : "♡";
    $("playerFav").classList.toggle("active",fav);
    $("playerArt").innerHTML = s.favicon
      ? '<img src="' + safe(s.favicon) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">'
      : '<span class="art-symbol">н</span><span class="art-caption">неРадио</span>';
    $("playerCard").classList.add("has-station");
  }

  async function playStation(uuid) {
    const station = state.stations.find(s => s.stationuuid === uuid) ||
      state.specialStations.find(s => s.stationuuid === uuid) ||
      state.filtered.find(s => s.stationuuid === uuid);
    if (!station) return;
    state.current = station;
    updatePlayer(station);
    render();
    const url = station.url_resolved || station.url;
    if (!url) { toast("У этой станции нет адреса потока"); return; }
    audio.pause();
    audio.src = url;
    audio.load();
    $("playStatus").textContent = "ПОДКЛЮЧАЕМСЯ";
    try {
      await audio.play();
      $("playStatus").textContent = "СЕЙЧАС В ЭФИРЕ";
      api("/url/" + encodeURIComponent(uuid)).catch(() => {});
    } catch (_) {
      $("playStatus").textContent = "ПОТОК НЕДОСТУПЕН";
      toast("Не удалось запустить поток. Попробуй другую станцию.");
    }
  }

  function toggleFavorite(uuid) {
    if (state.favorites.has(uuid)) state.favorites.delete(uuid);
    else state.favorites.add(uuid);
    saveFavorites();
    render();
    if (state.current?.stationuuid === uuid) {
      const active = state.favorites.has(uuid);
      $("playerFav").textContent = active ? "♥" : "♡";
      $("playerFav").classList.toggle("active",active);
    }
  }

  function handleStationClick(event) {
    const favorite = event.target.closest("[data-fav]");
    if (favorite) {
      event.stopPropagation();
      toggleFavorite(favorite.dataset.fav);
      return;
    }
    const card = event.target.closest("[data-play]");
    if (card) playStation(card.dataset.play);
  }
  function handleStationKey(event) {
    if ((event.key === "Enter" || event.key === " ") && event.target.matches("[data-play]")) {
      event.preventDefault();
      playStation(event.target.dataset.play);
    }
  }

  $("stationGrid").addEventListener("click",handleStationClick);
  $("stationGrid").addEventListener("keydown",handleStationKey);
  $("playBtn").addEventListener("click",togglePlayback);
  $("dockPlayBtn").addEventListener("click",togglePlayback);
  async function togglePlayback() {
    if (!state.current) return;
    try {
      if (audio.paused) await audio.play();
      else audio.pause();
    } catch (_) { toast("Браузер не смог возобновить воспроизведение"); }
  }
  audio.addEventListener("play",() => {
    $("playBtn").textContent = "Ⅱ";
    $("dockPlayBtn").textContent = "Ⅱ";
    $("playStatus").textContent = "СЕЙЧАС В ЭФИРЕ";
    $("playerCard").classList.add("is-playing");
  });
  audio.addEventListener("pause",() => {
    $("playBtn").textContent = "▶";
    $("dockPlayBtn").textContent = "▶";
    $("playerCard").classList.remove("is-playing");
    if (state.current) $("playStatus").textContent = "ПАУЗА";
  });
  audio.addEventListener("error",() => {
    if (state.current) {
      $("playStatus").textContent = "ОШИБКА ПОТОКА";
      toast("Станция не отдаёт поток. Выбери другую.");
    }
  });

  $("playerFav").addEventListener("click",() => {
    if (state.current) toggleFavorite(state.current.stationuuid);
  });
  $("favoritesBtn").addEventListener("click",() => {
    state.favoritesOnly = !state.favoritesOnly;
    render();
  });
  $("countrySelect").addEventListener("change",loadStations);
  $("genreSelect").addEventListener("change",() => {
    state.genre = $("genreSelect").value;
    $("genreStrip").querySelectorAll("[data-genre]").forEach(b => b.classList.toggle("active",b.dataset.genre === state.genre));
    loadStations();
  });
  $("genreStrip").addEventListener("click",event => {
    const button = event.target.closest("[data-genre]");
    if (!button) return;
    state.genre = button.dataset.genre;
    $("genreSelect").value = state.genre === "kino-tsoi" ? "" : state.genre;
    state.favoritesOnly = false;
    if (state.genre === "kino-tsoi") {
      showLoading();
      if (!state.specialStations.length) loadKinoStations();
      else render();
    } else loadStations();
  });
  $("searchInput").addEventListener("input",() => {
    clearTimeout(state.searchTimer);
    state.searchTimer = setTimeout(loadStations,300);
  });
  $("loadMore").addEventListener("click",() => { state.page++; render(); });
  $("refreshBtn").addEventListener("click",() => {
    state.mirrorReady = false;
    discoverMirrors().then(loadStations);
  });
  $("themeBtn").addEventListener("click",() => {
    document.body.classList.toggle("light");
    try { localStorage.setItem("neradio-theme",document.body.classList.contains("light") ? "light" : "dark"); } catch (_) {}
  });
  $("navRadio").addEventListener("click",() => {
    state.favoritesOnly = false; render();
    $("catalogSection").scrollIntoView({behavior:"smooth"});
  });
  $("navGenres").addEventListener("click",() => $("genreStrip").scrollIntoView({behavior:"smooth",block:"center"}));
  $("navFavorites").addEventListener("click",() => {
    state.favoritesOnly = true; render();
    $("catalogSection").scrollIntoView({behavior:"smooth"});
  });
  $("navSearch").addEventListener("click",() => {
    $("searchArea").scrollIntoView({behavior:"smooth",block:"center"});
    setTimeout(() => $("searchInput").focus(),250);
  });
  document.addEventListener("keydown",event => {
    if (event.key === "/" && !["INPUT","TEXTAREA"].includes(document.activeElement.tagName)) {
      event.preventDefault(); $("searchInput").focus();
    }
  });

  try {
    if (localStorage.getItem("neradio-theme") === "light") document.body.classList.add("light");
  } catch (_) {}
  const tg = window.Telegram?.WebApp;
  if (tg) {
    tg.ready(); tg.expand();
    try { tg.setHeaderColor("#0b0d12"); tg.setBackgroundColor("#0b0d12"); } catch (_) {}
  }

  discoverMirrors().then(async () => {
    await loadFilters();
    await loadStations();
    loadKinoStations().catch(() => {});
  });
})();