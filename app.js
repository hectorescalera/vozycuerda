/* app.js */
(function () {
  const NOTES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const NOTES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const STORAGE_KEY = 'trio_legarbo_state_v2';
  const METRONOME_STORAGE_KEY = STORAGE_KEY + '_metronome';
  const METRONOME_MIN_BPM = 40;
  const METRONOME_MAX_BPM = 240;
  const METRONOME_METERS = new Set([2, 3, 4, 6, 9, 12]);
  const COMPOUND_METRONOME_METERS = new Set([6, 9, 12]);
  const EDITOR_DRAFT_KEY = STORAGE_KEY + '_editor_drafts';
  const VISITOR_NAME_KEY = 'trio_legarbo_visitor_name_v1';
  const VISITOR_NAME_PROMPTED_KEY = VISITOR_NAME_KEY + '_prompted';
  const RETIRED_SONG_IDS = new Set([
    'sabor-a-mi',
    'vienen-con-alegria',
    'vino-y-pan',
    'pescador-de-hombres',
    'alma-misionera',
    'contigo-aprendi',
    '40-y-20-4793'
  ]);
  const RETIRED_SETLIST_IDS = new Set([
    'set-Misas-1796874421605',
    'set-Misas-1796930702413',
    'set-Misas-1797000802065',
    'set-Misas-1797005244693',
    'set-Misas-1797005272355',
    'set-Misas-1796875419920',
    'set-Eventos-1797000802065',
    'set-Eventos-1796930702413',
    'set-Eventos-1796881050363'
  ]);

  const MASS_PARTS = [
    'Entrada',
    'Kirie',
    'Gloria',
    'Aleluya',
    'Ofertorio',
    'Santo',
    'Padre nuestro',
    'Cordero',
    'Comunión',
    'Salida'
  ];

  const RELIGIOUS_GENRES = ['Litúrgico', 'Religioso / Sacro', 'Otro religioso'];
  const SECULAR_GENRES = ['Bolero', 'Ranchera', 'Balada', 'Trova', 'Cumbia', 'Otro'];
  const RELIGIOUS_GENERAL_CATEGORY = 'Religioso/Gral';
  const RELIGIOUS_GENERAL_MOMENT = 'Religioso general';
  const SEASONS = ['Adviento', 'Tiempo de Navidad', 'Cuaresma', 'Triduo Pascual', 'Tiempo de Pascua', 'Tiempo ordinario'];
  const SCROLL_STEPS = [0.0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.2, 1.5];
  const TUNER_TUNE_IN_CENTS = 6;
  const TUNER_TUNE_OUT_CENTS = 12;
  const TUNER_TUNE_HOLD_MS = 2000;
  const APP_VIEW_STATE_KEY = 'vozycuerdaAppView';
  const APP_VIEW_DEPTH_STATE_KEY = 'vozycuerdaAppViewDepth';
  const APP_VIEW_IDS = new Set(['view-lobby', 'view-repertoire', 'view-stage']);

  let songs = Array.isArray(window.INITIAL_SONGS) ? window.INITIAL_SONGS.slice() : [];
  let savedSetlists = [];
  let manualSeason = null;
  let editingSongId = null;
  let editorReturnPanel = 'catalog';
  let visitorName = '';
  let catalogSongIds = [];
  let stageSongIds = null;
  let stageReturnPanel = 'setlist';
  let editorDraftTimer = null;
  let editorDraftReadError = false;
  let pendingSongBankImport = null;
  let pendingSongForNewSetlistId = null;

  let state = {
    mode: 'trio',
    category: 'Religioso',
    showReligiousCard: true,
    catalogScope: 'category',
    sortBy: 'name',
    search: '',
    genreFilter: '',
    currentSongId: null,
    semitoneOffset: 0,
    lyricSize: 28,
    scrollStepIndex: 2,
    hiddenMassParts: [],
    quickAddPart: 'Entrada',
    currentSetlistId: null,
    setlistsByCategory: {
      'Misas': [],
      [RELIGIOUS_GENERAL_CATEGORY]: [],
      'Eventos': []
    }
  };
  let metronomeSettings = {
    defaultBpm: 100,
    defaultBeatsPerBar: 4,
    soundEnabled: false,
    songs: {}
  };
  let activeMobilePanel = 'catalog';

  function isReligiousGeneralCategory(category) {
    return category === 'Religioso' || category === RELIGIOUS_GENERAL_CATEGORY;
  }

  function isReligiousCategory(category) {
    return category === 'Misas' || isReligiousGeneralCategory(category);
  }

  function getSongScope(song) {
    if (!song) return 'secular';
    if (song.repertoireType === 'religioso' || song.repertoireType === 'secular') {
      return song.repertoireType;
    }
    if (song.category === 'Misas' || isReligiousGeneralCategory(song.category)) {
      return 'religioso';
    }
    if (RELIGIOUS_GENRES.includes(song.genre)) {
      return 'religioso';
    }
    return 'secular';
  }

  function getSetlistEntryId(entry) {
    return typeof entry === 'string' ? entry : entry && entry.songId;
  }

  function normalizeSetlist(setlist) {
    if (!setlist || !Array.isArray(setlist.songIds)) return setlist;
    setlist.songIds = setlist.songIds.map((entry) => {
      const songId = getSetlistEntryId(entry);
      const song = songs.find((candidate) => candidate.id === songId);
      return {
        songId,
        moment: entry && typeof entry === 'object' && entry.moment
          ? entry.moment
          : song ? song.moment : '',
        genre: entry && typeof entry === 'object' && entry.genre
          ? entry.genre
          : song ? song.genre : ''
      };
    }).filter((entry) => entry.songId);
    return setlist;
  }

  function getCategoryScope(category) {
    return isReligiousCategory(category) ? 'religioso' : 'secular';
  }

  function getEventCategories(items) {
    const categories = [
      ...SECULAR_GENRES,
      ...items.map((song) => song.genre).filter(Boolean)
    ];
    return Array.from(new Set(categories)).sort((a, b) => a.localeCompare(b, 'es'));
  }

  function normalizeSong(song) {
    const scope = getSongScope(song);
    let category = song.category;
    let genre = song.genre;
    let moment = song.moment;
    if (scope === 'religioso') {
      genre = genre || 'Otro religioso';
      if (!MASS_PARTS.includes(moment)) {
        moment = RELIGIOUS_GENERAL_MOMENT;
        category = RELIGIOUS_GENERAL_CATEGORY;
      } else {
        category = 'Misas';
      }
    } else {
      genre = genre || 'Otro';
      moment = '';
      category = 'Eventos';
    }
    return Object.assign({}, song, {
      category,
      genre,
      repertoireType: scope,
      moment,
      artist: song.artist || '',
      capo: Number.isFinite(Number(song.capo)) ? Number(song.capo) : 0,
      notes: song.notes || '',
      portableId: typeof song.portableId === 'string' ? song.portableId : '',
      needsReview: song.needsReview === true,
      lyricsInputMode: 'convert',
      lyricsSource: song.lyricsInputMode === 'convert' && typeof song.lyricsSource === 'string'
        ? song.lyricsSource
        : convertChordProToChordLines(
          typeof song.lyricsSource === 'string' ? song.lyricsSource : song.chordPro || ''
        )
    });
  }

  function sanitizeSetlistsByScope() {
    if (!state.setlistsByCategory || typeof state.setlistsByCategory !== 'object') {
      state.setlistsByCategory = {};
    }
    const religiousIds = [
      ...(Array.isArray(state.setlistsByCategory.Misas) ? state.setlistsByCategory.Misas : []),
      ...(Array.isArray(state.setlistsByCategory[RELIGIOUS_GENERAL_CATEGORY])
        ? state.setlistsByCategory[RELIGIOUS_GENERAL_CATEGORY]
        : [])
    ];
    const misaIds = [];
    const generalIds = [];
    const seenReligiousIds = new Set();
    religiousIds.forEach((id) => {
      if (seenReligiousIds.has(id)) return;
      seenReligiousIds.add(id);
      const found = songs.find((song) => song.id === id);
      if (!found || getSongScope(found) !== 'religioso') return;
      if (found.category === 'Misas') misaIds.push(id);
      else generalIds.push(id);
    });
    state.setlistsByCategory.Misas = misaIds;
    state.setlistsByCategory[RELIGIOUS_GENERAL_CATEGORY] = generalIds;

    const eventIds = Array.isArray(state.setlistsByCategory.Eventos) ? state.setlistsByCategory.Eventos : [];
    state.setlistsByCategory.Eventos = eventIds.filter((id) => {
      const found = songs.find((song) => song.id === id);
      return found && getSongScope(found) === 'secular';
    });
  }

  let scrollAccumulator = 0;
  let lastFrameTime = null;
  let rafId = null;
  let isScrolling = false;
  let isMetronomePlaying = false;
  let metronomeTimerId = null;
  let metronomePulseResetTimerId = null;
  let metronomeNextBeatAt = 0;
  let metronomeBeatIndex = 0;
  let metronomeTapTimes = [];
  let renderedMetronomeSongId = null;
  const metronomePulseAnimations = new Set();
  const metronomeOscillators = new Set();
  let wakeLockSentinel = null;
  let audioCtx = null;
  let tunerStream = null;
  let tunerSource = null;
  let tunerAnalyser = null;
  let tunerBuffer = null;
  let tunerFrameId = null;
  let tunerRequestId = 0;
  let tunerLastUpdate = 0;
  let tunerMidiHistory = [];
  let tunerSmoothedMidi = null;
  let tunerIsTuned = false;
  let tunerTunedAt = 0;
  let tunerTuneInFrames = 0;
  let tunerTuneOutFrames = 0;
  let tunerNoSignalFrames = 0;
  let referenceOscillator = null;
  let referenceGain = null;
  let activeReferenceButton = null;
  let audioRecorder = null;
  let recorderStream = null;
  let recordingChunks = [];
  let recordingUrl = null;
  let recordingDownloaded = false;
  let recordingMimeType = '';
  let recordingStartedAt = 0;
  let recordingDate = null;
  let recordingTimerId = null;
  let recordingRequestId = 0;
  let recordingError = '';

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved) {
        state = Object.assign({}, state, saved);
        state.lyricSize = Math.max(16, Math.min(48, Number(state.lyricSize) || 28));
        if (!state.setlistsByCategory || typeof state.setlistsByCategory !== 'object') {
          state.setlistsByCategory = {
            'Misas': Array.isArray(saved.setlistIds) ? saved.setlistIds : [],
            [RELIGIOUS_GENERAL_CATEGORY]: [],
            'Eventos': []
          };
        }
      }
      const customSongs = JSON.parse(localStorage.getItem(STORAGE_KEY + '_songs'));
      if (Array.isArray(customSongs)) {
        songs = customSongs;
      }
      const presets = JSON.parse(localStorage.getItem(STORAGE_KEY + '_presets'));
      if (Array.isArray(presets)) {
        savedSetlists = presets;
      }
    } catch (error) {
      if (window.OfflineSync) window.OfflineSync.reportLocalReadFailure(error);
    }
    if (window.OfflineSync) {
      const cached = window.OfflineSync.getCachedCollections();
      const deletedSongs = new Set(cached.deleted.songs);
      const deletedSetlists = new Set(cached.deleted.setlists);
      const cachedSongIds = new Set(cached.songs.map((song) => song.id));
      const cachedSetlistIds = new Set(cached.setlists.map((setlist) => setlist.id));
      songs = cached.songs.concat(songs.filter((song) => (
        !deletedSongs.has(song.id) && !cachedSongIds.has(song.id)
      )));
      savedSetlists = cached.setlists.concat(savedSetlists.filter((setlist) => (
        !deletedSetlists.has(setlist.id) && !cachedSetlistIds.has(setlist.id)
      )));
    }
    if (state.setlistsByCategory && Array.isArray(state.setlistsByCategory.Religioso)) {
      const currentList = state.setlistsByCategory[RELIGIOUS_GENERAL_CATEGORY];
      const legacyList = state.setlistsByCategory.Religioso;
      state.setlistsByCategory[RELIGIOUS_GENERAL_CATEGORY] = Array.isArray(currentList)
        ? currentList.concat(legacyList.filter((id) => !currentList.includes(id)))
        : legacyList;
      delete state.setlistsByCategory.Religioso;
    }
    savedSetlists = savedSetlists.map((preset) => normalizeSetlist(
      preset.category === 'Religioso'
        ? Object.assign({}, preset, { category: RELIGIOUS_GENERAL_CATEGORY })
        : preset
    ));
    const activeSetlist = savedSetlists.find((setlist) => setlist.id === state.currentSetlistId);
    if (activeSetlist) state.category = activeSetlist.category;
    songs = songs.map(normalizeSong);
    sanitizeSetlistsByScope();
    removeRetiredSongs();

    if (!savedSetlists.some((setlist) => setlist.id === state.currentSetlistId)) {
      state.currentSetlistId = null;
    }
  }

  function removeRetiredSongs() {
    let changed = false;
    const remainingSongs = songs.filter((song) => !RETIRED_SONG_IDS.has(song.id));
    if (remainingSongs.length !== songs.length) {
      songs = remainingSongs;
      changed = true;
    }

    Object.keys(state.setlistsByCategory || {}).forEach((category) => {
      const ids = state.setlistsByCategory[category];
      if (!Array.isArray(ids)) return;
      const remainingIds = ids.filter((id) => !RETIRED_SONG_IDS.has(id));
      if (remainingIds.length !== ids.length) {
        state.setlistsByCategory[category] = remainingIds;
        changed = true;
      }
    });

    savedSetlists = savedSetlists.map((setlist) => {
      if (!Array.isArray(setlist.songIds)) return setlist;
      const songIds = setlist.songIds.filter((entry) => !RETIRED_SONG_IDS.has(getSetlistEntryId(entry)));
      if (songIds.length === setlist.songIds.length) return setlist;
      changed = true;
      return Object.assign({}, setlist, { songIds });
    });
    const remainingSetlists = savedSetlists.filter((setlist) => !RETIRED_SETLIST_IDS.has(setlist.id));
    if (remainingSetlists.length !== savedSetlists.length) {
      savedSetlists = remainingSetlists;
      changed = true;
    }
    if (RETIRED_SETLIST_IDS.has(state.currentSetlistId)) {
      state.currentSetlistId = null;
      changed = true;
    }

    RETIRED_SONG_IDS.forEach((id) => {
      if (window.OfflineSync) window.OfflineSync.markDeleted('songs', id);
    });
    RETIRED_SETLIST_IDS.forEach((id) => {
      if (window.OfflineSync) window.OfflineSync.markDeleted('setlists', id);
    });

    if (!songs.some((song) => song.id === state.currentSongId)) {
      const fallbackSong = songs.find((song) => (
        song.category === state.category ||
        (state.category === 'Religioso' && getSongScope(song) === 'religioso')
      )) || songs[0] || null;
      state.currentSongId = fallbackSong ? fallbackSong.id : null;
      if (fallbackSong && state.category !== 'Religioso') state.category = fallbackSong.category;
      changed = true;
    }
    if (changed) saveState();
  }

  function saveState() {
    let saved = true;
    try {
      const activeSetlist = savedSetlists.find((setlist) => (
        setlist.id === state.currentSetlistId && setlist.category === state.category
      ));
      if (activeSetlist) {
        activeSetlist.songIds = getActiveSetlistEntries().slice();
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      localStorage.setItem(STORAGE_KEY + '_songs', JSON.stringify(songs));
      localStorage.setItem(STORAGE_KEY + '_presets', JSON.stringify(savedSetlists));
    } catch (error) {
      saved = false;
      if (window.OfflineSync) window.OfflineSync.reportLocalFailure(error);
    }
    if (window.OfflineSync) window.OfflineSync.capture(songs, savedSetlists);
    return saved;
  }

  function isValidMetronomeBpm(value) {
    return Number.isInteger(value) && value >= METRONOME_MIN_BPM && value <= METRONOME_MAX_BPM;
  }

  function getMetronomeSubdivision(beatsPerBar) {
    return COMPOUND_METRONOME_METERS.has(beatsPerBar) ? 3 : 1;
  }

  function loadMetronomeSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(METRONOME_STORAGE_KEY));
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return;

      if (isValidMetronomeBpm(saved.defaultBpm)) metronomeSettings.defaultBpm = saved.defaultBpm;
      if (METRONOME_METERS.has(saved.defaultBeatsPerBar)) {
        metronomeSettings.defaultBeatsPerBar = saved.defaultBeatsPerBar;
      }
      if (typeof saved.soundEnabled === 'boolean') metronomeSettings.soundEnabled = saved.soundEnabled;

      if (saved.songs && typeof saved.songs === 'object' && !Array.isArray(saved.songs)) {
        metronomeSettings.songs = Object.fromEntries(
          Object.entries(saved.songs).filter(([, config]) => (
            config &&
            typeof config === 'object' &&
            isValidMetronomeBpm(config.bpm) &&
            METRONOME_METERS.has(config.beatsPerBar)
          )).map(([songId, config]) => [songId, {
            bpm: config.bpm,
            beatsPerBar: config.beatsPerBar
          }])
        );
      }
    } catch (error) {
      if (window.OfflineSync) window.OfflineSync.reportLocalReadFailure(error);
    }
  }

  function saveMetronomeSettings() {
    try {
      localStorage.setItem(METRONOME_STORAGE_KEY, JSON.stringify(metronomeSettings));
      return true;
    } catch (error) {
      if (window.OfflineSync) window.OfflineSync.reportLocalFailure(error);
      return false;
    }
  }

  function getCurrentMetronomeConfig() {
    const songConfig = state.currentSongId && metronomeSettings.songs[state.currentSongId];
    return songConfig || {
      bpm: metronomeSettings.defaultBpm,
      beatsPerBar: metronomeSettings.defaultBeatsPerBar
    };
  }

  function updateCurrentSongMetronomeConfig(patch) {
    if (!state.currentSongId) return;
    metronomeSettings.songs[state.currentSongId] = Object.assign(
      {},
      getCurrentMetronomeConfig(),
      patch
    );
    saveMetronomeSettings();
    renderMetronomeUI(songs.find((song) => song.id === state.currentSongId) || null);
    if (isMetronomePlaying) {
      metronomeBeatIndex = 0;
      const config = getCurrentMetronomeConfig();
      metronomeNextBeatAt = performance.now() +
        60000 / config.bpm / getMetronomeSubdivision(config.beatsPerBar);
    }
  }

  function getActiveSetlistIds() {
    return getActiveSetlistEntries().map(getSetlistEntryId);
  }

  function getActiveSetlistEntries() {
    if (!state.setlistsByCategory[state.category]) {
      state.setlistsByCategory[state.category] = [];
    }
    const activeSetlist = getCurrentSetlist();
    return activeSetlist && Array.isArray(activeSetlist.songIds)
      ? activeSetlist.songIds
      : [];
  }

  function getCurrentSetlist() {
    return savedSetlists.find((setlist) => (
      setlist.id === state.currentSetlistId && setlist.category === state.category
    )) || null;
  }

  function getActiveViewId() {
    const activeView = document.querySelector('.view.is-active');
    return activeView ? activeView.id : null;
  }

  function setAppViewHistoryState(viewId, action, depth) {
    const currentState = window.history.state;
    const nextState = currentState && typeof currentState === 'object'
      ? Object.assign({}, currentState)
      : {};
    const currentDepth = Number.isInteger(nextState[APP_VIEW_DEPTH_STATE_KEY])
      ? nextState[APP_VIEW_DEPTH_STATE_KEY]
      : 0;
    nextState[APP_VIEW_STATE_KEY] = viewId;
    nextState[APP_VIEW_DEPTH_STATE_KEY] = Number.isInteger(depth)
      ? depth
      : action === 'push'
        ? currentDepth + 1
        : currentDepth;

    if (action === 'push') {
      window.history.pushState(nextState, '', location.href);
    } else {
      window.history.replaceState(nextState, '', location.href);
    }
  }

  function closeTopmostOverlayForBack() {
    const openModals = Array.from(document.querySelectorAll('.modal-backdrop'))
      .filter((modal) => !modal.hidden);
    const modal = openModals.find((candidate) => candidate.classList.contains('is-over-editor'))
      || openModals[openModals.length - 1];
    if (modal) {
      const closeButton = modal.querySelector('[data-close-modal]');
      if (!closeButton) return false;
      closeButton.click();
      return true;
    }

    const repertoireView = document.getElementById('view-repertoire');
    if (repertoireView && repertoireView.classList.contains('is-song-picker-open')) {
      closeSongPicker();
      return true;
    }
    return false;
  }

  function handleAppPopState(event) {
    const currentViewId = getActiveViewId();
    if (closeTopmostOverlayForBack()) {
      if (currentViewId) setAppViewHistoryState(currentViewId, 'push');
      return;
    }

    const previousViewId = event.state && event.state[APP_VIEW_STATE_KEY];
    if (APP_VIEW_IDS.has(previousViewId)) showView(previousViewId, false);
  }

  function initializeAppViewHistory() {
    setAppViewHistoryState(getActiveViewId() || 'view-lobby', 'replace', 0);
    window.addEventListener('popstate', handleAppPopState);
  }

  function showView(viewId, historyMode) {
    const target = document.getElementById(viewId);
    if (!target || !target.classList.contains('view')) return;
    if (getActiveViewId() !== viewId && historyMode !== false) {
      setAppViewHistoryState(viewId, historyMode === 'replace' ? 'replace' : 'push');
    }

    const stageView = document.getElementById('view-stage');
    if (viewId !== 'view-stage' && stageView && stageView.classList.contains('is-active')) {
      stopScrolling();
      stopMetronome('Metrónomo detenido al salir del atril.');
      closeMetronomeSettings();
    }
    if (viewId !== 'view-repertoire') closeSongPicker();
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('is-active'));
    target.classList.add('is-active');
    window.scrollTo(0, 0);
    if (window.OfflineSync) window.OfflineSync.refreshIfStale();
  }

  function noteIndex(note) {
    const idxSharp = NOTES_SHARP.indexOf(note);
    return idxSharp !== -1 ? idxSharp : NOTES_FLAT.indexOf(note);
  }

  function transposeChord(chord, semitones) {
    const transposePart = (part) => part.replace(/^([A-G][#b]?)(.*)$/, (_, root, suffix) => {
      const idx = noteIndex(root);
      if (idx === -1) return part;
      const nextIdx = (idx + semitones + 120) % 12;
      const targetNote = root.includes('b') ? NOTES_FLAT[nextIdx] : NOTES_SHARP[nextIdx];
      return targetNote + suffix;
    });

    const slashIndex = chord.indexOf('/');
    if (slashIndex === -1) return transposePart(chord);
    return `${transposePart(chord.slice(0, slashIndex))}/${transposePart(chord.slice(slashIndex + 1))}`;
  }

  function detectSeasonByDate() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const year = today.getFullYear();

    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const easter = new Date(year, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
    const ashWednesday = new Date(easter);
    ashWednesday.setDate(easter.getDate() - 46);
    const holyThursday = new Date(easter);
    holyThursday.setDate(easter.getDate() - 3);
    const pentecost = new Date(easter);
    pentecost.setDate(easter.getDate() + 49);

    const christmasEve = new Date(year, 11, 24);
    const adventStart = new Date(year, 11, 25);
    adventStart.setDate(adventStart.getDate() - adventStart.getDay() - 21);
    const januarySix = new Date(year, 0, 6);
    const baptismSunday = new Date(januarySix);
    baptismSunday.setDate(januarySix.getDate() + ((7 - januarySix.getDay()) % 7 || 7));

    if (today >= adventStart && today <= christmasEve) return 'Adviento';
    if (today >= ashWednesday && today < holyThursday) return 'Cuaresma';
    if (today >= holyThursday && today < easter) return 'Triduo Pascual';
    if (today >= easter && today <= pentecost) return 'Tiempo de Pascua';
    if ((today.getMonth() === 11 && today.getDate() >= 25) || (today.getMonth() === 0 && today <= baptismSunday)) {
      return 'Tiempo de Navidad';
    }
    return 'Tiempo ordinario';
  }

  function getActiveSeasonInfo() {
    const name = manualSeason || detectSeasonByDate();
    const tips = {
      'Adviento': 'En Adviento puedes ocultar Gloria para adaptar el setlist al tiempo litúrgico.',
      'Cuaresma': 'En Cuaresma puedes ocultar Gloria y Aleluya para adaptar el setlist al tiempo litúrgico.',
      'Triduo Pascual': 'Adapta los cantos a las celebraciones del Triduo Pascual.',
      'Tiempo de Pascua': 'Celebra el tiempo pascual con tu selección de cantos.',
      'Tiempo de Navidad': 'Celebra el tiempo de Navidad con tu selección de cantos.',
      'Tiempo ordinario': 'Organiza los cantos de la misa por cada momento litúrgico.'
    };
    return { name, tip: tips[name] || tips['Tiempo ordinario'] };
  }

  function parseChordProLine(line) {
    const groups = [];
    const regex = /\[([^\]]+)\]/g;
    let lastIndex = 0;
    let pendingChord = '';
    let match;

    while ((match = regex.exec(line)) !== null) {
      const textBefore = line.slice(lastIndex, match.index);
      if (textBefore.length > 0 || pendingChord) {
        groups.push({ chord: pendingChord, lyric: textBefore });
      }
      pendingChord = match[1];
      lastIndex = regex.lastIndex;
    }

    const tail = line.slice(lastIndex);
    if (tail.length > 0 || pendingChord) {
      groups.push({ chord: pendingChord, lyric: tail });
    }
    return groups;
  }

  function isChordOnlyLine(groups) {
    return groups.length > 0 && groups.every((group) => group.chord && !group.lyric.trim());
  }

  function getSectionTag(line) {
    const match = line.trim().match(/^\[(INTRO|ESTROFA|CORO|PUENTE)\]$/i);
    return match ? match[1].toUpperCase() : null;
  }

  function normalizeChordSuffix(suffix) {
    let normalized = suffix;
    if (/^(menor|minor|min)/i.test(normalized)) {
      normalized = normalized.replace(/^(menor|minor|min)/i, 'm');
    } else if (/^\d+M$/.test(normalized)) {
      normalized = 'maj' + normalized.slice(0, -1);
    } else if (/^M(?=\d|$)/.test(normalized)) {
      normalized = 'maj' + normalized.slice(1);
    }

    normalized = normalized.replace(/\(([b#]\d+)\)/gi, '$1');
    const supportedSuffix = /^(?:(?:m|maj|sus|dim|aug|add)?(?:\d+)?(?:[b#]\d+)?(?:sus[24]|add\d+)?(?:\/[b#]?\d+)?-?)?$/i.test(normalized)
      || /^\d+maj$/i.test(normalized);
    return supportedSuffix
      ? normalized
      : null;
  }

  function normalizeChordToken(token) {
    let cleanToken = token.replace(/^[|,]+|[|,]+$/g, '');
    if (cleanToken.startsWith('(')) cleanToken = cleanToken.slice(1);
    if (cleanToken.endsWith(')') && !cleanToken.includes('(')) {
      cleanToken = cleanToken.slice(0, -1);
    }
    if (!cleanToken) return null;

    const slashParts = cleanToken.split('/');
    if (slashParts.length > 2) return null;
    if (slashParts.length === 2) {
      if (/^[b#]?\d+$/i.test(slashParts[1])) {
        const chord = normalizeChordToken(slashParts[0]);
        return chord ? `${chord}/${slashParts[1]}` : null;
      }
      const chord = normalizeChordToken(slashParts[0]);
      const bass = normalizeChordToken(slashParts[1]);
      if (!chord || !bass || !/^[A-G](?:#|b)?$/.test(bass)) return null;
      return `${chord}/${bass}`;
    }

    const englishMatch = cleanToken.match(/^([A-G](?:#|b)?)(.*)$/i);
    if (englishMatch) {
      const root = englishMatch[1][0].toUpperCase() + englishMatch[1].slice(1);
      const suffix = normalizeChordSuffix(englishMatch[2]);
      if (suffix !== null) return root + suffix;
    }

    const latinRoots = [
      ['sol', 'G'],
      ['do', 'C'],
      ['re', 'D'],
      ['mi', 'E'],
      ['fa', 'F'],
      ['la', 'A'],
      ['si', 'B']
    ];
    const lowerToken = cleanToken.toLowerCase();
    for (const [latinRoot, noteRoot] of latinRoots) {
      if (!lowerToken.startsWith(latinRoot)) continue;

      let suffix = cleanToken.slice(latinRoot.length);
      let root = noteRoot;
      if (suffix[0] === '#' || suffix[0] === 'b') {
        root += suffix[0];
        suffix = suffix.slice(1);
      }

      const normalizedSuffix = normalizeChordSuffix(suffix);
      if (normalizedSuffix !== null) return root + normalizedSuffix;
    }

    return null;
  }

  function readChordLine(line) {
    const tokens = [];
    const tokenRegex = /\S+/g;
    let match;

    while ((match = tokenRegex.exec(line)) !== null) {
      if (/^[|,()]+$/.test(match[0])) continue;
      const chord = normalizeChordToken(match[0]);
      if (!chord) return null;
      tokens.push({ position: match.index, chord });
    }

    return tokens.length ? tokens : null;
  }

  function looksLikeChordLine(line) {
    const tokens = line.trim().split(/\s+/).filter(Boolean);
    return tokens.length > 0 && tokens.every((token) => (
      /^[|,()]+$/.test(token) || normalizeChordToken(token) !== null
    ));
  }

  function insertChordsAtPositions(lyricLine, chords) {
    let result = '';
    let lastPosition = 0;

    chords.forEach(({ position, chord }) => {
      const insertAt = Math.max(lastPosition, position);
      const lyricStart = Math.min(lastPosition, lyricLine.length);
      const lyricEnd = Math.min(insertAt, lyricLine.length);
      result += lyricLine.slice(lyricStart, lyricEnd);
      if (insertAt > lyricLine.length) {
        result += ' '.repeat(insertAt - Math.max(lastPosition, lyricLine.length));
      }
      result += `[${chord}]`;
      lastPosition = insertAt;
    });

    return result + lyricLine.slice(lastPosition);
  }

  function convertChordProToChordLines(text) {
    return text.replace(/\r\n/g, '\n').split('\n').map((line) => {
      if (!line.trim() || getSectionTag(line)) return line;

      const groups = parseChordProLine(line);
      if (!groups.some((group) => group.chord)) return line;

      let lyricPosition = 0;
      let chordLine = '';
      let lyricLine = '';

      groups.forEach((group) => {
        if (group.chord) {
          const padding = ' '.repeat(Math.max(0, lyricPosition - chordLine.length));
          chordLine += padding + group.chord;
        }
        lyricLine += group.lyric || '';
        lyricPosition += (group.lyric || '').length;
      });

      return `${chordLine.trimEnd()}\n${lyricLine}`;
    }).join('\n');
  }

  function convertChordLinesToChordPro(text) {
    const lines = text.replace(/\u200B/g, '').replace(/\r\n/g, '\n').split('\n');
    const convertedLines = [];
    const warnings = [];
    const output = [];

    for (let index = 0; index < lines.length; index += 1) {
      const chordLine = lines[index];
      const chords = readChordLine(chordLine);
      const lyricLine = lines[index + 1];
      if (
        chords &&
        lyricLine !== undefined &&
        lyricLine.trim() &&
        !readChordLine(lyricLine) &&
        !/\[[^\]]+\]/.test(lyricLine)
      ) {
        output.push(insertChordsAtPositions(lyricLine, chords));
        convertedLines.push(index);
        index += 1;
      } else {
        const hasNoLyricsBelow = lyricLine === undefined
          || !lyricLine.trim()
          || Boolean(getSectionTag(lyricLine))
          || Boolean(readChordLine(lyricLine));
        if (chords && hasNoLyricsBelow) {
          output.push(chords.map(({ chord }) => `[${chord}]`).join(' '));
          continue;
        }

        output.push(chordLine);
        if (looksLikeChordLine(chordLine)) {
          const reason = !chords
            ? 'contiene un acorde que no pude reconocer'
            : 'no tiene una línea de letra compatible debajo';
          warnings.push(`Línea ${index + 1}: ${reason}.`);
        }
      }
    }

    return { text: output.join('\n'), convertedCount: convertedLines.length, warnings };
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[character]);
  }

  function normalizeSongBankValue(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
  }

  function getSongBankPortableId(song) {
    return song.portableId || song.id;
  }

  function parseSimpleSongBankDocument(lines) {
    const entries = [];
    const fileErrors = [];
    let blockLines = [];
    let pendingBlankLines = 0;

    const addEntry = () => {
      const block = blockLines.join('\n').trim();
      blockLines = [];
      pendingBlankLines = 0;
      if (!block) return;

      const blockContent = block.split('\n');
      const title = blockContent.shift().trim();
      const lyrics = blockContent.join('\n').trim();
      const errors = [];
      const warnings = [
        'Se asignaron tono C y categoría Cancionero como valores provisionales; edita la canción para completar sus datos.'
      ];

      if (!title) errors.push('Falta el título.');
      if (!lyrics) errors.push('Falta la letra después del título.');

      const conversion = convertChordLinesToChordPro(lyrics);
      warnings.push(...conversion.warnings);
      entries.push({
        title: title || `Canción ${entries.length + 1}`,
        errors,
        warnings,
        song: errors.length ? null : {
          title,
          category: 'Eventos',
          repertoireType: 'secular',
          genre: 'Otro',
          moment: '',
          baseKey: 'C',
          artist: '',
          capo: 0,
          notes: '',
          chordPro: conversion.text,
          lyricsInputMode: 'convert',
          lyricsSource: lyrics,
          portableId: '',
          needsReview: true
        }
      });
    };

    lines.forEach((line) => {
      if (!line.trim()) {
        if (blockLines.length) {
          pendingBlankLines += 1;
          if (pendingBlankLines >= 5) addEntry();
        }
        return;
      }

      if (pendingBlankLines) {
        blockLines.push(...Array(pendingBlankLines).fill(''));
        pendingBlankLines = 0;
      }
      blockLines.push(line);
    });
    addEntry();

    if (!entries.length) {
      fileErrors.push('El archivo no contiene canciones. Escribe el título en una línea y la letra debajo.');
    }
    return { entries, fileErrors };
  }

  function parseSongBankDocument(source) {
    const lines = String(source || '')
      .replace(/^\uFEFF/, '')
      .replace(/\u200B/g, '')
      .replace(/\r\n?/g, '\n')
      .split('\n');
    const hasSongMarkers = lines.some((line) => (
      /^===\s*(?:CANCI[ÓO]N|FIN\s+CANCI[ÓO]N)\s*===$/i.test(line.trim())
    ));
    if (!hasSongMarkers) return parseSimpleSongBankDocument(lines);

    const entries = [];
    const fileErrors = [];
    const beginMarker = /^===\s*CANCI[ÓO]N\s*===$/i;
    const endMarker = /^===\s*FIN\s+CANCI[ÓO]N\s*===$/i;
    const fieldNames = {
      titulo: 'title',
      tono: 'baseKey',
      categoria: 'category',
      parte: 'moment',
      genero: 'genre',
      artista: 'artist',
      cejilla: 'capo',
      notas: 'notes',
      id: 'portableId',
      revision: 'revision'
    };
    const validKeys = new Set(
      Array.from(document.querySelectorAll('#new-key option')).map((option) => option.value)
    );

    let lineIndex = 0;
    while (lineIndex < lines.length) {
      if (!lines[lineIndex].trim()) {
        lineIndex += 1;
        continue;
      }
      if (!beginMarker.test(lines[lineIndex].trim())) {
        fileErrors.push(`Línea ${lineIndex + 1}: se esperaba "=== CANCIÓN ===".`);
        lineIndex += 1;
        continue;
      }

      const startLine = lineIndex + 1;
      const metadata = {};
      const warnings = [];
      const errors = [];
      let lyricHeader = null;
      lineIndex += 1;
      while (lineIndex < lines.length && !endMarker.test(lines[lineIndex].trim())) {
        const currentLine = lines[lineIndex].trim();
        const matchedLyricHeader = currentLine.match(/^letra\s*:\s*(.*)$/i);
        if (matchedLyricHeader) {
          lyricHeader = matchedLyricHeader;
          lineIndex += 1;
          break;
        }
        if (!currentLine) {
          lineIndex += 1;
          while (lineIndex < lines.length && !lines[lineIndex].trim()) lineIndex += 1;
          if (lineIndex < lines.length && !endMarker.test(lines[lineIndex].trim())) {
            lyricHeader = lines[lineIndex].trim().match(/^letra\s*:\s*(.*)$/i);
            if (lyricHeader) lineIndex += 1;
          }
          break;
        }
        const fieldMatch = lines[lineIndex].match(/^\s*([^:]+)\s*:\s*(.*?)\s*$/);
        if (fieldMatch) {
          const field = fieldNames[normalizeSongBankValue(fieldMatch[1])];
          if (field) metadata[field] = fieldMatch[2];
          else warnings.push(`Campo no reconocido: ${fieldMatch[1].trim()}.`);
        } else {
          warnings.push(`Línea ${lineIndex + 1}: se tomó como inicio de la letra.`);
          break;
        }
        lineIndex += 1;
      }

      if (lineIndex >= lines.length || endMarker.test(lines[lineIndex].trim())) {
        errors.push('Falta el texto de la letra antes del cierre de la canción.');
        while (lineIndex < lines.length && !endMarker.test(lines[lineIndex].trim())) lineIndex += 1;
        if (lineIndex < lines.length) lineIndex += 1;
        entries.push({ title: metadata.title || `Bloque desde línea ${startLine}`, errors, warnings });
        continue;
      }

      const lyricsLines = lyricHeader && lyricHeader[1] ? [lyricHeader[1]] : [];
      while (lineIndex < lines.length && !endMarker.test(lines[lineIndex].trim())) {
        lyricsLines.push(lines[lineIndex]);
        lineIndex += 1;
      }
      const hasEndMarker = lineIndex < lines.length;
      if (hasEndMarker) lineIndex += 1;
      else errors.push('Falta "=== FIN CANCIÓN ===".');

      const title = String(metadata.title || '').trim();
      const categoryValue = normalizeSongBankValue(metadata.category);
      const category = ['misa', 'misas'].includes(categoryValue)
        ? 'Misas'
        : ['religioso', 'religioso/gral', 'religioso general'].includes(categoryValue)
          ? RELIGIOUS_GENERAL_CATEGORY
          : ['evento', 'eventos', 'cancionero'].includes(categoryValue)
            ? 'Eventos'
            : '';
      const baseKey = String(metadata.baseKey || '').trim();
      const lyrics = lyricsLines.join('\n').trim();

      if (!title) errors.push('Falta el título.');
      if (!validKeys.has(baseKey)) errors.push(`Tono inválido o faltante: ${baseKey || 'sin tono'}.`);
      if (!category) errors.push(`Categoría inválida o faltante: ${metadata.category || 'sin categoría'}.`);
      if (!lyrics) errors.push('Falta la letra.');

      let moment = '';
      if (category === 'Misas') {
        const matchedPart = MASS_PARTS.find((part) => (
          normalizeSongBankValue(part) === normalizeSongBankValue(metadata.moment)
        ));
        if (matchedPart) moment = matchedPart;
        else {
          moment = MASS_PARTS[0];
          warnings.push(`Parte faltante o no reconocida; se asignó "${moment}".`);
        }
      } else if (category === RELIGIOUS_GENERAL_CATEGORY) {
        moment = RELIGIOUS_GENERAL_MOMENT;
      }

      let capo = 0;
      if (metadata.capo !== undefined && metadata.capo !== '') {
        const parsedCapo = Number(metadata.capo);
        if (Number.isInteger(parsedCapo) && parsedCapo >= 0 && parsedCapo <= 12) capo = parsedCapo;
        else warnings.push('Cejilla inválida; se asignó 0.');
      }

      const portableId = String(metadata.portableId || '').trim();
      if (portableId && !/^[a-z0-9_-]{1,120}$/i.test(portableId)) {
        warnings.push('ID de archivo inválido; se generará uno nuevo.');
      }

      const conversion = convertChordLinesToChordPro(lyrics);
      warnings.push(...conversion.warnings);
      const scope = category === 'Eventos' ? 'secular' : 'religioso';
      const genre = String(metadata.genre || '').trim() || (
        category === 'Misas' ? 'Litúrgico' : category === 'Eventos' ? 'Otro' : 'Otro religioso'
      );

      entries.push({
        title: title || `Bloque desde línea ${startLine}`,
        errors,
        warnings,
        song: errors.length ? null : {
          title,
          category,
          repertoireType: scope,
          genre,
          moment,
          baseKey,
          artist: String(metadata.artist || '').trim(),
          capo,
          notes: String(metadata.notes || '').trim(),
          chordPro: conversion.text,
          lyricsInputMode: 'convert',
          lyricsSource: lyrics,
          portableId: /^[a-z0-9_-]{1,120}$/i.test(portableId) ? portableId : '',
          needsReview: true
        }
      });
    }

    if (!entries.length && !fileErrors.length) {
      fileErrors.push('El archivo no contiene bloques de canciones.');
    }
    return { entries, fileErrors };
  }

  function serializeSongBank(songsToExport) {
    const safeField = (value) => String(value || '').replace(/\r?\n/g, ' ').trim();
    return songsToExport.slice().sort((a, b) => (
      a.category.localeCompare(b.category, 'es') || a.title.localeCompare(b.title, 'es')
    )).map((song) => {
      const lyrics = song.lyricsInputMode === 'convert' && song.lyricsSource
        ? song.lyricsSource
        : convertChordProToChordLines(song.chordPro || '');
      const category = song.category === 'Eventos' ? 'Cancionero' : song.category;
      return [
        '=== CANCIÓN ===',
        `ID: ${safeField(getSongBankPortableId(song))}`,
        `Título: ${safeField(song.title)}`,
        `Tono: ${safeField(song.baseKey)}`,
        `Categoría: ${safeField(category)}`,
        `Parte: ${safeField(song.moment)}`,
        `Género: ${safeField(song.genre)}`,
        `Artista: ${safeField(song.artist)}`,
        `Cejilla: ${Number(song.capo) || 0}`,
        `Notas: ${safeField(song.notes)}`,
        `Revisión: ${song.needsReview ? 'Pendiente' : 'Revisada'}`,
        '',
        'Letra:',
        String(lyrics || '').trim(),
        '=== FIN CANCIÓN ==='
      ].join('\n');
    }).join('\n\n') + '\n';
  }

  function getSongBankImportMatch(entry) {
    const incoming = entry.song;
    if (incoming.portableId) {
      const byId = songs.find((song) => getSongBankPortableId(song) === incoming.portableId);
      if (byId) {
        return {
          type: byId.category === incoming.category ? 'id-match' : 'category-conflict',
          song: byId
        };
      }
    }

    const title = normalizeSongBankValue(incoming.title);
    const byTitle = songs.find((song) => (
      song.category === incoming.category && normalizeSongBankValue(song.title) === title
    ));
    return byTitle ? { type: 'title-duplicate', song: byTitle } : { type: 'new', song: null };
  }

  function setSongBankStatus(message, kind) {
    const status = document.getElementById('song-bank-status');
    status.textContent = message;
    status.dataset.kind = kind || 'normal';
  }

  function showSongBankActions() {
    document.getElementById('song-bank-actions').hidden = false;
    document.getElementById('song-bank-preview').hidden = true;
    document.getElementById('song-bank-preview-actions').hidden = true;
    document.getElementById('song-bank-update-option').hidden = true;
    document.getElementById('song-bank-update-matches').checked = false;
    document.getElementById('song-bank-preview-list').replaceChildren();
    pendingSongBankImport = null;
  }

  function updateSongBankImportButton() {
    if (!pendingSongBankImport) return;
    const updateMatches = document.getElementById('song-bank-update-matches').checked;
    const count = pendingSongBankImport.entries.filter((entry) => (
      entry.song && (
        getSongBankImportMatch(entry).type === 'new' ||
        (updateMatches && getSongBankImportMatch(entry).type === 'id-match')
      )
    )).length;
    const confirmButton = document.getElementById('btn-confirm-song-import');
    confirmButton.disabled = count === 0;
    confirmButton.textContent = count
      ? `Importar ${count} canción${count === 1 ? '' : 'es'}`
      : 'Sin canciones para importar';
  }

  function renderSongBankPreview(parsed, fileName) {
    pendingSongBankImport = parsed;
    const previewList = document.getElementById('song-bank-preview-list');
    previewList.replaceChildren();

    let validCount = 0;
    let warningCount = 0;
    let idMatchCount = 0;
    let duplicateCount = 0;
    let errorCount = parsed.fileErrors.length;

    parsed.entries.forEach((entry) => {
      const item = document.createElement('li');
      item.className = 'song-bank-preview-item';
      const title = document.createElement('span');
      title.textContent = entry.title;
      const status = document.createElement('span');
      let label = '';

      if (entry.errors.length || !entry.song) {
        errorCount += entry.errors.length || 1;
        label = 'No se importará';
        status.className = 'is-error';
      } else {
        validCount += 1;
        warningCount += entry.warnings.length;
        const match = getSongBankImportMatch(entry);
        if (match.type === 'new') {
          label = entry.warnings.length ? 'Nueva · revisar formato' : 'Nueva · revisar';
        } else if (match.type === 'id-match') {
          idMatchCount += 1;
          label = 'Coincide por ID · omitida';
        } else if (match.type === 'category-conflict') {
          duplicateCount += 1;
          label = 'Categoría distinta · omitida';
          status.className = 'is-warning';
        } else {
          duplicateCount += 1;
          label = 'Título repetido · omitida';
          status.className = 'is-warning';
        }
      }

      status.textContent = label;
      item.append(title, status);
      previewList.appendChild(item);

      if (entry.warnings.length) {
        const warning = document.createElement('li');
        warning.className = 'song-bank-preview-item';
        warning.textContent = entry.warnings.join(' ');
        warning.classList.add('is-warning');
        previewList.appendChild(warning);
      }
      if (entry.errors.length) {
        const error = document.createElement('li');
        error.className = 'song-bank-preview-item is-error';
        error.textContent = entry.errors.join(' ');
        previewList.appendChild(error);
      }
    });

    parsed.fileErrors.forEach((message) => {
      const error = document.createElement('li');
      error.className = 'song-bank-preview-item is-error';
      error.textContent = message;
      previewList.appendChild(error);
    });

    const summary = [
      `${validCount} ${validCount === 1 ? 'canción reconocida' : 'canciones reconocidas'} en ${fileName}.`,
      warningCount ? `${warningCount} ${warningCount === 1 ? 'aviso' : 'avisos'} de formato.` : '',
      errorCount ? `${errorCount} ${errorCount === 1 ? 'error' : 'errores'} que se omitirán.` : '',
      duplicateCount ? `${duplicateCount} ${duplicateCount === 1 ? 'duplicado' : 'duplicados'} que se omitirán.` : '',
      idMatchCount ? `${idMatchCount} ${idMatchCount === 1 ? 'coincidencia' : 'coincidencias'} por ID; ${idMatchCount === 1 ? 'se omitirá' : 'se omitirán'} salvo que elijas actualizarlas.` : ''
    ].filter(Boolean).join(' ');
    document.getElementById('song-bank-preview-summary').textContent = summary;
    document.getElementById('song-bank-update-option').hidden = idMatchCount === 0;
    document.getElementById('song-bank-actions').hidden = true;
    document.getElementById('song-bank-preview').hidden = false;
    document.getElementById('song-bank-preview-actions').hidden = false;
    setSongBankStatus('Vista previa lista. Confirma para importar las canciones válidas.', 'normal');
    updateSongBankImportButton();
  }

  function readSongBankFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') {
          reject(new Error('el archivo no contiene texto legible'));
          return;
        }
        resolve(reader.result);
      };
      reader.onerror = () => reject(reader.error || new Error('falló la lectura del archivo'));
      reader.readAsText(file, 'UTF-8');
    });
  }

  function createImportedSongId() {
    let id = '';
    do {
      id = `import-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
    } while (songs.some((song) => song.id === id));
    return id;
  }

  function importSongBank() {
    if (!pendingSongBankImport) return;
    const previousSongs = songs.slice();
    const updateMatches = document.getElementById('song-bank-update-matches').checked;
    let added = 0;
    let updated = 0;
    let skipped = 0;

    pendingSongBankImport.entries.forEach((entry) => {
      if (!entry.song || entry.errors.length) return;
      const match = getSongBankImportMatch(entry);
      if (match.type === 'id-match') {
        if (!updateMatches) {
          skipped += 1;
          return;
        }
        const existingIndex = songs.findIndex((song) => song.id === match.song.id);
        if (existingIndex < 0) {
          skipped += 1;
          return;
        }
        const existing = songs[existingIndex];
        songs[existingIndex] = normalizeSong(Object.assign({}, existing, entry.song, {
          id: existing.id,
          portableId: existing.portableId || entry.song.portableId || existing.id,
          needsReview: true
        }));
        savedSetlists.forEach((setlist) => {
          if (!Array.isArray(setlist.songIds)) return;
          setlist.songIds = setlist.songIds.map((setlistEntry) => (
            getSetlistEntryId(setlistEntry) === existing.id
              ? { songId: existing.id, moment: songs[existingIndex].moment, genre: songs[existingIndex].genre }
              : setlistEntry
          ));
        });
        updated += 1;
        return;
      }

      if (match.type !== 'new') {
        skipped += 1;
        return;
      }

      const id = createImportedSongId();
      const portableId = entry.song.portableId || id;
      songs.unshift(normalizeSong(Object.assign({}, entry.song, {
        id,
        portableId,
        needsReview: true
      })));
      added += 1;
    });

    if (!added && !updated) {
      setSongBankStatus('No se agregaron canciones: revisa los duplicados o errores del archivo.', 'warning');
      return;
    }

    if (!saveState()) {
      songs = previousSongs;
      renderCatalog();
      renderSetlist();
      renderStage();
      updateLobbyCounts();
      setSongBankStatus('No se pudieron guardar los cambios. Revisa el almacenamiento disponible e inténtalo otra vez.', 'error');
      return;
    }

    renderCatalog();
    renderSetlist();
    renderStage();
    updateLobbyCounts();
    showSongBankActions();
    setSongBankStatus(
      `${added} ${added === 1 ? 'canción agregada' : 'canciones agregadas'} para revisar; `
      + `${updated} ${updated === 1 ? 'canción actualizada' : 'canciones actualizadas'}; `
      + `${skipped} ${skipped === 1 ? 'duplicado omitido' : 'duplicados omitidos'}.`,
      'success'
    );
  }

  function exportSongBank() {
    if (!songs.length) {
      setSongBankStatus('No hay canciones para exportar.', 'warning');
      return;
    }
    try {
      const blob = new Blob([serializeSongBank(songs)], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `repertorio-${new Date().toISOString().slice(0, 10)}.txt`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setSongBankStatus(`${songs.length} canción(es) preparadas para descargar.`, 'success');
    } catch (error) {
      setSongBankStatus(`No se pudo crear el archivo: ${error.message}`, 'error');
    }
  }

  function setChordConvertStatus(message, isWarning) {
    const status = document.getElementById('chord-convert-status');
    status.textContent = message;
    status.classList.toggle('is-warning', Boolean(isWarning));
    status.dataset.liveWarning = String(Boolean(isWarning));
  }

  function syncEditorLyricsMode() {
    const mode = document.getElementById('lyrics-input-mode').value;
    const isConvertMode = mode === 'convert';
    const convertButton = document.getElementById('btn-convert-chords');
    const help = document.getElementById('lyrics-input-help');
    const textareaLabel = document.getElementById('lyrics-textarea-label');
    const textarea = document.getElementById('new-chordpro');

    convertButton.hidden = false;
    help.textContent = isConvertMode
      ? 'Pega los acordes encima de cada línea de letra (por ejemplo, D9, Cmaj7 o C7maj). Al convertir, se avisará si alguna línea queda sin interpretar.'
      : 'Pega ChordPro o usa la conversión para acomodar líneas de acordes encima de la letra.';
    textareaLabel.textContent = isConvertMode
      ? 'Acordes en una línea y letra debajo'
      : 'Letra en ChordPro';
    textarea.placeholder = isConvertMode
      ? 'G       Em\\nCaminemos por la vida'
      : '[G]Caminemos juntos [Em]por la vida...';
  }

  function renderEditorPreview() {
    const canvas = document.getElementById('editor-preview-canvas');
    const textarea = document.getElementById('new-chordpro');
    if (!canvas || !textarea) return;

    canvas.innerHTML = '';
    const mode = document.getElementById('lyrics-input-mode').value;
    const conversion = mode === 'convert'
      ? convertChordLinesToChordPro(textarea.value)
      : { text: textarea.value, warnings: [] };
    if (conversion.warnings.length) {
      setChordConvertStatus(conversion.warnings.join(' '), true);
    } else if (document.getElementById('chord-convert-status').dataset.liveWarning === 'true') {
      setChordConvertStatus('', false);
    }

    const content = conversion.text.trim();
    if (!content) {
      const empty = document.createElement('p');
      empty.className = 'panel-subtitle';
      empty.textContent = 'La vista previa de la letra aparecerá aquí.';
      canvas.appendChild(empty);
      return;
    }

    content.split(/\n\s*\n/).forEach((verseText) => {
      const verse = document.createElement('div');
      verse.className = 'preview-verse';

      verseText.split('\n').forEach((line) => {
        const sectionTag = getSectionTag(line);
        if (sectionTag) {
          const label = document.createElement('span');
          label.className = 'verse-label';
          label.textContent = sectionTag;
          verse.appendChild(label);
          return;
        }

        const row = document.createElement('div');
        const groups = parseChordProLine(line);
        const chordOnly = isChordOnlyLine(groups);
        row.className = `chord-row${chordOnly ? ' is-chord-only' : ''}`;
        groups.forEach((group) => {
          const syllable = document.createElement('span');
          syllable.className = 'syllable-group';

          const chord = document.createElement('span');
          chord.className = 'chord-slot';
          chord.textContent = group.chord;

          const lyric = document.createElement('span');
          lyric.className = 'lyric-slot';
          lyric.textContent = chordOnly ? '' : group.lyric || ' ';

          syllable.append(chord, lyric);
          row.appendChild(syllable);
        });
        verse.appendChild(row);
      });

      canvas.appendChild(verse);
    });
  }

  function renderStage() {
    const song = songs.find((s) => s.id === state.currentSongId) || songs[0];
    const songId = song ? song.id : null;
    if (songId !== renderedMetronomeSongId) {
      stopMetronome();
      closeMetronomeSettings();
      renderedMetronomeSongId = songId;
    }
    renderMetronomeUI(song);
    const editButton = document.getElementById('btn-edit-stage-song');
    const fontDown = document.getElementById('font-down');
    const fontUp = document.getElementById('font-up');
    state.lyricSize = Math.max(16, Math.min(48, state.lyricSize));

    if (fontDown) {
      fontDown.disabled = state.lyricSize <= 16;
      fontDown.title = `Reducir letra (${state.lyricSize}px)`;
      fontDown.setAttribute('aria-label', `Reducir letra, tamaño actual ${state.lyricSize} píxeles`);
    }
    if (fontUp) {
      fontUp.disabled = state.lyricSize >= 48;
      fontUp.title = `Aumentar letra (${state.lyricSize}px)`;
      fontUp.setAttribute('aria-label', `Aumentar letra, tamaño actual ${state.lyricSize} píxeles`);
    }
    if (!song) {
      document.getElementById('song-title').textContent = 'Sin canciones';
      document.getElementById('song-meta').textContent = '';
      document.getElementById('song-review-status').hidden = true;
      document.getElementById('song-notes').hidden = true;
      document.getElementById('current-key').textContent = '—';
      document.getElementById('meta-key').textContent = '—';
      document.getElementById('meta-capo').textContent = '0';
      document.getElementById('verses-container').innerHTML = '';
      if (editButton) editButton.disabled = true;
      return;
    }
    if (editButton) editButton.disabled = false;

    const activeKey = transposeChord(song.baseKey, state.semitoneOffset);
    document.getElementById('song-title').textContent = song.title;
    document.getElementById('song-meta').textContent = [song.artist, song.meta, song.genre || song.category]
      .filter(Boolean)
      .join(' · ');
    const reviewStatus = document.getElementById('song-review-status');
    reviewStatus.textContent = 'Pendiente de revisión';
    reviewStatus.hidden = !song.needsReview;
    const notes = document.getElementById('song-notes');
    notes.textContent = song.notes || '';
    notes.hidden = !song.notes;
    document.getElementById('current-key').textContent = activeKey;
    document.getElementById('meta-key').textContent = activeKey;
    document.getElementById('meta-capo').textContent = String(song.capo || 0);

    document.documentElement.style.setProperty('--lyric-size', state.lyricSize + 'px');
    document.documentElement.style.setProperty('--chord-size', Math.max(16, state.lyricSize - 8) + 'px');

    const verses = song.chordPro.split(/\n\s*\n/);
    const container = document.getElementById('verses-container');
    container.innerHTML = '';

    verses.forEach((verseText, vIndex) => {
      const section = document.createElement('section');
      section.className = 'verse-card' + (vIndex === 0 ? ' is-active-verse' : '');

      const label = document.createElement('span');
      label.className = 'verse-label';
      label.textContent = vIndex === 0 ? 'Estrofa I · En curso' : `Sección ${vIndex + 1}`;
      section.appendChild(label);

      verseText.split('\n').forEach((line) => {
        const sectionTag = getSectionTag(line);
        if (sectionTag) {
          const tagLabel = document.createElement('span');
          tagLabel.className = 'verse-label section-tag-label';
          tagLabel.textContent = sectionTag;
          section.appendChild(tagLabel);
          return;
        }

        const row = document.createElement('div');
        const groups = parseChordProLine(line);
        const chordOnly = isChordOnlyLine(groups);
        row.className = `chord-row${chordOnly ? ' is-chord-only' : ''}`;

        groups.forEach((grp) => {
          const wrap = document.createElement('span');
          wrap.className = 'syllable-group';

          const chordEl = document.createElement('span');
          chordEl.className = 'chord-slot';
          chordEl.textContent = grp.chord ? transposeChord(grp.chord, state.semitoneOffset) : '';

          const lyricEl = document.createElement('span');
          lyricEl.className = 'lyric-slot';
          lyricEl.textContent = chordOnly ? '' : grp.lyric || ' ';

          wrap.appendChild(chordEl);
          wrap.appendChild(lyricEl);
          row.appendChild(wrap);
        });

        section.appendChild(row);
      });

      container.appendChild(section);
    });
  }

  function updateCatalogHeaderUI() {
    const titleEl = document.getElementById('catalog-panel-title');
    const noteEl = document.getElementById('catalog-scope-note');
    const fullNoteEl = noteEl && noteEl.querySelector('.catalog-scope-note-full');
    const compactNoteEl = noteEl && noteEl.querySelector('.catalog-scope-note-compact');
    const pillEl = document.getElementById('repertoire-pill-tag');
    const setScopeNote = (fullText, compactText) => {
      if (fullNoteEl) fullNoteEl.textContent = fullText;
      else if (noteEl) noteEl.textContent = fullText;
      if (compactNoteEl) compactNoteEl.textContent = compactText;
    };

    if (state.catalogScope === 'all') {
      if (titleEl) titleEl.textContent = 'Repertorio General';
      setScopeNote('Mostrando temas religiosos y del cancionero', 'Religioso · Cancionero');
      if (pillEl) pillEl.textContent = 'Repertorio General';
      return;
    }

    const activeScope = getCategoryScope(state.category);
    if (titleEl) {
      titleEl.textContent = activeScope === 'religioso' ? 'Catálogo Religioso' : 'Cancionero';
    }
    const fullNote = activeScope === 'religioso'
      ? 'Cantos de misa y repertorio religioso general'
      : 'Cafés, bodas, rancheras, trova y más';
    const compactNote = activeScope === 'religioso'
      ? 'Religioso'
      : 'Cancionero';
    setScopeNote(fullNote, compactNote);
    if (pillEl) pillEl.textContent = activeScope === 'religioso' ? 'Religioso' : 'Cancionero';
  }

  function syncCatalogGenreFilter() {
    const filterSelect = document.getElementById('catalog-genre-filter');
    if (!filterSelect) return;

    const expectedScope = getCategoryScope(state.category);
    const genres = Array.from(new Set(
      songs
        .filter((song) => state.catalogScope === 'all' || getSongScope(song) === expectedScope)
        .map((song) => song.genre)
        .filter(Boolean)
    )).sort((a, b) => a.localeCompare(b, 'es'));

    if (state.genreFilter && !genres.includes(state.genreFilter)) {
      state.genreFilter = '';
    }

    filterSelect.innerHTML = '';
    const allOption = document.createElement('option');
    allOption.value = '';
    allOption.textContent = 'Todos los géneros';
    filterSelect.appendChild(allOption);

    genres.forEach((genre) => {
      const option = document.createElement('option');
      option.value = genre;
      option.textContent = genre;
      filterSelect.appendChild(option);
    });
    filterSelect.value = state.genreFilter;
  }

  function getCatalogTitleLetter(title) {
    const initial = String(title || '').replace(/\u200B/g, '').trim().charAt(0).toLocaleUpperCase('es');
    if (initial === 'Ñ') return 'Ñ';
    const normalized = initial.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return /^[A-Z]$/.test(normalized) ? normalized : '#';
  }

  function renderCatalog() {
    updateCatalogHeaderUI();
    syncCatalogGenreFilter();
    const searchInput = document.getElementById('search-input');
    if (searchInput && searchInput.value !== state.search) searchInput.value = state.search;

    const q = state.search.trim().toLowerCase();
    const expectedScope = getCategoryScope(state.category);
    const filtered = songs.filter((s) => {
      if (state.catalogScope !== 'all' && getSongScope(s) !== expectedScope) {
        return false;
      }
      if (state.genreFilter && s.genre !== state.genreFilter) {
        return false;
      }
      const hay = [s.title, s.artist, s.notes, s.meta, s.baseKey, s.genre, s.category, s.chordPro]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return !q || hay.includes(q);
    });

    filtered.sort((a, b) => {
      if (state.sortBy === 'genre') {
        const gA = (a.genre || a.category || '').localeCompare(b.genre || b.category || '', 'es');
        return gA !== 0 ? gA : a.title.localeCompare(b.title, 'es');
      }
      const letterOrder = getCatalogTitleLetter(a.title).localeCompare(getCatalogTitleLetter(b.title), 'es');
      if (letterOrder !== 0) return letterOrder;
      return a.title.localeCompare(b.title, 'es');
    });
    catalogSongIds = filtered.map((song) => song.id);

    const sortLabel = document.getElementById('sort-mode-label');
    if (sortLabel) sortLabel.textContent = state.sortBy === 'genre' ? 'Género' : 'Nombre';

    const list = document.getElementById('catalog-list');
    list.innerHTML = '';
    document.getElementById('catalog-count').textContent = `${filtered.length} temas`;

    if (!filtered.length) {
      const emptyEl = document.createElement('p');
      emptyEl.className = 'panel-subtitle';
      emptyEl.textContent = state.catalogScope === 'all'
        ? 'No hay canciones que coincidan con la búsqueda.'
        : expectedScope === 'religioso'
          ? 'No hay cantos religiosos que coincidan con este filtro.'
          : 'No hay canciones que coincidan con este filtro.';
      list.appendChild(emptyEl);
      return;
    }

    let previousLetter = '';
    filtered.forEach((song) => {
      if (state.sortBy === 'name') {
        const letter = getCatalogTitleLetter(song.title);
        if (letter !== previousLetter) {
          const heading = document.createElement('h3');
          heading.className = 'catalog-letter-heading';
          heading.textContent = letter;
          if (letter === '#') heading.setAttribute('aria-label', 'Otros títulos');
          list.appendChild(heading);
          previousLetter = letter;
        }
      }

      const card = document.createElement('article');
      card.className = 'catalog-card';
      const cardMeta = escapeHtml([song.genre, song.meta].filter(Boolean).join(' · '));
      const songId = escapeHtml(song.id);
      const songTitle = escapeHtml(song.title);
      const baseKey = escapeHtml(song.baseKey);
      const activeSetlist = activeMobilePanel === 'setlist' ? getCurrentSetlist() : null;
      const alreadyAdded = activeSetlist && Array.isArray(activeSetlist.songIds) &&
        activeSetlist.songIds.some((entry) => getSetlistEntryId(entry) === song.id);
      const allowDuplicates = activeSetlist && activeSetlist.allowDuplicates === true;
      const addButton = activeSetlist
        ? `<button type="button" class="add-to-active-set-btn${alreadyAdded && !allowDuplicates ? ' is-added' : ''}"
              data-id="${songId}" aria-label="${alreadyAdded && !allowDuplicates ? 'Agregada' : `Agregar ${songTitle} al set list`}"
              title="${alreadyAdded && !allowDuplicates ? 'Agregada al set list' : 'Agregar al set list'}"
              ${alreadyAdded && !allowDuplicates ? 'disabled' : ''}>
              <span class="material-symbols-outlined">${alreadyAdded && !allowDuplicates ? 'check' : 'add'}</span>
              <span>${alreadyAdded && !allowDuplicates ? 'Agregada' : 'Agregar'}</span>
            </button>`
        : `<button type="button" class="circle-btn add-song-btn" data-id="${songId}" aria-label="Agregar ${songTitle}">
             <span class="material-symbols-outlined">add</span>
           </button>`;
      card.innerHTML = `
        <div>
          <button type="button" class="catalog-card-title open-catalog-song" data-id="${songId}" aria-label="Ver letra de ${songTitle}" title="Ver letra">
            ${songTitle}
          </button>
          <p class="catalog-card-meta">${cardMeta}</p>
          ${song.needsReview ? '<span class="catalog-review-badge"><span class="material-symbols-outlined" aria-hidden="true">pending_actions</span>Pendiente de revisión</span>' : ''}
        </div>
        <div class="catalog-card-actions">
          <span class="tone-chip">${baseKey}</span>
          <button type="button" class="circle-btn edit-song-btn" data-id="${songId}" aria-label="Editar ${songTitle}" title="Editar canción">
            <span class="material-symbols-outlined">edit</span>
          </button>
          ${addButton}
        </div>
      `;
      list.appendChild(card);
    });
  }

  function prepareSongForSetlist(song, category) {
    const scope = getSongScope(song);
    if (scope !== getCategoryScope(category)) {
      alert('Esta canción no pertenece al tipo de repertorio del set list.');
      return false;
    }

    if (category === 'Eventos') {
      const targetGenres = getEventCategories(
        songs.filter((candidate) => getSongScope(candidate) === 'secular')
      );
      if (targetGenres.includes(state.quickAddPart)) song.genre = state.quickAddPart;
      song.category = 'Eventos';
      song.moment = '';
    } else if (category === 'Misas') {
      if (MASS_PARTS.includes(state.quickAddPart)) song.moment = state.quickAddPart;
      else if (!MASS_PARTS.includes(song.moment)) song.moment = MASS_PARTS[0];
      song.category = 'Misas';
    } else {
      song.category = RELIGIOUS_GENERAL_CATEGORY;
      song.moment = RELIGIOUS_GENERAL_MOMENT;
    }
    return true;
  }

  function addSongToSetlist(song, setlist, switchToSetlist) {
    if (!Array.isArray(setlist.songIds)) setlist.songIds = [];
    if (setlist.allowDuplicates !== true &&
      setlist.songIds.some((entry) => getSetlistEntryId(entry) === song.id)) return false;
    if (!prepareSongForSetlist(song, setlist.category)) return false;

    setlist.songIds.push({
      songId: song.id,
      moment: song.moment,
      genre: song.genre
    });
    state.category = setlist.category;
    state.catalogScope = 'category';
    state.currentSetlistId = setlist.id;
    state.setlistsByCategory[setlist.category] = setlist.songIds.map(getSetlistEntryId);
    if (switchToSetlist) setActiveMobilePanel('setlist');
    syncTabs();
    renderSetlist();
    renderCatalog();
    saveState();
    return true;
  }

  function showSongAddPopover(button, song) {
    document.querySelectorAll('.song-add-popover').forEach((popover) => popover.remove());
    const card = button.closest('.catalog-card');
    if (!card) return;

    const popover = document.createElement('div');
    popover.className = 'song-add-popover';
    const heading = document.createElement('strong');
    heading.textContent = `Agregar “${song.title}”`;
    popover.appendChild(heading);

    const existing = savedSetlists.filter((setlist) => (
      isReligiousCategory(state.category)
        ? isReligiousCategory(setlist.category)
        : setlist.category === state.category
    ));
    const existingTitle = document.createElement('span');
    existingTitle.className = 'song-add-popover-label';
    existingTitle.textContent = 'Agregar a un set list existente';
    popover.appendChild(existingTitle);

    if (existing.length) {
      existing.forEach((setlist) => {
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'song-add-popover-option';
        option.setAttribute('data-add-song-to-setlist', setlist.id);
        option.setAttribute('data-song-id', song.id);
        const alreadyAdded = Array.isArray(setlist.songIds) &&
          setlist.songIds.some((entry) => getSetlistEntryId(entry) === song.id);
        if (alreadyAdded && setlist.allowDuplicates !== true) option.disabled = true;
        option.textContent = `${setlist.name}${alreadyAdded && setlist.allowDuplicates !== true ? ' · Agregada' : ''}`;
        popover.appendChild(option);
      });
    } else {
      const empty = document.createElement('span');
      empty.className = 'song-add-popover-empty';
      empty.textContent = 'Aún no hay set lists en esta sección.';
      popover.appendChild(empty);
    }

    const createButton = document.createElement('button');
    createButton.type = 'button';
    createButton.className = 'song-add-popover-create';
    createButton.setAttribute('data-create-setlist-with-song', song.id);
    createButton.textContent = 'Crear nuevo set list con esta canción';
    popover.appendChild(createButton);
    card.appendChild(popover);
  }

  function openSongInStage(songId, songIds, returnPanel) {
    if (!songs.some((song) => song.id === songId)) return;
    state.currentSongId = songId;
    stageSongIds = songIds.slice();
    stageReturnPanel = returnPanel === 'catalog' ? 'catalog' : 'setlist';
    const returnLabel = stageReturnPanel === 'catalog' ? 'Volver a Música' : 'Volver al Set list';
    document.getElementById('stage-return-label').textContent = returnLabel;
    document.getElementById('btn-return-repertoire').setAttribute('aria-label', returnLabel);
    state.semitoneOffset = 0;
    renderStage();
    saveState();
    showView('view-stage');
  }

  function copyShareLink(type, id) {
    const isLocalHost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    if (location.protocol !== 'https:' && !isLocalHost) {
      window.OfflineSync.showMessage('Los enlaces compartidos requieren publicar la app en HTTPS o localhost.', 'error');
      return;
    }
    const url = new URL(location.href);
    url.searchParams.delete('song');
    url.searchParams.delete('setlist');
    url.searchParams.set(type, id);
    url.hash = '';
    const link = url.toString();
    if (!navigator.clipboard || !navigator.clipboard.writeText) {
      window.prompt('Copia este enlace:', link);
      return;
    }
    navigator.clipboard.writeText(link)
      .then(() => window.OfflineSync.showMessage('Enlace copiado. Sincroniza los cambios para que otros puedan abrirlo.', 'synced'))
      .catch((error) => {
        window.prompt(`No se pudo copiar automáticamente (${error.message}). Copia este enlace:`, link);
      });
  }

  function openSharedRoute(route) {
    if (route.type === 'song') {
      const song = songs.find((candidate) => candidate.id === route.id);
      if (!song) return false;
      showView('view-repertoire');
      openSongInStage(song.id, songs.map((candidate) => candidate.id), 'catalog');
      return true;
    }

    const setlist = savedSetlists.find((candidate) => candidate.id === route.id);
    if (!setlist) return false;
    state.category = setlist.category;
    state.catalogScope = 'category';
    state.currentSetlistId = setlist.id;
    state.setlistsByCategory[setlist.category] = Array.isArray(setlist.songIds)
      ? setlist.songIds.map(getSetlistEntryId)
      : [];
    setActiveMobilePanel('setlist');
    syncTabs();
    renderCatalog();
    renderSetlist();
    saveState();
    showView('view-repertoire');
    return true;
  }

  function openSharedUrl() {
    const params = new URLSearchParams(location.search);
    const songId = params.get('song');
    const setlistId = params.get('setlist');
    const route = songId
      ? { type: 'song', id: songId }
      : setlistId
        ? { type: 'setlist', id: setlistId }
        : null;
    if (!route || openSharedRoute(route)) return;

    window.OfflineSync.loadSharedRecord(route.type === 'song' ? 'songs' : 'setlists', route.id)
      .then(() => {
        if (!openSharedRoute(route)) {
          window.OfflineSync.showMessage('El enlace no corresponde a una canción o set list disponible.', 'error');
        }
      })
      .catch((error) => {
        window.OfflineSync.showMessage(`No se pudo abrir el enlace compartido: ${error.message}`, 'error');
      });
  }

  function applySyncedCollections(collections) {
    songs = collections.songs
      .filter((song) => !RETIRED_SONG_IDS.has(song.id))
      .map(normalizeSong);
    savedSetlists = collections.setlists
      .filter((setlist) => setlist && setlist.id)
      .map(normalizeSetlist);
    sanitizeSetlistsByScope();

    const activeSetlist = savedSetlists.find((setlist) => (
      setlist.id === state.currentSetlistId && setlist.category === state.category
    ));
    if (activeSetlist) {
      state.setlistsByCategory[activeSetlist.category] = Array.isArray(activeSetlist.songIds)
        ? activeSetlist.songIds.map(getSetlistEntryId)
        : [];
    } else if (state.currentSetlistId) {
      state.currentSetlistId = null;
    }

    syncTabs();
    updateLobbyCounts();
    renderCatalog();
    renderSetlist();
    renderStage();
    saveState();
  }

  function createSetlistRow(song, entry, choices, choiceType, order) {
    const row = document.createElement('div');
    row.className = 'setlist-item';
    const songTitle = escapeHtml(song.title);
    const songId = escapeHtml(song.id);
    const baseKey = escapeHtml(song.baseKey);

    let selectHtml = '';
    if (Array.isArray(choices) && choices.length) {
      const property = choiceType === 'genre' ? 'genre' : 'moment';
      const currentChoice = choices.includes(entry[property]) ? entry[property] : choices[0];
      const optionsHtml = choices
        .map((choice) => {
          const safeChoice = escapeHtml(choice);
          return `<option value="${safeChoice}" ${choice === currentChoice ? 'selected' : ''}>${safeChoice}</option>`;
        })
        .join('');
      const selectClass = choiceType === 'genre' ? 'genre-mini-select' : 'moment-mini-select';
      const label = choiceType === 'genre' ? 'Cambiar categoría' : 'Cambiar parte de Misa';
      selectHtml = `
        <select class="${selectClass}" data-index="${order - 1}" aria-label="${label} de ${songTitle}">
          ${optionsHtml}
        </select>
      `;
    }

    row.innerHTML = `
      <span class="setlist-item-order" aria-label="Orden ${order}">${order}</span>
      <div class="setlist-item-info">
        <p class="setlist-item-title open-from-setlist" data-id="${songId}">${songTitle}</p>
        <span class="setlist-item-tone">Tono ${baseKey}</span>
      </div>
      <div class="setlist-item-controls">
        ${selectHtml}
        <button type="button" class="circle-btn move-up-btn" data-index="${order - 1}" aria-label="Subir ${songTitle}">
          <span class="material-symbols-outlined">arrow_upward</span>
        </button>
        <button type="button" class="circle-btn move-down-btn" data-index="${order - 1}" aria-label="Bajar ${songTitle}">
          <span class="material-symbols-outlined">arrow_downward</span>
        </button>
        <button type="button" class="circle-btn is-danger remove-setlist-btn" data-index="${order - 1}" aria-label="Quitar ${songTitle}">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>
    `;
    return row;
  }

  function renderSetlistLibrary() {
    const groupsContainer = document.getElementById('setlist-groups');
    const titleEl = document.getElementById('setlist-panel-title');
    const subtitleEl = document.getElementById('setlist-subtitle');
    const countEl = document.getElementById('setlist-count');
    const saveBtn = document.getElementById('btn-save-setlist');
    const backBtn = document.getElementById('btn-load-setlist');
    const shareBtn = document.getElementById('btn-share-setlist');
    const settingsBtn = document.getElementById('btn-setlist-settings');
    const startBtn = document.getElementById('btn-start-stage');
    const grid = document.querySelector('.repertoire-grid');
    if (grid) grid.setAttribute('data-setlist-detail', 'false');
    document.getElementById('setlist-panel-title').hidden = false;
    document.getElementById('setlist-name-wrap').hidden = true;
    document.getElementById('btn-open-song-picker').hidden = true;
    closeSongPicker();

    const religiousView = isReligiousCategory(state.category);
    const categoryLabel = religiousView ? 'Religioso' : 'Cancionero';
    titleEl.textContent = `Set lists de ${categoryLabel}`;
    subtitleEl.textContent = religiousView
      ? 'Set lists de misa y religioso general'
      : 'Abre un set list o crea uno nuevo';
    const categorySetlists = savedSetlists.filter((setlist) => (
      religiousView
        ? isReligiousCategory(setlist.category)
        : setlist.category === state.category
    ));
    countEl.textContent = `${categorySetlists.length} set lists`;
    saveBtn.hidden = true;
    backBtn.hidden = true;
    shareBtn.hidden = true;
    settingsBtn.hidden = true;
    startBtn.hidden = true;

    const createBtn = document.getElementById('btn-create-setlist');
    createBtn.hidden = false;
    groupsContainer.innerHTML = '';

    if (!categorySetlists.length) {
      const emptyEl = document.createElement('p');
      emptyEl.className = 'panel-subtitle';
      emptyEl.textContent = religiousView
        ? 'Todavía no hay set lists. Usa + para crear uno de misa o religioso general.'
        : 'Todavía no hay set lists. Usa + para crear el primero.';
      groupsContainer.appendChild(emptyEl);
      return;
    }

    categorySetlists.forEach((setlist) => {
      const card = document.createElement('div');
      card.className = 'saved-setlist-card';
      card.setAttribute('role', 'group');
      card.setAttribute('aria-label', `Set list ${setlist.name}`);

      const openButton = document.createElement('button');
      openButton.type = 'button';
      openButton.className = 'saved-setlist-open';
      openButton.setAttribute('data-open-saved-setlist', setlist.id);
      const info = document.createElement('span');
      info.className = 'saved-setlist-info';
      const nameRow = document.createElement('span');
      nameRow.className = 'saved-setlist-name-row';
      const typeIcon = document.createElement('span');
      typeIcon.className = 'material-symbols-outlined saved-setlist-type-icon';
      typeIcon.setAttribute('aria-hidden', 'true');
      typeIcon.textContent = setlist.category === 'Misas'
        ? 'church'
        : isReligiousCategory(setlist.category)
          ? 'spa'
          : 'music_note';
      const name = document.createElement('strong');
      name.textContent = setlist.name;
      nameRow.append(typeIcon, name);
      const summary = document.createElement('small');
      const songCount = Array.isArray(setlist.songIds) ? setlist.songIds.length : 0;
      const setlistType = setlist.category === 'Misas'
        ? 'Misa'
        : isReligiousCategory(setlist.category)
          ? 'Religioso general'
          : 'Cancionero';
      summary.textContent = `${songCount} ${setlist.category === 'Misas' ? 'cantos' : 'canciones'} · ${setlistType}`;
      info.append(nameRow, summary);

      const icon = document.createElement('span');
      icon.className = 'material-symbols-outlined';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = 'chevron_right';
      openButton.append(info, icon);

      const actions = document.createElement('div');
      actions.className = 'saved-setlist-actions';
      [
        ['edit', 'Editar', 'edit'],
        ['clone', 'Clonar', 'content_copy'],
        ['delete', 'Eliminar', 'delete']
      ].forEach(([action, label, iconName]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `saved-setlist-action${action === 'delete' ? ' is-danger' : ''}`;
        button.setAttribute('data-setlist-action', action);
        button.setAttribute('data-setlist-id', setlist.id);
        button.setAttribute('aria-label', `${label} ${setlist.name}`);
        button.setAttribute('title', `${label} ${setlist.name}`);
        button.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">${iconName}</span>`;
        actions.appendChild(button);
      });

      card.append(openButton, actions);
      groupsContainer.appendChild(card);
    });
  }

  function renderSetlist() {
    if (!getCurrentSetlist()) {
      renderSetlistLibrary();
      return;
    }
    renderActiveSetlist();
  }

  function createSetlistId(category) {
    const baseId = `set-${category}-${Date.now()}`;
    let id = baseId;
    let suffix = 2;
    while (savedSetlists.some((setlist) => setlist.id === id)) {
      id = `${baseId}-${suffix}`;
      suffix += 1;
    }
    return id;
  }

  function getNewSetlistDefaultName(category) {
    if (category === 'Misas') return 'Misa nueva';
    if (isReligiousCategory(category)) return 'Set normal nuevo';
    return 'Set nuevo';
  }

  function openCreateSetlist(songId) {
    const categorySelect = document.getElementById('new-setlist-category');
    const categoryField = document.getElementById('new-setlist-category-field');
    const targetScope = state.category === 'Eventos' ? 'secular' : 'religioso';
    Array.from(categorySelect.options).forEach((option) => {
      const allowed = option.dataset.scope === targetScope;
      option.hidden = !allowed;
      option.disabled = !allowed;
    });
    const category = state.category === 'Eventos'
      ? 'Eventos'
      : state.category === 'Misas'
        ? 'Misas'
        : RELIGIOUS_GENERAL_CATEGORY;
    categorySelect.value = category;
    categoryField.hidden = state.category === 'Eventos';
    categorySelect.required = state.category !== 'Eventos';
    document.getElementById('new-setlist-name').value = getNewSetlistDefaultName(category);
    document.getElementById('modal-setlist-create').hidden = false;
    document.getElementById('new-setlist-name').focus();
    document.getElementById('new-setlist-name').select();
    pendingSongForNewSetlistId = songId || null;
  }

  function createSetlist(category, name, songId) {
    const setlist = {
      id: createSetlistId(category),
      name,
      category,
      songIds: [],
      allowDuplicates: false
    };
    savedSetlists.push(setlist);
    if (songId) {
      const song = songs.find((candidate) => candidate.id === songId);
      if (song) {
        addSongToSetlist(song, setlist, true);
        return;
      }
    }

    state.category = category;
    state.currentSetlistId = setlist.id;
    state.setlistsByCategory[category] = [];
    setActiveMobilePanel('setlist');
    renderSetlist();
    renderCatalog();
    saveState();
  }

  function openSavedSetlist(setlist, focusName) {
    state.category = setlist.category;
    state.catalogScope = 'category';
    state.currentSetlistId = setlist.id;
    state.setlistsByCategory[setlist.category] = Array.isArray(setlist.songIds)
      ? setlist.songIds.map(getSetlistEntryId)
      : [];
    syncTabs();
    renderCatalog();
    renderSetlist();
    setActiveMobilePanel('setlist');
    saveState();
    if (focusName) document.getElementById('setlist-name-input').focus();
  }

  function cloneSetlist(setlist) {
    const clone = Object.assign({}, setlist, {
      id: createSetlistId(setlist.category),
      name: `${setlist.name} (copia)`,
      songIds: Array.isArray(setlist.songIds)
        ? setlist.songIds.map((entry) => (
            typeof entry === 'string'
              ? { songId: entry, moment: '', genre: '' }
              : Object.assign({}, entry)
          ))
        : []
    });
    savedSetlists.push(clone);
    openSavedSetlist(clone);
  }

  function deleteSetlist(setlist) {
    if (!window.confirm(`¿Eliminar el set list "${setlist.name}"?`)) return;
    if (window.OfflineSync) window.OfflineSync.markDeleted('setlists', setlist.id);
    savedSetlists = savedSetlists.filter((candidate) => candidate.id !== setlist.id);
    if (state.currentSetlistId === setlist.id) {
      state.currentSetlistId = null;
      state.setlistsByCategory[setlist.category] = [];
    }
    renderCatalog();
    renderSetlist();
    saveState();
  }

  function renderActiveSetlist() {
    const groupsContainer = document.getElementById('setlist-groups');
    groupsContainer.innerHTML = '';
    const currentSetlist = getCurrentSetlist();
    const grid = document.querySelector('.repertoire-grid');
    if (grid) grid.setAttribute('data-setlist-detail', 'true');
    document.getElementById('setlist-panel-title').hidden = true;
    const nameInput = document.getElementById('setlist-name-input');
    document.getElementById('setlist-name-wrap').hidden = false;
    nameInput.value = currentSetlist.name;
    document.getElementById('allow-setlist-duplicates').checked = currentSetlist.allowDuplicates === true;
    document.getElementById('btn-open-song-picker').hidden = activeMobilePanel !== 'setlist';
    document.getElementById('btn-create-setlist').hidden = true;
    document.getElementById('btn-save-setlist').hidden = false;
    document.getElementById('btn-share-setlist').hidden = false;
    document.getElementById('btn-setlist-settings').hidden = false;
    document.getElementById('btn-load-setlist').hidden = false;
    document.getElementById('btn-start-stage').hidden = false;

    const activeEntries = getActiveSetlistEntries();
    const entries = activeEntries
      .map((entry, index) => ({
        song: songs.find((song) => song.id === getSetlistEntryId(entry)),
        entry,
        order: index + 1
      }))
      .filter((entry) => entry.song);
    const items = entries.map((entry) => entry.song);

    const seasonInfo = getActiveSeasonInfo();
    const seasonSelect = document.getElementById('setlist-season-select');
    seasonSelect.innerHTML = '<option value="">Automático</option>' +
      SEASONS.map((season) => `<option value="${season}">${season}</option>`).join('');
    seasonSelect.value = manualSeason || '';
    document.getElementById('setlist-season-setting').hidden = state.category !== 'Misas';
    document.getElementById('setlist-visible-sections').hidden = state.category !== 'Misas';

    const sectionOptions = document.getElementById('setlist-visible-section-options');
    sectionOptions.innerHTML = '';
    if (!Array.isArray(state.hiddenMassParts)) {
      state.hiddenMassParts = [];
    }
    MASS_PARTS.forEach((partName) => {
      const label = document.createElement('label');
      label.className = 'settings-section-option';
      const text = document.createElement('span');
      text.textContent = partName;
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = !state.hiddenMassParts.includes(partName);
      checkbox.dataset.section = partName;
      label.append(text, checkbox);
      sectionOptions.appendChild(label);
    });

    if (state.category === 'Misas') {
      document.getElementById('setlist-count').textContent = `${items.length} cantos`;
      document.getElementById('setlist-subtitle').textContent =
        `Misa · Entrada a salida · ${seasonInfo.name}`;

      MASS_PARTS.forEach((partName) => {
        const isHidden = state.hiddenMassParts.includes(partName);
        if (isHidden) return;
        const partEntries = isHidden
          ? []
          : entries.filter(({ entry }) => {
              const moment = MASS_PARTS.includes(entry.moment) ? entry.moment : MASS_PARTS[0];
              return moment === partName;
            });

        const block = document.createElement('div');
        const header = document.createElement('div');
        header.className = 'moment-header';

        const titleEl = document.createElement('h3');
        titleEl.className = 'moment-label';
        titleEl.textContent = partEntries.length
          ? `${partName} (${partEntries.length})`
          : partName;

        const actionsEl = document.createElement('div');
        actionsEl.className = 'moment-actions';

        if (!isHidden) {
          const addToPartBtn = document.createElement('button');
          addToPartBtn.type = 'button';
          addToPartBtn.className = 'tiny-icon-btn add-for-part-btn' +
            (state.quickAddPart === partName ? ' is-selected' : '');
          addToPartBtn.setAttribute('data-part', partName);
          addToPartBtn.setAttribute('title', `Seleccionar ${partName} para agregar cantos`);
          addToPartBtn.setAttribute('aria-label', `Seleccionar ${partName} para agregar cantos`);
          addToPartBtn.setAttribute('aria-pressed', String(state.quickAddPart === partName));
          addToPartBtn.innerHTML = '<span class="material-symbols-outlined">add</span>';
          actionsEl.appendChild(addToPartBtn);
        }

        header.appendChild(titleEl);
        header.appendChild(actionsEl);
        block.appendChild(header);

        partEntries.forEach((entry) => (
          block.appendChild(createSetlistRow(entry.song, entry.entry, MASS_PARTS, 'moment', entry.order))
        ));
        groupsContainer.appendChild(block);
      });
    } else if (state.category === RELIGIOUS_GENERAL_CATEGORY) {
      const approxMinutes = items.length * 4;
      document.getElementById('setlist-count').textContent = `${items.length} temas`;
      document.getElementById('setlist-subtitle').textContent = `Música religiosa general · ~${approxMinutes} min`;

      const block = document.createElement('div');
      block.innerHTML = `
        <div class="moment-header">
          <h3 class="moment-label">${RELIGIOUS_GENERAL_MOMENT} (${items.length})</h3>
          <button type="button" class="tiny-icon-btn add-for-part-btn" data-part="${RELIGIOUS_GENERAL_MOMENT}" aria-label="Agregar a ${RELIGIOUS_GENERAL_MOMENT}">
            <span class="material-symbols-outlined">add</span>
          </button>
        </div>
      `;
      entries.forEach((entry) => (
        block.appendChild(createSetlistRow(entry.song, entry.entry, null, null, entry.order))
      ));
      groupsContainer.appendChild(block);
    } else {
      document.getElementById('setlist-count').textContent = `${items.length} temas`;
      document.getElementById('setlist-subtitle').textContent = 'Cancionero · lista ordenada';
      const eventCategories = getEventCategories(items);
      entries.forEach((entry) => (
        groupsContainer.appendChild(createSetlistRow(entry.song, entry.entry, eventCategories, 'genre', entry.order))
      ));
    }
  }

  function updateLobbyCounts() {
    const religioso = songs.filter((s) => getSongScope(s) === 'religioso').length;
    const eventos = songs.filter((s) => s.category === 'Eventos' && getSongScope(s) === 'secular').length;

    const elReligioso = document.getElementById('count-religioso');
    const elEventos = document.getElementById('count-cancionero');
    if (elReligioso) elReligioso.textContent = `${religioso} temas`;
    if (elEventos) elEventos.textContent = `${eventos} temas`;
  }

  function syncReligiousCardVisibility() {
    const religiousCard = document.querySelector('[data-open-category="Religioso"]');
    const scenarioGrid = religiousCard && religiousCard.closest('.scenario-grid');
    const toggleButton = document.getElementById('btn-toggle-religious-card');
    const isVisible = state.showReligiousCard !== false;
    if (!religiousCard || !scenarioGrid || !toggleButton) return;

    religiousCard.hidden = !isVisible;
    scenarioGrid.classList.toggle('is-religioso-hidden', !isVisible);
    toggleButton.setAttribute('aria-pressed', String(!isVisible));
    toggleButton.setAttribute(
      'aria-label',
      `${isVisible ? 'Ocultar' : 'Mostrar'} vista Religioso`
    );
    toggleButton.title = `${isVisible ? 'Ocultar' : 'Mostrar'} vista Religioso`;
  }

  function syncEditorScopeFields() {
    const destination = document.getElementById('new-destination-category').value;
    const scopeSelect = document.getElementById('new-repertoire-type');
    const genreSelect = document.getElementById('new-genre');
    const momentSelect = document.getElementById('new-moment');
    const momentField = document.getElementById('new-moment-field');
    if (!scopeSelect || !genreSelect || !momentSelect || !momentField) return;

    const targetScope = destination === 'Eventos' ? 'secular' : 'religioso';
    scopeSelect.value = targetScope;
    momentField.hidden = destination !== 'Misas';

    Array.from(genreSelect.options).forEach((opt) => {
      const optScope = opt.getAttribute('data-scope') || 'secular';
      const allowed = optScope === targetScope;
      opt.hidden = !allowed;
      opt.disabled = !allowed;
    });
    if (genreSelect.selectedOptions[0] && genreSelect.selectedOptions[0].disabled) {
      const firstGenre = Array.from(genreSelect.options).find((opt) => !opt.disabled);
      if (firstGenre) genreSelect.value = firstGenre.value;
    }

    Array.from(momentSelect.options).forEach((opt) => {
      const allowed = destination === 'Misas'
        ? MASS_PARTS.includes(opt.value)
        : destination === RELIGIOUS_GENERAL_CATEGORY && opt.value === RELIGIOUS_GENERAL_MOMENT;
      opt.hidden = !allowed;
      opt.disabled = !allowed;
    });
    Array.from(momentSelect.querySelectorAll('optgroup')).forEach((group) => {
      group.hidden = !Array.from(group.querySelectorAll('option')).some((opt) => !opt.disabled);
    });
    if (momentSelect.selectedOptions[0] && momentSelect.selectedOptions[0].disabled) {
      const firstMoment = Array.from(momentSelect.options).find((opt) => !opt.disabled);
      if (firstMoment) momentSelect.value = firstMoment.value;
      else momentSelect.value = '';
    }
  }

  function setEditorDraftStatus(message, isError) {
    const status = document.getElementById('editor-draft-status');
    status.textContent = message;
    status.classList.toggle('is-error', Boolean(isError));
  }

  function readEditorDrafts() {
    editorDraftReadError = false;
    try {
      const raw = localStorage.getItem(EDITOR_DRAFT_KEY);
      if (!raw) return {};
      const drafts = JSON.parse(raw);
      if (!drafts || typeof drafts !== 'object' || Array.isArray(drafts)) {
        throw new Error('formato de borrador inválido');
      }
      return drafts;
    } catch (error) {
      editorDraftReadError = true;
      setEditorDraftStatus(`No se pudo leer el borrador guardado: ${error.message}`, true);
      return null;
    }
  }

  function getEditorDraft(songId) {
    const drafts = readEditorDrafts();
    return drafts ? drafts[songId || 'new'] || null : null;
  }

  function clearEditorDraft(songId) {
    const drafts = readEditorDrafts();
    if (!drafts) return;
    delete drafts[songId || 'new'];
    try {
      if (Object.keys(drafts).length) {
        localStorage.setItem(EDITOR_DRAFT_KEY, JSON.stringify(drafts));
      } else {
        localStorage.removeItem(EDITOR_DRAFT_KEY);
      }
    } catch (error) {
      setEditorDraftStatus(`No se pudo limpiar el borrador: ${error.message}`, true);
    }
  }

  function saveEditorDraft() {
    const modal = document.getElementById('modal-editor');
    if (!modal || modal.hidden) return;
    const draftId = editingSongId || 'new';
    const draft = {
      title: document.getElementById('new-title').value,
      category: document.getElementById('new-destination-category').value,
      genre: document.getElementById('new-genre').value,
      moment: document.getElementById('new-moment').value,
      baseKey: document.getElementById('new-key').value,
      artist: document.getElementById('new-artist').value,
      capo: document.getElementById('new-capo').value,
      notes: document.getElementById('new-notes').value,
      inputMode: document.getElementById('lyrics-input-mode').value,
      lyricsSource: document.getElementById('new-chordpro').value
    };
    const drafts = readEditorDrafts();
    if (!drafts) return;
    drafts[draftId] = draft;
    try {
      localStorage.setItem(EDITOR_DRAFT_KEY, JSON.stringify(drafts));
      setEditorDraftStatus('Borrador guardado automáticamente en este dispositivo.', false);
    } catch (error) {
      setEditorDraftStatus(`No se pudo guardar el borrador: ${error.message}`, true);
    }
  }

  function scheduleEditorDraftSave() {
    window.clearTimeout(editorDraftTimer);
    editorDraftTimer = window.setTimeout(saveEditorDraft, 300);
  }

  function restoreEditorDraft(draft) {
    const category = ['Misas', RELIGIOUS_GENERAL_CATEGORY, 'Eventos'].includes(draft.category)
      ? draft.category
      : 'Misas';
    document.getElementById('new-destination-category').value = category;
    syncEditorScopeFields();
    document.getElementById('new-title').value = draft.title || '';
    setEditorSelectValue(document.getElementById('new-genre'), draft.genre, getCategoryScope(category));
    setEditorSelectValue(document.getElementById('new-key'), draft.baseKey);
    if (category !== 'Eventos') {
      setEditorSelectValue(
        document.getElementById('new-moment'),
        category === 'Misas' && MASS_PARTS.includes(draft.moment)
          ? draft.moment
          : RELIGIOUS_GENERAL_MOMENT
      );
    }
    document.getElementById('new-artist').value = draft.artist || '';
    document.getElementById('new-capo').value = draft.capo || '0';
    document.getElementById('new-notes').value = draft.notes || '';
    document.getElementById('lyrics-input-mode').value = 'convert';
    document.getElementById('new-chordpro').value = draft.inputMode === 'convert' && typeof draft.lyricsSource === 'string'
      ? draft.lyricsSource
      : convertChordProToChordLines(
        typeof draft.lyricsSource === 'string' ? draft.lyricsSource : draft.chordPro || ''
      );
    const advanced = document.querySelector('.editor-advanced');
    advanced.open = Boolean(draft.artist || draft.notes || Number(draft.capo) > 0);
  }

  function setEditorSelectValue(select, value, scope) {
    let option = Array.from(select.options).find((candidate) => candidate.value === value);
    if (!option && value) {
      option = document.createElement('option');
      option.value = value;
      option.textContent = value;
      if (scope) option.setAttribute('data-scope', scope);
      select.appendChild(option);
    }
    if (option) select.value = value;
  }

  function openSongEditor(songId, returnPanel) {
    const form = document.getElementById('new-song-form');
    const song = songId ? songs.find((candidate) => candidate.id === songId) : null;
    if (songId && !song) return;

    if (song) editorReturnPanel = returnPanel === 'setlist' ? 'setlist' : 'catalog';
    form.reset();
    editingSongId = song ? song.id : null;
    document.getElementById('editor-title').textContent = song
      ? 'Editar canción'
      : 'Agregar Canción al Repertorio';
    document.getElementById('btn-delete-song').hidden = !song;
    document.getElementById('btn-save-another').hidden = Boolean(song);
    const reviewStatus = document.getElementById('editor-review-status');
    reviewStatus.textContent = 'Pendiente de revisión. Guarda la canción cuando termines para quitar esta marca.';
    reviewStatus.hidden = !song || !song.needsReview;
    document.querySelector('.editor-advanced').open = false;

    const scope = song ? getSongScope(song) : getCategoryScope(state.category);
    const category = song
      ? song.category
      : state.category === 'Eventos'
        ? 'Eventos'
        : state.category === 'Misas'
          ? 'Misas'
          : RELIGIOUS_GENERAL_CATEGORY;
    document.getElementById('new-destination-category').value = category;
    document.getElementById('new-repertoire-type').value = scope;
    syncEditorScopeFields();

    if (song) {
      document.getElementById('new-title').value = song.title;
      setEditorSelectValue(document.getElementById('new-genre'), song.genre, scope);
      setEditorSelectValue(document.getElementById('new-key'), song.baseKey);
      if (scope === 'religioso') {
        setEditorSelectValue(
          document.getElementById('new-moment'),
          category === 'Misas' && MASS_PARTS.includes(song.moment) ? song.moment : RELIGIOUS_GENERAL_MOMENT
        );
      }
      document.getElementById('new-artist').value = song.artist || '';
      document.getElementById('new-capo').value = String(song.capo || 0);
      document.getElementById('new-notes').value = song.notes || '';
      document.getElementById('lyrics-input-mode').value = song.lyricsInputMode;
      document.getElementById('new-chordpro').value = song.lyricsSource;
      document.querySelector('.editor-advanced').open = Boolean(
        song.artist || song.notes || song.capo || song.genre
      );
    } else if (category === 'Misas') {
      setEditorSelectValue(document.getElementById('new-moment'), state.quickAddPart, 'religioso');
    } else if (category === RELIGIOUS_GENERAL_CATEGORY) {
      setEditorSelectValue(
        document.getElementById('new-moment'),
        RELIGIOUS_GENERAL_MOMENT,
        'religioso'
      );
    }

    const draft = getEditorDraft(song ? song.id : null);
    if (draft) {
      restoreEditorDraft(draft);
      setEditorDraftStatus('Borrador recuperado. Puedes continuar donde lo dejaste.', false);
    } else if (!editorDraftReadError) {
      setEditorDraftStatus('Los cambios se guardan automáticamente como borrador en este dispositivo.', false);
    }
    syncEditorLyricsMode();
    renderQuickChordButtons();
    renderEditorPreview();
    document.getElementById('modal-editor').hidden = false;
  }

  function renderQuickChordButtons() {
    const container = document.getElementById('quick-chord-buttons');
    if (!container) return;
    container.innerHTML = '';
    const key = document.getElementById('new-key').value;
    const rootMatch = key.match(/^([A-G](?:#|b)?)/);
    const root = rootMatch ? rootMatch[1] : 'G';
    const sharpIndex = NOTES_SHARP.indexOf(root);
    const noteIndex = sharpIndex >= 0 ? sharpIndex : NOTES_FLAT.indexOf(root);
    const sharpRoot = noteIndex >= 0 ? NOTES_SHARP[(noteIndex + 1) % 12] : root;
    const flatRoot = noteIndex >= 0 ? NOTES_FLAT[(noteIndex + 11) % 12] : root;
    const chords = Array.from(new Set([
      root,
      `${root}m`,
      `${root}7`,
      `${root}maj7`,
      `${root}sus4`,
      sharpRoot,
      flatRoot
    ]));

    chords.forEach((chord) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'quick-chord-btn';
      button.dataset.chord = chord;
      button.textContent = chord;
      button.addEventListener('click', () => insertQuickChord(chord));
      container.appendChild(button);
    });
  }

  function insertQuickChord(chord) {
    const textarea = document.getElementById('new-chordpro');
    const modeSelect = document.getElementById('lyrics-input-mode');
    let start = textarea.selectionStart;

    if (modeSelect.value === 'convert') {
      const value = textarea.value;
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      const nextLineBreak = value.indexOf('\n', start);
      const lineEnd = nextLineBreak === -1 ? value.length : nextLineBreak;
      const currentLine = value.slice(lineStart, lineEnd);

      if (looksLikeChordLine(currentLine)) {
        const token = `${chord} `;
        textarea.value = value.slice(0, start) + token + value.slice(textarea.selectionEnd);
        start += token.length;
      } else {
        const previousLineBreak = value.lastIndexOf('\n', lineStart - 2);
        const previousLineStart = previousLineBreak + 1;
        const previousLineEnd = lineStart - 1;
        const previousLine = value.slice(previousLineStart, previousLineEnd);
        if (!readChordLine(previousLine)) {
          setChordConvertStatus('Coloca el cursor en una línea de letra con acordes arriba.', true);
          textarea.focus();
          return;
        }

        const position = Math.min(start - lineStart, previousLine.length);
        const separator = position > 0 && !/\s$/.test(previousLine.slice(0, position)) ? ' ' : '';
        const insertion = `${separator}${chord}`;
        textarea.value = value.slice(0, previousLineStart + position)
          + insertion
          + value.slice(previousLineStart + position);
        start += insertion.length;
      }

      textarea.focus();
      textarea.setSelectionRange(start, start);
      renderEditorPreview();
      scheduleEditorDraftSave();
      return;
    }

    const token = `[${chord}]`;
    const before = textarea.value.slice(0, start);
    const after = textarea.value.slice(textarea.selectionEnd);
    textarea.value = before + token + after;
    textarea.focus();
    textarea.setSelectionRange(before.length + token.length, before.length + token.length);
    renderEditorPreview();
    scheduleEditorDraftSave();
  }

  function insertSectionTag(tag) {
    const textarea = document.getElementById('new-chordpro');
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const before = textarea.value.slice(0, start);
    const after = textarea.value.slice(end);
    const prefix = before && !before.endsWith('\n') ? '\n' : '';
    const suffix = after && !after.startsWith('\n') ? '\n' : '';
    const insertion = `${prefix}[${tag}]${suffix}`;
    const cursor = before.length + insertion.length;

    textarea.value = before + insertion + after;
    textarea.focus();
    textarea.setSelectionRange(cursor, cursor);
    renderEditorPreview();
    scheduleEditorDraftSave();
  }

  function removeSongFromSetlists(songId) {
    Object.keys(state.setlistsByCategory).forEach((category) => {
      const setlist = state.setlistsByCategory[category];
      if (Array.isArray(setlist)) {
        state.setlistsByCategory[category] = setlist.filter((id) => id !== songId);
      }
    });
    savedSetlists = savedSetlists.map((preset) => Object.assign({}, preset, {
      songIds: (Array.isArray(preset.songIds) ? preset.songIds : [])
        .filter((entry) => getSetlistEntryId(entry) !== songId)
    }));
  }

  function moveSongToCategory(songId, category) {
    Object.keys(state.setlistsByCategory).forEach((listCategory) => {
      const setlist = state.setlistsByCategory[listCategory];
      if (Array.isArray(setlist)) {
        state.setlistsByCategory[listCategory] = setlist.filter((id) => id !== songId);
      }
    });
    if (!Array.isArray(state.setlistsByCategory[category])) {
      state.setlistsByCategory[category] = [];
    }
    state.setlistsByCategory[category].unshift(songId);
  }

  function deleteEditingSong() {
    const song = songs.find((candidate) => candidate.id === editingSongId);
    if (!song || !window.confirm(`¿Eliminar "${song.title}" del repertorio?`)) return;

    const deletedId = song.id;
    state.category = song.category;
    if (window.OfflineSync) window.OfflineSync.markDeleted('songs', deletedId);
    clearEditorDraft(deletedId);
    songs = songs.filter((candidate) => candidate.id !== deletedId);
    removeSongFromSetlists(deletedId);
    if (state.currentSongId === deletedId) {
      const nextSong = songs.find((candidate) => candidate.category === state.category) || songs[0];
      state.currentSongId = nextSong ? nextSong.id : '';
      state.semitoneOffset = 0;
    }

    editingSongId = null;
    document.getElementById('modal-editor').hidden = true;
    setActiveMobilePanel(editorReturnPanel);
    updateLobbyCounts();
    renderCatalog();
    renderSetlist();
    renderStage();
    saveState();
    showView('view-repertoire');
  }

  function applyModeUI() {
    const isTrio = state.mode === 'trio';
    const btnTrio = document.getElementById('mode-trio');
    const btnSolista = document.getElementById('mode-solista');
    const members = document.getElementById('lobby-members');
    const stageModeLabel = document.getElementById('stage-mode-label');

    if (btnTrio) {
      btnTrio.setAttribute('aria-pressed', String(isTrio));
      btnTrio.classList.toggle('is-selected', isTrio);
    }
    if (btnSolista) {
      btnSolista.setAttribute('aria-pressed', String(!isTrio));
      btnSolista.classList.toggle('is-selected', !isTrio);
    }
    if (members) {
      members.classList.remove('is-dimmed');
    }
    document.querySelectorAll('[data-trio-only="true"]').forEach((el) => {
      el.style.display = isTrio ? '' : 'none';
    });
    if (stageModeLabel) {
      stageModeLabel.textContent = isTrio ? 'Trío' : 'Solista';
    }
  }

  function formatSpeed(val) {
    return val.toFixed(1) + '×';
  }

  function updateSpeedUI() {
    const speedVal = isScrolling ? SCROLL_STEPS[state.scrollStepIndex] : 0.0;
    const readout = document.getElementById('speed-readout');
    const icon = document.getElementById('scroll-icon');
    const label = document.getElementById('scroll-label');
    if (readout) readout.textContent = formatSpeed(speedVal);
    if (icon && label) {
      if (isScrolling && speedVal > 0) {
        icon.textContent = 'pause';
        label.textContent = 'Pausar';
      } else {
        icon.textContent = 'play_arrow';
        label.textContent = 'Play';
      }
    }
  }

  function renderMetronomeUI(song) {
    const config = getCurrentMetronomeConfig();
    const toggleButton = document.getElementById('btn-metronome-toggle');
    const settingsButton = document.getElementById('btn-metronome-settings');
    const tempoLabel = document.getElementById('metronome-tempo-label');
    const tempoValue = document.getElementById('metronome-tempo-value');
    const meterSelect = document.getElementById('metronome-meter');
    const meterNote = document.getElementById('metronome-meter-note');
    const soundCheckbox = document.getElementById('metronome-sound');
    if (!toggleButton) return;

    if (tempoLabel) tempoLabel.textContent = `${config.bpm} BPM`;
    if (tempoValue) tempoValue.textContent = `${config.bpm} BPM`;
    if (meterSelect) meterSelect.value = String(config.beatsPerBar);
    if (meterNote) {
      const isCompound = COMPOUND_METRONOME_METERS.has(config.beatsPerBar);
      meterNote.hidden = !isCompound;
      if (isCompound) {
        const countGroups = Array.from({ length: config.beatsPerBar / 3 }, (_, groupIndex) => {
          const firstCount = groupIndex * 3 + 1;
          return `${firstCount}-${firstCount + 1}-${firstCount + 2}`;
        }).join(', ');
        meterNote.textContent = `Se cuenta: ${countGroups}. El tempo marca el inicio de cada grupo de tres.`;
      }
    }
    if (soundCheckbox) soundCheckbox.checked = metronomeSettings.soundEnabled;

    toggleButton.disabled = !song;
    toggleButton.setAttribute('aria-pressed', String(isMetronomePlaying));
    toggleButton.setAttribute(
      'aria-label',
      `${isMetronomePlaying ? 'Detener' : 'Iniciar'} metrónomo a ${config.bpm} BPM`
    );
    toggleButton.classList.toggle('is-playing', isMetronomePlaying);

    if (settingsButton) settingsButton.disabled = !song;
    if (!song) closeMetronomeSettings();
  }

  function closeMetronomeSettings() {
    const panel = document.getElementById('metronome-settings');
    const button = document.getElementById('btn-metronome-settings');
    if (panel) panel.hidden = true;
    if (button) button.setAttribute('aria-expanded', 'false');
  }

  function updateMetronomePulse(beatIndex, scheduledAt, subdivisionCount) {
    const pulse = document.getElementById('metronome-pulse');
    if (!pulse || !isMetronomePlaying) return;
    const accent = beatIndex === 0;
    const isCompound = subdivisionCount === 3;
    const isSecondaryMainBeat = isCompound && beatIndex > 0 && beatIndex % subdivisionCount === 0;
    pulse.classList.remove(
      'is-right',
      'is-beat-2',
      'is-beat-3',
      'is-beat-4',
      'is-compound-main',
      'is-subdivision-1',
      'is-subdivision-2',
      'is-subdivision-3'
    );
    pulse.classList.toggle('is-accent', accent);
    pulse.classList.toggle('is-compound', isCompound);
    pulse.classList.toggle('is-compound-main', isSecondaryMainBeat);
    if (!accent) {
      pulse.classList.add('is-right');
      if (isCompound) {
        const subdivisionPosition = beatIndex % subdivisionCount || subdivisionCount;
        pulse.classList.add(`is-subdivision-${subdivisionPosition}`);
      } else {
        pulse.classList.add(`is-beat-${beatIndex + 1}`);
      }
    }
    if (metronomePulseResetTimerId !== null) {
      window.clearTimeout(metronomePulseResetTimerId);
      metronomePulseResetTimerId = null;
    }
    pulse.hidden = false;

    if (typeof pulse.animate === 'function') {
      const baseColor = getComputedStyle(pulse).backgroundColor;
      const accentColor = getComputedStyle(document.documentElement)
        .getPropertyValue('--ink-primary')
        .trim();
      const peakScale = accent ? 1.65 : isSecondaryMainBeat ? 1.35 : isCompound ? 1.1 : 1.15;
      const peakShadow = accent
        ? '0 0 26px rgba(244, 241, 234, 0.95)'
        : isSecondaryMainBeat
          ? '0 0 20px rgba(229, 184, 105, 0.9)'
          : '0 0 16px rgba(229, 184, 105, 0.9)';
      const animation = pulse.animate([
        {
          opacity: 0.4,
          transform: 'translateY(-50%) scaleX(1)',
          boxShadow: '0 0 0 rgba(0, 0, 0, 0)',
          backgroundColor: baseColor
        },
        {
          opacity: 1,
          transform: `translateY(-50%) scaleX(${peakScale})`,
          boxShadow: peakShadow,
          backgroundColor: accent ? accentColor : baseColor,
          offset: 0.2
        },
        {
          opacity: 0.4,
          transform: 'translateY(-50%) scaleX(1)',
          boxShadow: '0 0 0 rgba(0, 0, 0, 0)',
          backgroundColor: baseColor
        }
      ], {
        duration: 160,
        delay: Math.max(0, scheduledAt - performance.now()),
        easing: 'ease-out'
      });
      metronomePulseAnimations.add(animation);
      const removeAnimation = () => metronomePulseAnimations.delete(animation);
      animation.addEventListener('finish', removeAnimation, { once: true });
      animation.addEventListener('cancel', removeAnimation, { once: true });
      return;
    }

    pulse.classList.remove('is-beat');
    pulse.classList.add('is-beat');
    metronomePulseResetTimerId = window.setTimeout(() => {
      pulse.classList.remove('is-beat');
      metronomePulseResetTimerId = null;
    }, 150);
  }

  function playMetronomeClick(accent, scheduledTime, isSubdivision) {
    if (!audioCtx || audioCtx.state !== 'running') return;
    const oscillator = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const volume = accent ? 0.12 : isSubdivision ? 0.045 : 0.07;

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(accent ? 1320 : 880, scheduledTime);
    gain.gain.setValueAtTime(0.0001, scheduledTime);
    gain.gain.exponentialRampToValueAtTime(volume, scheduledTime + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, scheduledTime + 0.055);
    oscillator.connect(gain);
    gain.connect(audioCtx.destination);
    oscillator.addEventListener('ended', () => {
      oscillator.disconnect();
      gain.disconnect();
      metronomeOscillators.delete(oscillator);
    }, { once: true });
    oscillator.start(scheduledTime);
    oscillator.stop(scheduledTime + 0.06);
    metronomeOscillators.add(oscillator);
  }

  function scheduleMetronomeBeats() {
    if (!isMetronomePlaying) return;

    const config = getCurrentMetronomeConfig();
    const subdivisionCount = getMetronomeSubdivision(config.beatsPerBar);
    const interval = 60000 / config.bpm / subdivisionCount;
    let now = performance.now();
    if (metronomeNextBeatAt < now - interval) {
      metronomeNextBeatAt = now + interval;
      metronomeBeatIndex = 0;
    }

    while (metronomeNextBeatAt <= now + 100) {
      const scheduledAt = metronomeNextBeatAt;
      const beatIndex = metronomeBeatIndex;
      const accent = beatIndex === 0;
      const isSubdivision = subdivisionCount === 3 && beatIndex % subdivisionCount !== 0;
      if (metronomeSettings.soundEnabled && audioCtx && audioCtx.state === 'running') {
        const audioTime = audioCtx.currentTime + Math.max(0, (scheduledAt - now) / 1000);
        playMetronomeClick(accent, audioTime, isSubdivision);
      }
      updateMetronomePulse(beatIndex, scheduledAt, subdivisionCount);
      metronomeNextBeatAt += interval;
      metronomeBeatIndex = (metronomeBeatIndex + 1) % config.beatsPerBar;
      now = performance.now();
    }

    metronomeTimerId = window.setTimeout(scheduleMetronomeBeats, 25);
  }

  async function prepareMetronomeAudio() {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) {
      throw new Error('Este navegador no admite la reproducción de audio.');
    }
    audioCtx = audioCtx || new AudioContextConstructor();
    await audioCtx.resume();
    if (audioCtx.state !== 'running') {
      throw new Error('El navegador mantiene el audio suspendido.');
    }
  }

  async function startMetronome() {
    if (isMetronomePlaying || !state.currentSongId) return;
    const songId = state.currentSongId;
    if (metronomeSettings.soundEnabled) await prepareMetronomeAudio();
    if (songId !== state.currentSongId || getActiveViewId() !== 'view-stage') return;
    isMetronomePlaying = true;
    metronomeBeatIndex = 0;
    metronomeNextBeatAt = performance.now();
    renderMetronomeUI(songs.find((song) => song.id === state.currentSongId) || null);
    const status = document.getElementById('metronome-status');
    if (status) status.textContent = 'Metrónomo activo.';
    scheduleMetronomeBeats();
  }

  function stopMetronome(message) {
    if (metronomeTimerId !== null) {
      window.clearTimeout(metronomeTimerId);
      metronomeTimerId = null;
    }
    isMetronomePlaying = false;
    metronomeBeatIndex = 0;
    metronomeNextBeatAt = 0;
    if (metronomePulseResetTimerId !== null) {
      window.clearTimeout(metronomePulseResetTimerId);
      metronomePulseResetTimerId = null;
    }
    metronomePulseAnimations.forEach((animation) => animation.cancel());
    metronomePulseAnimations.clear();
    if (audioCtx && metronomeOscillators.size) {
      const now = audioCtx.currentTime;
      metronomeOscillators.forEach((oscillator) => oscillator.stop(now));
      metronomeOscillators.clear();
    }
    const pulse = document.getElementById('metronome-pulse');
    if (pulse) {
      pulse.hidden = true;
      pulse.classList.remove(
        'is-beat',
        'is-accent',
        'is-right',
        'is-beat-2',
        'is-beat-3',
        'is-beat-4',
        'is-compound',
        'is-compound-main',
        'is-subdivision-1',
        'is-subdivision-2',
        'is-subdivision-3'
      );
    }
    renderMetronomeUI(songs.find((song) => song.id === state.currentSongId) || null);
    if (message) {
      const status = document.getElementById('metronome-status');
      if (status) status.textContent = message;
    }
  }

  function stepAutoScroll(timestamp) {
    if (!isScrolling) {
      lastFrameTime = null;
      return;
    }
    if (lastFrameTime !== null) {
      const dt = Math.min(100, timestamp - lastFrameTime);
      const pxPerSec = 28 * SCROLL_STEPS[state.scrollStepIndex];
      scrollAccumulator += (pxPerSec * dt) / 1000;
      if (scrollAccumulator >= 1) {
        const wholePx = Math.floor(scrollAccumulator);
        window.scrollBy(0, wholePx);
        scrollAccumulator -= wholePx;
      }
    }
    lastFrameTime = timestamp;
    rafId = requestAnimationFrame(stepAutoScroll);
  }

  async function toggleWakeLock(active) {
    if (!('wakeLock' in navigator)) return;
    try {
      if (active && !wakeLockSentinel) {
        wakeLockSentinel = await navigator.wakeLock.request('screen');
      } else if (!active && wakeLockSentinel) {
        await wakeLockSentinel.release();
        wakeLockSentinel = null;
      }
    } catch (_) {}
  }

  function startScrolling() {
    if (SCROLL_STEPS[state.scrollStepIndex] === 0) {
      state.scrollStepIndex = 2;
    }
    isScrolling = true;
    lastFrameTime = null;
    toggleWakeLock(true);
    updateSpeedUI();
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(stepAutoScroll);
  }

  function stopScrolling() {
    isScrolling = false;
    cancelAnimationFrame(rafId);
    lastFrameTime = null;
    scrollAccumulator = 0;
    toggleWakeLock(false);
    updateSpeedUI();
  }

  function getTunerReferenceVolume() {
    const input = document.getElementById('tuner-volume');
    const value = input ? Number(input.value) : 80;
    return Math.max(0, Math.min(100, value)) / 100 * 0.85;
  }

  function updateTunerReferenceVolume() {
    const input = document.getElementById('tuner-volume');
    const output = document.getElementById('tuner-volume-value');
    if (!input) return;
    if (output) output.textContent = `${input.value}%`;
    if (referenceGain && audioCtx) {
      const now = audioCtx.currentTime;
      referenceGain.gain.cancelScheduledValues(now);
      referenceGain.gain.setTargetAtTime(Math.max(getTunerReferenceVolume(), 0.0001), now, 0.025);
    }
  }

  function stopReferenceTone() {
    const oscillator = referenceOscillator;
    const gain = referenceGain;
    referenceOscillator = null;
    referenceGain = null;
    if (activeReferenceButton) {
      activeReferenceButton.setAttribute('aria-pressed', 'false');
      activeReferenceButton = null;
    }
    if (!oscillator || !gain || !audioCtx) return;

    const now = audioCtx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0.0001, now, 0.025);
    oscillator.stop(now + 0.09);
  }

  async function toggleReferenceTone(freq, note, button) {
    if (referenceOscillator && activeReferenceButton === button) {
      stopReferenceTone();
      return false;
    }
    if (tunerStream) stopTuner('Micrófono detenido para reproducir la referencia.');
    stopReferenceTone();

    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) {
      throw new Error('Este navegador no admite la reproducción de audio.');
    }

    audioCtx = audioCtx || new AudioContextConstructor();
    await audioCtx.resume();
    if (audioCtx.state !== 'running') {
      throw new Error('El navegador mantiene el audio suspendido.');
    }

    const oscillator = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const startAt = audioCtx.currentTime;
    oscillator.type = 'triangle';
    oscillator.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(getTunerReferenceVolume(), 0.0001),
      startAt + 0.035
    );
    oscillator.connect(gain);
    gain.connect(audioCtx.destination);
    oscillator.addEventListener('ended', () => {
      oscillator.disconnect();
      gain.disconnect();
      if (referenceOscillator === oscillator) {
        referenceOscillator = null;
        referenceGain = null;
        if (activeReferenceButton) activeReferenceButton.setAttribute('aria-pressed', 'false');
        activeReferenceButton = null;
      }
    }, { once: true });
    try {
      oscillator.start(startAt);
    } catch (error) {
      oscillator.disconnect();
      gain.disconnect();
      throw error;
    }
    referenceOscillator = oscillator;
    referenceGain = gain;
    activeReferenceButton = button;
    button.setAttribute('aria-pressed', 'true');
    return true;
  }

  function estimateTunerPitch(samples, sampleRate) {
    const stride = 2;
    const length = Math.floor(samples.length / stride);
    const effectiveSampleRate = sampleRate / stride;
    let mean = 0;

    for (let i = 0; i < length; i += 1) {
      mean += samples[i * stride];
    }
    mean /= length;

    const signal = new Float32Array(length);
    let sumSquares = 0;
    for (let i = 0; i < length; i += 1) {
      signal[i] = samples[i * stride] - mean;
      sumSquares += signal[i] * signal[i];
    }
    if (Math.sqrt(sumSquares / length) < 0.003) return null;

    const minLag = Math.max(2, Math.floor(effectiveSampleRate / 1500));
    const maxLag = Math.min(length - 2, Math.ceil(effectiveSampleRate / 27.5));
    const comparisonLength = length - maxLag;
    const differences = new Float32Array(maxLag + 1);

    for (let lag = 1; lag <= maxLag; lag += 1) {
      let difference = 0;
      for (let i = 0; i < comparisonLength; i += 1) {
        const delta = signal[i] - signal[i + lag];
        difference += delta * delta;
      }
      differences[lag] = difference;
    }

    const normalizedDifferences = new Float32Array(maxLag + 1);
    let cumulativeDifference = 0;
    for (let lag = 1; lag <= maxLag; lag += 1) {
      cumulativeDifference += differences[lag];
      normalizedDifferences[lag] = cumulativeDifference
        ? differences[lag] * lag / cumulativeDifference
        : 1;
    }

    let bestLag = 0;
    let bestDifference = 1;
    for (let lag = minLag; lag <= maxLag; lag += 1) {
      if (normalizedDifferences[lag] < bestDifference) {
        bestDifference = normalizedDifferences[lag];
        bestLag = lag;
      }
    }
    if (bestDifference > 0.32) return null;

    const acceptableDifference = bestDifference + Math.max(0.035, bestDifference * 0.2);
    for (let lag = minLag; lag < maxLag; lag += 1) {
      if (
        normalizedDifferences[lag] <= acceptableDifference
        && normalizedDifferences[lag] <= normalizedDifferences[lag - 1]
        && normalizedDifferences[lag] <= normalizedDifferences[lag + 1]
      ) {
        bestLag = lag;
        break;
      }
    }

    const left = normalizedDifferences[bestLag - 1];
    const center = normalizedDifferences[bestLag];
    const right = normalizedDifferences[bestLag + 1];
    const curvature = left - (2 * center) + right;
    const adjustment = curvature
      ? Math.max(-1, Math.min(1, 0.5 * (left - right) / curvature))
      : 0;
    const period = bestLag + adjustment;
    return period > 0 ? effectiveSampleRate / period : null;
  }

  function updateTunerMeter(position, stateName, message, label) {
    const meterEl = document.getElementById('tuner-meter');
    const guidanceEl = document.getElementById('tuner-guidance');
    const modalEl = document.getElementById('modal-tuner');
    meterEl.dataset.state = stateName;
    meterEl.style.setProperty('--tuner-position', `${position}%`);
    meterEl.setAttribute('aria-label', label);
    guidanceEl.textContent = message;
    if (modalEl) modalEl.dataset.tunerState = stateName;
  }

  function resetTunerStability() {
    tunerMidiHistory = [];
    tunerSmoothedMidi = null;
    tunerIsTuned = false;
    tunerTunedAt = 0;
    tunerTuneInFrames = 0;
    tunerTuneOutFrames = 0;
    tunerNoSignalFrames = 0;
  }

  function renderTunerPitch(frequency) {
    const noteEl = document.getElementById('tuner-note');
    const statusEl = document.getElementById('tuner-status');
    if (!Number.isFinite(frequency) || frequency <= 0) {
      tunerNoSignalFrames += 1;
      if (tunerNoSignalFrames < 4 && tunerSmoothedMidi !== null) return;
      resetTunerStability();
      noteEl.textContent = '--';
      statusEl.textContent = 'Sin tono detectado';
      updateTunerMeter(
        50,
        'idle',
        'Escuchando… toca una cuerda cerca del micrófono.',
        'Afinador escuchando, sin señal de tono'
      );
      return;
    }

    tunerNoSignalFrames = 0;
    const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const midiFloat = 69 + (12 * Math.log2(frequency / 440));
    if (tunerSmoothedMidi !== null && Math.abs(midiFloat - tunerSmoothedMidi) > 1.5) {
      resetTunerStability();
    }
    tunerMidiHistory.push(midiFloat);
    if (tunerMidiHistory.length > 5) tunerMidiHistory.shift();
    const sortedMidi = tunerMidiHistory.slice().sort((left, right) => left - right);
    const medianMidi = sortedMidi[Math.floor(sortedMidi.length / 2)];
    tunerSmoothedMidi = tunerSmoothedMidi === null
      ? medianMidi
      : tunerSmoothedMidi + 0.35 * (medianMidi - tunerSmoothedMidi);

    const midiNote = Math.round(tunerSmoothedMidi);
    const cents = Math.round((tunerSmoothedMidi - midiNote) * 100);
    const absoluteCents = Math.abs(cents);
    const now = performance.now();
    if (tunerIsTuned) {
      tunerTuneOutFrames = absoluteCents > TUNER_TUNE_OUT_CENTS ? tunerTuneOutFrames + 1 : 0;
      if (tunerTuneOutFrames >= 3 && now - tunerTunedAt >= TUNER_TUNE_HOLD_MS) {
        tunerIsTuned = false;
        tunerTunedAt = 0;
        tunerTuneInFrames = 0;
        tunerTuneOutFrames = 0;
      }
    } else {
      tunerTuneInFrames = absoluteCents <= TUNER_TUNE_IN_CENTS ? tunerTuneInFrames + 1 : 0;
      if (tunerTuneInFrames >= 3) {
        tunerIsTuned = true;
        tunerTunedAt = now;
        tunerTuneOutFrames = 0;
      }
    }

    const noteName = `${noteNames[(midiNote % 12 + 12) % 12]}${Math.floor(midiNote / 12) - 1}`;
    const stableFrequency = 440 * (2 ** ((tunerSmoothedMidi - 69) / 12));
    const tuningStatus = tunerIsTuned
      ? 'Afinada'
      : `${Math.abs(cents)} cents ${cents > 0 ? 'alta' : 'baja'}`;
    const guidance = tunerIsTuned
      ? '¡En tono! Verde por al menos 2 s; luego se apaga al salir de ±12 cents.'
      : absoluteCents <= 12
        ? 'Muy cerca; ajusta despacio.'
      : cents < 0
        ? 'La nota está baja. Sube la afinación.'
        : 'La nota está alta. Baja la afinación.';

    noteEl.textContent = noteName;
    statusEl.textContent = `${stableFrequency.toFixed(1)} Hz · ${tuningStatus}`;
    updateTunerMeter(
      Math.max(0, Math.min(100, cents + 50)),
      tunerIsTuned ? 'tuned' : absoluteCents <= 12 ? 'near' : cents < 0 ? 'flat' : 'sharp',
      `${guidance} (${cents > 0 ? '+' : ''}${cents} cents)`,
      `${noteName}, ${guidance} Desviación de ${cents} cents`
    );
  }

  function analyzeTunerFrame(timestamp) {
    if (!tunerAnalyser || !tunerBuffer) return;

    if (timestamp - tunerLastUpdate >= 90) {
      tunerLastUpdate = timestamp;
      tunerAnalyser.getFloatTimeDomainData(tunerBuffer);
      renderTunerPitch(estimateTunerPitch(tunerBuffer, audioCtx.sampleRate));
    }

    tunerFrameId = requestAnimationFrame(analyzeTunerFrame);
  }

  function tunerPermissionMessage(error) {
    if (error && (error.name === 'NotAllowedError' || error.name === 'SecurityError')) {
      return 'Permite el micrófono en los ajustes del navegador para afinar.';
    }
    if (error && error.name === 'NotFoundError') {
      return 'No se encontró un micrófono disponible en este dispositivo.';
    }
    if (error && error.name === 'NotReadableError') {
      return 'El micrófono está ocupado por otra aplicación.';
    }
    return `No se pudo activar el micrófono: ${error && error.message ? error.message : 'error desconocido'}`;
  }

  async function startTuner() {
    const statusEl = document.getElementById('tuner-status');
    const button = document.getElementById('btn-mic-tuner');
    stopReferenceTone();
    resetTunerStability();
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const message = 'El micrófono requiere una conexión segura (HTTPS) y permiso del navegador.';
      statusEl.textContent = message;
      updateTunerMeter(50, 'idle', message, message);
      return;
    }

    const requestId = ++tunerRequestId;
    let stream = null;
    button.disabled = true;
    statusEl.textContent = 'Solicitando acceso al micrófono…';
    updateTunerMeter(50, 'idle', 'Solicitando acceso al micrófono…', 'Esperando permiso del micrófono');

    try {
      const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextConstructor) {
        throw new Error('Este navegador no admite análisis de audio.');
      }
      audioCtx = audioCtx || new AudioContextConstructor();
      await audioCtx.resume();
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        }
      });

      if (requestId !== tunerRequestId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      tunerStream = stream;
      tunerSource = audioCtx.createMediaStreamSource(stream);
      tunerAnalyser = audioCtx.createAnalyser();
      tunerAnalyser.fftSize = 4096;
      tunerAnalyser.smoothingTimeConstant = 0;
      tunerSource.connect(tunerAnalyser);
      tunerBuffer = new Float32Array(tunerAnalyser.fftSize);
      tunerLastUpdate = 0;
      button.textContent = 'Detener micrófono';
      button.setAttribute('aria-pressed', 'true');
      statusEl.textContent = 'Escuchando… toca una cuerda cerca del micrófono.';
      updateTunerMeter(
        50,
        'idle',
        'Escuchando… toca una cuerda cerca del micrófono.',
        'Afinador escuchando, esperando una nota'
      );
      tunerFrameId = requestAnimationFrame(analyzeTunerFrame);
    } catch (error) {
      if (stream) stream.getTracks().forEach((track) => track.stop());
      if (requestId === tunerRequestId) {
        const message = tunerPermissionMessage(error);
        statusEl.textContent = message;
        updateTunerMeter(50, 'idle', message, message);
      }
    } finally {
      if (requestId === tunerRequestId) button.disabled = false;
    }
  }

  function stopTuner(message) {
    tunerRequestId += 1;
    if (tunerFrameId !== null) {
      cancelAnimationFrame(tunerFrameId);
      tunerFrameId = null;
    }
    if (tunerSource) {
      tunerSource.disconnect();
      tunerSource = null;
    }
    if (tunerStream) {
      tunerStream.getTracks().forEach((track) => track.stop());
      tunerStream = null;
    }
    tunerAnalyser = null;
    tunerBuffer = null;
    resetTunerStability();

    const button = document.getElementById('btn-mic-tuner');
    if (button) {
      button.disabled = false;
      button.textContent = 'Activar Micrófono';
      button.setAttribute('aria-pressed', 'false');
    }
    if (message) {
      document.getElementById('tuner-note').textContent = '--';
      document.getElementById('tuner-status').textContent = message;
      updateTunerMeter(50, 'idle', message, message);
    }
  }

  function formatRecordingTimestamp(date) {
    const pad = (value) => String(value).padStart(2, '0');
    return `Ensayo_${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
  }

  function updateRecordingTimer() {
    if (!recordingStartedAt) return;
    const elapsed = Math.floor((Date.now() - recordingStartedAt) / 1000);
    const hours = Math.floor(elapsed / 3600);
    const minutes = Math.floor((elapsed % 3600) / 60);
    const seconds = elapsed % 60;
    const pad = (value) => String(value).padStart(2, '0');
    document.getElementById('recording-timer').textContent = hours
      ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
      : `${pad(minutes)}:${pad(seconds)}`;
  }

  function recordingPermissionMessage(error) {
    if (error && (error.name === 'NotAllowedError' || error.name === 'SecurityError')) {
      return 'Permite el micrófono en los ajustes del navegador para grabar.';
    }
    if (error && error.name === 'NotFoundError') {
      return 'No se encontró un micrófono disponible en este dispositivo.';
    }
    if (error && error.name === 'NotReadableError') {
      return 'El micrófono está ocupado por otra aplicación.';
    }
    return `No se pudo iniciar la grabación: ${error && error.message ? error.message : 'error desconocido'}`;
  }

  function resetRecordedAudio() {
    const audio = document.getElementById('audio-recording');
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    audio.hidden = true;
    document.getElementById('recorder-save-panel').hidden = true;
    document.getElementById('recording-name').value = '';
    if (recordingUrl) {
      URL.revokeObjectURL(recordingUrl);
      recordingUrl = null;
    }
    recordingDownloaded = false;
  }

  function finishAudioRecording(recorder) {
    if (recordingTimerId !== null) {
      window.clearInterval(recordingTimerId);
      recordingTimerId = null;
    }
    updateRecordingTimer();
    if (recorderStream) {
      recorderStream.getTracks().forEach((track) => track.stop());
      recorderStream = null;
    }

    recordingMimeType = recorder.mimeType || recordingMimeType || 'audio/webm';
    const recording = new Blob(recordingChunks, { type: recordingMimeType });
    recordingChunks = [];
    audioRecorder = null;

    const readout = document.getElementById('recorder-readout');
    const startButton = document.getElementById('btn-record-audio');
    const stopButton = document.getElementById('btn-stop-audio');
    readout.dataset.recording = 'false';
    startButton.disabled = false;
    startButton.textContent = recording.size ? 'Grabar otra vez' : 'Iniciar grabación';
    stopButton.disabled = true;

    if (!recording.size) {
      document.getElementById('recording-status').textContent = 'No se recibió audio. Revisa el micrófono e inténtalo de nuevo.';
      return;
    }

    resetRecordedAudio();
    recordingUrl = URL.createObjectURL(recording);
    const audio = document.getElementById('audio-recording');
    audio.src = recordingUrl;
    audio.hidden = false;

    const nameInput = document.getElementById('recording-name');
    nameInput.placeholder = `Vacío = ${formatRecordingTimestamp(recordingDate || new Date())}`;
    document.getElementById('recorder-save-panel').hidden = false;
    document.getElementById('recording-status').textContent = recordingError
      ? `${recordingError} Se conservó el audio parcial.`
      : 'Grabación lista para reproducir o guardar.';
    recordingError = '';
  }

  async function startAudioRecording() {
    const statusEl = document.getElementById('recording-status');
    const startButton = document.getElementById('btn-record-audio');
    const stopButton = document.getElementById('btn-stop-audio');
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      statusEl.textContent = 'La grabación requiere una conexión segura (HTTPS) y permiso del navegador.';
      return;
    }
    if (!window.MediaRecorder) {
      statusEl.textContent = 'Este navegador no admite grabar audio.';
      return;
    }
    if (recordingUrl && !window.confirm('La grabación anterior se quitará de la app. Descárgala antes si quieres conservarla. ¿Continuar?')) {
      return;
    }
    resetRecordedAudio();

    const requestId = ++recordingRequestId;
    let stream = null;
    startButton.disabled = true;
    stopButton.disabled = true;
    statusEl.textContent = 'Solicitando acceso al micrófono…';

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        }
      });
      if (requestId !== recordingRequestId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      recorderStream = stream;
      const MediaRecorderConstructor = window.MediaRecorder;
      const mimeTypes = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
      const supportedMimeType = typeof MediaRecorderConstructor.isTypeSupported === 'function'
        ? mimeTypes.find((type) => MediaRecorderConstructor.isTypeSupported(type))
        : '';
      const recorderOptions = supportedMimeType ? { mimeType: supportedMimeType } : undefined;
      const recorder = recorderOptions
        ? new MediaRecorderConstructor(stream, recorderOptions)
        : new MediaRecorderConstructor(stream);

      audioRecorder = recorder;
      recordingMimeType = recorder.mimeType || supportedMimeType || 'audio/webm';
      recordingChunks = [];
      recordingError = '';
      recordingDate = new Date();
      recordingStartedAt = Date.now();
      document.getElementById('recording-timer').textContent = '00:00';
      document.getElementById('recorder-readout').dataset.recording = 'true';
      startButton.textContent = 'Grabando…';
      statusEl.textContent = 'Grabando. Pulsa Detener para finalizar.';
      stopButton.disabled = false;

      recorder.addEventListener('dataavailable', (event) => {
        if (event.data && event.data.size) recordingChunks.push(event.data);
      });
      recorder.addEventListener('error', (event) => {
        const detail = event.error && event.error.message ? event.error.message : 'error de captura';
        recordingError = `La grabación se interrumpió: ${detail}.`;
        statusEl.textContent = recordingError;
        if (recorder.state !== 'inactive') recorder.stop();
      });
      recorder.addEventListener('stop', () => finishAudioRecording(recorder), { once: true });
      recorder.start(1000);
      recordingTimerId = window.setInterval(updateRecordingTimer, 250);
    } catch (error) {
      if (stream) stream.getTracks().forEach((track) => track.stop());
      recorderStream = null;
      audioRecorder = null;
      document.getElementById('recorder-readout').dataset.recording = 'false';
      if (requestId === recordingRequestId) {
        statusEl.textContent = recordingPermissionMessage(error);
      }
    } finally {
      if (requestId === recordingRequestId && !audioRecorder) {
        startButton.disabled = false;
        stopButton.disabled = true;
      }
    }
  }

  function stopAudioRecording(message) {
    recordingRequestId += 1;
    if (audioRecorder && audioRecorder.state !== 'inactive') {
      document.getElementById('btn-stop-audio').disabled = true;
      document.getElementById('recording-status').textContent = 'Finalizando grabación…';
      audioRecorder.stop();
      return;
    }

    const requestWasPending = !audioRecorder && document.getElementById('btn-record-audio').disabled;
    if (recorderStream) {
      recorderStream.getTracks().forEach((track) => track.stop());
      recorderStream = null;
    }
    const startButton = document.getElementById('btn-record-audio');
    const stopButton = document.getElementById('btn-stop-audio');
    if (startButton) startButton.disabled = false;
    if (stopButton) stopButton.disabled = true;
    if (message && requestWasPending) document.getElementById('recording-status').textContent = message;
  }

  function saveAudioRecording() {
    if (!recordingUrl) return;
    const nameInput = document.getElementById('recording-name');
    const customName = nameInput.value.trim()
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
      .replace(/\s+/g, ' ')
      .replace(/[. ]+$/g, '');
    const baseName = customName || formatRecordingTimestamp(recordingDate || new Date());
    const extension = recordingMimeType.indexOf('mp4') !== -1
      ? 'm4a'
      : recordingMimeType.indexOf('ogg') !== -1
        ? 'ogg'
        : 'webm';
    const link = document.createElement('a');
    link.href = recordingUrl;
    link.download = `${baseName}.${extension}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    recordingDownloaded = true;
    document.getElementById('recording-status').textContent = `Descarga iniciada: ${link.download}`;
  }

  function renderWelcomeName() {
    const welcome = document.getElementById('lobby-welcome');
    const label = document.getElementById('lobby-welcome-label');
    if (!welcome || !label) return;
    label.textContent = visitorName ? `Bienvenido, ${visitorName}` : 'Bienvenido';
    welcome.setAttribute(
      'aria-label',
      visitorName ? `Bienvenido, ${visitorName}. Cambiar nombre` : 'Elegir nombre'
    );
    welcome.title = visitorName ? 'Toca para cambiar tu nombre' : 'Toca para elegir tu nombre';
  }

  function openWelcomeNameModal() {
    const modal = document.getElementById('modal-welcome-name');
    const input = document.getElementById('welcome-name-input');
    input.value = visitorName;
    modal.hidden = false;
    window.setTimeout(() => input.focus(), 0);
  }

  function initializeWelcomeName() {
    try {
      visitorName = String(localStorage.getItem(VISITOR_NAME_KEY) || '').trim();
      const alreadyPrompted = localStorage.getItem(VISITOR_NAME_PROMPTED_KEY) === 'true';
      renderWelcomeName();
      if (!visitorName && !alreadyPrompted) {
        localStorage.setItem(VISITOR_NAME_PROMPTED_KEY, 'true');
        openWelcomeNameModal();
      }
    } catch (error) {
      renderWelcomeName();
      window.OfflineSync.showMessage(
        `No se pudo recordar el nombre en este navegador: ${error.message}`,
        'error'
      );
      openWelcomeNameModal();
    }
  }

  function saveWelcomeName(event) {
    event.preventDefault();
    const input = document.getElementById('welcome-name-input');
    const name = input.value.trim().replace(/\s+/g, ' ');
    if (!name) {
      input.setCustomValidity('Escribe un nombre para continuar.');
      input.reportValidity();
      return;
    }
    input.setCustomValidity('');
    try {
      localStorage.setItem(VISITOR_NAME_KEY, name);
    } catch (error) {
      window.OfflineSync.showMessage(
        `No se pudo guardar el nombre en este navegador: ${error.message}`,
        'error'
      );
      return;
    }
    visitorName = name;
    renderWelcomeName();
    document.getElementById('modal-welcome-name').hidden = true;
  }

  function bindEvents() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && isMetronomePlaying) {
        stopMetronome('Metrónomo detenido al salir de la pantalla.');
      }
    });

    document.querySelectorAll('[data-go-view]').forEach((btn) => {
      btn.addEventListener('click', () => showView(btn.getAttribute('data-go-view')));
    });

    document.getElementById('btn-return-repertoire').addEventListener('click', () => {
      setActiveMobilePanel(stageReturnPanel);
      renderCatalog();
      renderSetlist();
      const currentHistoryState = window.history.state;
      if (
        currentHistoryState &&
        currentHistoryState[APP_VIEW_STATE_KEY] === 'view-stage' &&
        Number.isInteger(currentHistoryState[APP_VIEW_DEPTH_STATE_KEY]) &&
        currentHistoryState[APP_VIEW_DEPTH_STATE_KEY] > 0
      ) {
        window.history.back();
      } else {
        showView('view-repertoire', 'replace');
      }
    });

    document.getElementById('mode-solista').addEventListener('click', () => {
      state.mode = 'solista';
      applyModeUI();
      saveState();
    });

    document.getElementById('mode-trio').addEventListener('click', () => {
      state.mode = 'trio';
      applyModeUI();
      saveState();
    });

    document.getElementById('lobby-welcome').addEventListener('click', openWelcomeNameModal);
    document.getElementById('btn-toggle-religious-card').addEventListener('click', () => {
      state.showReligiousCard = state.showReligiousCard === false;
      syncReligiousCardVisibility();
      saveState();
    });
    document.getElementById('welcome-name-form').addEventListener('submit', saveWelcomeName);
    document.getElementById('welcome-name-input').addEventListener('input', (event) => {
      event.target.setCustomValidity('');
    });
    document.getElementById('welcome-name-skip').addEventListener('click', () => {
      document.getElementById('modal-welcome-name').hidden = true;
    });

    document.getElementById('stage-profile-btn').addEventListener('click', () => {
      state.mode = state.mode === 'trio' ? 'solista' : 'trio';
      applyModeUI();
      saveState();
    });

    document.querySelectorAll('.scenario-card').forEach((card) => {
      card.addEventListener('click', () => {
        const openRepertoire = card.getAttribute('data-open-repertoire');
        if (openRepertoire === 'all') {
          state.catalogScope = 'all';
        } else {
          state.catalogScope = 'category';
          state.category = card.getAttribute('data-open-category');
        }
        state.currentSetlistId = null;
        setActiveMobilePanel('catalog');
        syncTabs();
        renderCatalog();
        renderSetlist();
        saveState();
        showView('view-repertoire');
      });
    });

    document.querySelectorAll('.cat-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        state.catalogScope = 'category';
        state.category = tab.getAttribute('data-category');
        state.currentSetlistId = null;
        setActiveMobilePanel('catalog');
        syncTabs();
        renderCatalog();
        renderSetlist();
        saveState();
        if (window.OfflineSync) window.OfflineSync.refreshIfStale();
      });
    });

    document.querySelectorAll('.mobile-panel-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        setActiveMobilePanel(tab.getAttribute('data-mobile-panel'));
        renderCatalog();
      });
    });

    document.getElementById('search-input').addEventListener('input', (e) => {
      state.search = e.target.value;
      renderCatalog();
    });

    document.getElementById('catalog-genre-filter').addEventListener('change', (e) => {
      state.genreFilter = e.target.value;
      renderCatalog();
      saveState();
    });

    const sortBtn = document.getElementById('btn-sort-catalog');
    if (sortBtn) {
      sortBtn.addEventListener('click', () => {
        state.sortBy = state.sortBy === 'name' ? 'genre' : 'name';
        renderCatalog();
        saveState();
      });
    }

    ['btn-song-bank', 'btn-song-bank-editor'].forEach((buttonId) => {
      document.getElementById(buttonId).addEventListener('click', () => {
        showSongBankActions();
        setSongBankStatus('', 'normal');
        const songBankModal = document.getElementById('modal-song-bank');
        songBankModal.classList.toggle(
          'is-over-editor',
          !document.getElementById('modal-editor').hidden
        );
        songBankModal.hidden = false;
      });
    });

    document.getElementById('btn-export-song-bank').addEventListener('click', exportSongBank);
    document.getElementById('btn-import-song-bank').addEventListener('click', () => {
      document.getElementById('song-bank-file').click();
    });

    document.getElementById('song-bank-file').addEventListener('change', async (event) => {
      const input = event.currentTarget;
      const file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      if (!/\.txt$/i.test(file.name)) {
        setSongBankStatus('Elige un archivo .txt en formato UTF-8.', 'error');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setSongBankStatus('El archivo supera el límite de 5 MB.', 'error');
        return;
      }

      setSongBankStatus('Leyendo y validando el archivo…', 'normal');
      try {
        const content = await readSongBankFile(file);
        const parsed = parseSongBankDocument(content);
        renderSongBankPreview(parsed, file.name);
      } catch (error) {
        setSongBankStatus(`No se pudo leer el archivo: ${error.message}`, 'error');
      }
    });

    document.getElementById('song-bank-update-matches').addEventListener('change', updateSongBankImportButton);
    document.getElementById('btn-cancel-song-import').addEventListener('click', () => {
      showSongBankActions();
      setSongBankStatus('', 'normal');
    });
    document.getElementById('btn-confirm-song-import').addEventListener('click', importSongBank);

    document.getElementById('btn-create-setlist').addEventListener('click', () => {
      openCreateSetlist();
    });

    document.getElementById('new-setlist-category').addEventListener('change', (event) => {
      document.getElementById('new-setlist-name').value =
        getNewSetlistDefaultName(event.target.value);
    });

    document.getElementById('setlist-create-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const category = document.getElementById('new-setlist-category').value;
      const name = document.getElementById('new-setlist-name').value.trim();
      if (!name) return;
      document.getElementById('modal-setlist-create').hidden = true;
      const songId = pendingSongForNewSetlistId;
      pendingSongForNewSetlistId = null;
      createSetlist(category, name, songId);
    });

    document.getElementById('btn-save-setlist').addEventListener('click', () => {
      saveState();
      renderSetlist();
    });

    document.getElementById('btn-load-setlist').addEventListener('click', () => {
      state.currentSetlistId = null;
      renderSetlist();
      renderCatalog();
      saveState();
    });

    document.getElementById('setlist-name-input').addEventListener('change', (e) => {
      const currentSetlist = getCurrentSetlist();
      if (!currentSetlist) return;
      const name = e.target.value.trim();
      if (!name) {
        e.target.value = currentSetlist.name;
        return;
      }
      currentSetlist.name = name;
      e.target.value = name;
      saveState();
    });

    document.getElementById('allow-setlist-duplicates').addEventListener('change', (e) => {
      const currentSetlist = getCurrentSetlist();
      if (!currentSetlist) return;
      currentSetlist.allowDuplicates = e.target.checked;
      renderCatalog();
      saveState();
    });

    document.getElementById('setlist-season-select').addEventListener('change', (e) => {
      manualSeason = e.target.value || null;
      renderSetlist();
    });

    document.getElementById('setlist-visible-section-options').addEventListener('change', (e) => {
      const checkbox = e.target.closest('[data-section]');
      if (!checkbox) return;
      const part = checkbox.dataset.section;
      if (checkbox.checked) {
        state.hiddenMassParts = state.hiddenMassParts.filter((item) => item !== part);
      } else if (!state.hiddenMassParts.includes(part)) {
        state.hiddenMassParts.push(part);
      }
      renderSetlist();
      saveState();
    });

    document.getElementById('btn-setlist-settings').addEventListener('click', () => {
      document.getElementById('modal-setlist-settings').hidden = false;
    });

    document.getElementById('btn-open-song-picker').addEventListener('click', openSongPicker);
    document.getElementById('btn-close-song-picker').addEventListener('click', closeSongPicker);
    document.getElementById('song-picker-scrim').addEventListener('click', closeSongPicker);
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      closeSongPicker();
      document.getElementById('modal-setlist-settings').hidden = true;
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.song-add-popover') && !e.target.closest('.add-song-btn')) {
        document.querySelectorAll('.song-add-popover').forEach((popover) => popover.remove());
      }

      const openSetlistButton = e.target.closest('[data-open-saved-setlist]');
      if (openSetlistButton) {
        const selected = savedSetlists.find((setlist) => (
          setlist.id === openSetlistButton.getAttribute('data-open-saved-setlist')
        ));
        if (!selected) return;
        openSavedSetlist(selected);
        return;
      }

      const setlistAction = e.target.closest('[data-setlist-action]');
      if (setlistAction) {
        const selected = savedSetlists.find((setlist) => (
          setlist.id === setlistAction.getAttribute('data-setlist-id')
        ));
        if (!selected) return;
        const action = setlistAction.getAttribute('data-setlist-action');
        if (action === 'edit') openSavedSetlist(selected, true);
        if (action === 'clone') cloneSetlist(selected);
        if (action === 'delete') deleteSetlist(selected);
        return;
      }

      const activeSetAddBtn = e.target.closest('.add-to-active-set-btn');
      if (activeSetAddBtn) {
        const song = songs.find((candidate) => candidate.id === activeSetAddBtn.getAttribute('data-id'));
        const currentSetlist = getCurrentSetlist();
        if (song && currentSetlist) addSongToSetlist(song, currentSetlist, false);
        return;
      }

      const existingSetlistOption = e.target.closest('[data-add-song-to-setlist]');
      if (existingSetlistOption) {
        const setlist = savedSetlists.find((candidate) => (
          candidate.id === existingSetlistOption.getAttribute('data-add-song-to-setlist')
        ));
        const song = songs.find((candidate) => candidate.id === existingSetlistOption.getAttribute('data-song-id'));
        if (setlist && song) addSongToSetlist(song, setlist, true);
        return;
      }

      const createSetWithSongBtn = e.target.closest('[data-create-setlist-with-song]');
      if (createSetWithSongBtn) {
        const song = songs.find((candidate) => candidate.id === createSetWithSongBtn.getAttribute('data-create-setlist-with-song'));
        if (!song) return;
        openCreateSetlist(song.id);
        return;
      }

      const editSongBtn = e.target.closest('.edit-song-btn');
      if (editSongBtn) {
        openSongEditor(editSongBtn.getAttribute('data-id'), 'catalog');
        return;
      }

      const openCatalogSong = e.target.closest('.open-catalog-song');
      if (openCatalogSong) {
        openSongInStage(openCatalogSong.getAttribute('data-id'), catalogSongIds, activeMobilePanel);
        return;
      }

      const addForPartBtn = e.target.closest('.add-for-part-btn');
      if (addForPartBtn) {
        state.quickAddPart = addForPartBtn.getAttribute('data-part');
        renderSetlist();
        saveState();
        if (window.matchMedia('(max-width: 767px)').matches) openSongPicker();
        document.getElementById('search-input').focus();
        return;
      }

      const addBtn = e.target.closest('.add-song-btn');
      if (addBtn) {
        const song = songs.find((s) => s.id === addBtn.getAttribute('data-id'));
        if (song) showSongAddPopover(addBtn, song);
        return;
      }

      const removeBtn = e.target.closest('.remove-setlist-btn');
      if (removeBtn) {
        const list = getActiveSetlistEntries();
        const idx = Number(removeBtn.getAttribute('data-index'));
        if (idx !== -1) {
          list.splice(idx, 1);
          renderSetlist();
          renderCatalog();
          saveState();
        }
        return;
      }

      const upBtn = e.target.closest('.move-up-btn');
      if (upBtn) {
        const list = getActiveSetlistEntries();
        const idx = Number(upBtn.getAttribute('data-index'));
        if (idx > 0) {
          [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
          renderSetlist();
          saveState();
        }
        return;
      }

      const downBtn = e.target.closest('.move-down-btn');
      if (downBtn) {
        const list = getActiveSetlistEntries();
        const idx = Number(downBtn.getAttribute('data-index'));
        if (idx !== -1 && idx < list.length - 1) {
          [list[idx], list[idx + 1]] = [list[idx + 1], list[idx]];
          renderSetlist();
          saveState();
        }
        return;
      }

      const openSetlistSong = e.target.closest('.open-from-setlist');
      if (openSetlistSong) {
        openSongInStage(openSetlistSong.getAttribute('data-id'), getActiveSetlistIds(), 'setlist');
      }
    });

    document.addEventListener('change', (e) => {
      const genreSelect = e.target.closest('.genre-mini-select');
      if (genreSelect) {
        const entry = getActiveSetlistEntries()[Number(genreSelect.getAttribute('data-index'))];
        if (entry) {
          entry.genre = genreSelect.value;
          renderSetlist();
          renderCatalog();
          saveState();
        }
        return;
      }

      const momentSelect = e.target.closest('.moment-mini-select');
      if (!momentSelect) return;

      const entry = getActiveSetlistEntries()[Number(momentSelect.getAttribute('data-index'))];
      if (entry) {
        entry.moment = momentSelect.value;
        renderSetlist();
        saveState();
      }
    });

    document.getElementById('btn-start-stage').addEventListener('click', () => {
      const list = getActiveSetlistIds();
      if (list.length) openSongInStage(list[0], list, 'setlist');
    });

    document.getElementById('key-down').addEventListener('click', () => {
      state.semitoneOffset -= 1;
      renderStage();
      saveState();
    });

    document.getElementById('key-up').addEventListener('click', () => {
      state.semitoneOffset += 1;
      renderStage();
      saveState();
    });

    document.getElementById('font-down').addEventListener('click', () => {
      state.lyricSize = Math.max(16, state.lyricSize - 2);
      renderStage();
      saveState();
    });

    document.getElementById('font-up').addEventListener('click', () => {
      state.lyricSize = Math.min(48, state.lyricSize + 2);
      renderStage();
      saveState();
    });

    const metronomeRoot = document.querySelector('.metronome-control');
    const metronomeToggle = document.getElementById('btn-metronome-toggle');
    const metronomeSettingsButton = document.getElementById('btn-metronome-settings');
    const metronomeSettingsPanel = document.getElementById('metronome-settings');
    const metronomeStatus = document.getElementById('metronome-status');
    metronomeToggle.addEventListener('click', async () => {
      if (isMetronomePlaying) {
        stopMetronome('Metrónomo detenido.');
        return;
      }

      metronomeToggle.disabled = true;
      try {
        await startMetronome();
      } catch (error) {
        metronomeStatus.textContent = `No se pudo iniciar el audio: ${error.message}`;
      } finally {
        renderMetronomeUI(songs.find((song) => song.id === state.currentSongId) || null);
      }
    });
    metronomeSettingsButton.addEventListener('click', () => {
      const isExpanded = metronomeSettingsButton.getAttribute('aria-expanded') === 'true';
      metronomeSettingsButton.setAttribute('aria-expanded', String(!isExpanded));
      metronomeSettingsPanel.hidden = isExpanded;
    });
    metronomeSettingsPanel.addEventListener('click', (event) => event.stopPropagation());
    document.addEventListener('click', (event) => {
      if (metronomeRoot && !metronomeRoot.contains(event.target)) closeMetronomeSettings();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeMetronomeSettings();
    });

    document.getElementById('btn-metronome-down').addEventListener('click', () => {
      const config = getCurrentMetronomeConfig();
      updateCurrentSongMetronomeConfig({ bpm: Math.max(METRONOME_MIN_BPM, config.bpm - 1) });
    });
    document.getElementById('btn-metronome-up').addEventListener('click', () => {
      const config = getCurrentMetronomeConfig();
      updateCurrentSongMetronomeConfig({ bpm: Math.min(METRONOME_MAX_BPM, config.bpm + 1) });
    });
    document.getElementById('btn-metronome-tap').addEventListener('click', () => {
      const now = performance.now();
      metronomeTapTimes = metronomeTapTimes.filter((time) => now - time <= 2000);
      metronomeTapTimes.push(now);
      if (metronomeTapTimes.length > 5) metronomeTapTimes.shift();
      if (metronomeTapTimes.length < 2) {
        metronomeStatus.textContent = 'Toca de nuevo al ritmo para calcular el tempo.';
        return;
      }
      const intervals = metronomeTapTimes.slice(1).map((time, index) => time - metronomeTapTimes[index]);
      const averageInterval = intervals.reduce((sum, interval) => sum + interval, 0) / intervals.length;
      const bpm = Math.max(
        METRONOME_MIN_BPM,
        Math.min(METRONOME_MAX_BPM, Math.round(60000 / averageInterval))
      );
      updateCurrentSongMetronomeConfig({ bpm });
      metronomeStatus.textContent = `Tempo ajustado a ${bpm} BPM.`;
    });
    document.getElementById('metronome-meter').addEventListener('change', (event) => {
      updateCurrentSongMetronomeConfig({ beatsPerBar: Number(event.target.value) });
    });
    document.getElementById('metronome-sound').addEventListener('change', async (event) => {
      const checkbox = event.currentTarget;
      if (checkbox.checked) {
        try {
          await prepareMetronomeAudio();
        } catch (error) {
          checkbox.checked = false;
          metronomeStatus.textContent = `No se pudo activar el clic: ${error.message}`;
          return;
        }
      }
      metronomeSettings.soundEnabled = checkbox.checked;
      saveMetronomeSettings();
      metronomeStatus.textContent = checkbox.checked
        ? 'Clic de audio activado.'
        : 'Clic de audio desactivado.';
    });
    document.getElementById('btn-metronome-save-default').addEventListener('click', () => {
      const config = getCurrentMetronomeConfig();
      metronomeSettings.defaultBpm = config.bpm;
      metronomeSettings.defaultBeatsPerBar = config.beatsPerBar;
      saveMetronomeSettings();
      metronomeStatus.textContent = `Tempo predeterminado guardado: ${config.bpm} BPM.`;
    });

    document.getElementById('toggle-scroll').addEventListener('click', () => {
      if (isScrolling) stopScrolling();
      else startScrolling();
    });

    const speedDownBtn = document.getElementById('speed-down');
    const speedUpBtn = document.getElementById('speed-up');
    if (speedDownBtn) {
      speedDownBtn.addEventListener('click', () => {
        state.scrollStepIndex = Math.max(0, state.scrollStepIndex - 1);
        if (SCROLL_STEPS[state.scrollStepIndex] === 0) stopScrolling();
        else if (!isScrolling) startScrolling();
        else updateSpeedUI();
      });
    }
    if (speedUpBtn) {
      speedUpBtn.addEventListener('click', () => {
        state.scrollStepIndex = Math.min(SCROLL_STEPS.length - 1, state.scrollStepIndex + 1);
        if (!isScrolling && SCROLL_STEPS[state.scrollStepIndex] > 0) startScrolling();
        else updateSpeedUI();
      });
    }

    function stepSong(dir) {
      const sourceList = Array.isArray(stageSongIds) && stageSongIds.length
        ? stageSongIds
        : getActiveSetlistIds().length
          ? getActiveSetlistIds()
          : songs.map((song) => song.id);
      const list = sourceList.filter((id) => songs.some((song) => song.id === id));
      const pos = list.indexOf(state.currentSongId);
      const nextPos = pos === -1 ? 0 : (pos + dir + list.length) % list.length;
      state.currentSongId = list[nextPos];
      state.semitoneOffset = 0;
      window.scrollTo(0, 0);
      renderStage();
      saveState();
    }

    document.getElementById('prev-song').addEventListener('click', () => stepSong(-1));
    document.getElementById('next-song').addEventListener('click', () => stepSong(1));

    // Modales
    document.getElementById('btn-open-tuner').addEventListener('click', () => {
      document.getElementById('modal-tuner').hidden = false;
      document.getElementById('tuner-status').textContent = 'Elige una cuerda para escuchar su referencia o afina con el micrófono.';
    });
    document.getElementById('btn-open-recorder').addEventListener('click', () => {
      document.getElementById('modal-recorder').hidden = false;
    });
    ['btn-open-editor', 'btn-open-editor-rep'].forEach((buttonId) => {
      const button = document.getElementById(buttonId);
      if (button) button.addEventListener('click', () => openSongEditor());
    });
    document.getElementById('btn-edit-stage-song').addEventListener('click', () => {
      openSongEditor(state.currentSongId, stageReturnPanel);
    });
    document.getElementById('btn-share-song').addEventListener('click', () => {
      copyShareLink('song', state.currentSongId);
    });
    document.getElementById('btn-share-setlist').addEventListener('click', () => {
      const currentSetlist = getCurrentSetlist();
      if (currentSetlist) copyShareLink('setlist', currentSetlist.id);
    });
    document.getElementById('new-destination-category').addEventListener('change', () => {
      syncEditorScopeFields();
      const destination = document.getElementById('new-destination-category').value;
      if (destination === 'Misas') {
        setEditorSelectValue(document.getElementById('new-moment'), state.quickAddPart, 'religioso');
      } else if (destination === RELIGIOUS_GENERAL_CATEGORY) {
        setEditorSelectValue(document.getElementById('new-moment'), RELIGIOUS_GENERAL_MOMENT, 'religioso');
      }
      renderQuickChordButtons();
      scheduleEditorDraftSave();
    });
    document.getElementById('new-key').addEventListener('change', () => {
      renderQuickChordButtons();
      scheduleEditorDraftSave();
    });
    document.getElementById('new-chordpro').addEventListener('input', () => {
      renderEditorPreview();
      scheduleEditorDraftSave();
    });
    document.getElementById('lyrics-input-mode').addEventListener('change', () => {
      setChordConvertStatus('', false);
      syncEditorLyricsMode();
      renderEditorPreview();
      scheduleEditorDraftSave();
    });
    ['new-title', 'new-genre', 'new-moment', 'new-artist', 'new-capo', 'new-notes'].forEach((id) => {
      document.getElementById(id).addEventListener('input', scheduleEditorDraftSave);
      document.getElementById(id).addEventListener('change', scheduleEditorDraftSave);
    });
    document.getElementById('btn-convert-chords').addEventListener('click', () => {
      const textarea = document.getElementById('new-chordpro');
      const converted = convertChordLinesToChordPro(textarea.value);
      textarea.value = converted.text;
      setChordConvertStatus(
        [
          converted.convertedCount
            ? `Se convirtieron ${converted.convertedCount} línea(s) de acordes.`
            : 'No se detectaron líneas de acordes sobre la letra.',
          ...converted.warnings
        ].join(' '),
        converted.warnings.length > 0
      );
      document.getElementById('lyrics-input-mode').value = 'chordpro';
      syncEditorLyricsMode();
      renderEditorPreview();
      textarea.focus();
      scheduleEditorDraftSave();
    });
    document.querySelectorAll('[data-section-tag]').forEach((button) => {
      button.addEventListener('click', () => insertSectionTag(button.getAttribute('data-section-tag')));
    });
    document.getElementById('btn-delete-song').addEventListener('click', deleteEditingSong);
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.getAttribute('data-close-modal') === 'modal-editor') {
          window.clearTimeout(editorDraftTimer);
          saveEditorDraft();
          document.getElementById('modal-editor').hidden = true;
          editingSongId = null;
        } else {
          const modalId = btn.getAttribute('data-close-modal');
          document.getElementById(modalId).hidden = true;
          if (modalId === 'modal-song-bank') {
            document.getElementById(modalId).classList.remove('is-over-editor');
          }
          if (modalId === 'modal-tuner') {
            stopReferenceTone();
            stopTuner('Micrófono detenido.');
          }
          if (modalId === 'modal-recorder') stopAudioRecording('Grabación cancelada al cerrar el panel.');
        }
      });
    });

    document.getElementById('tuner-volume').addEventListener('input', updateTunerReferenceVolume);
    updateTunerReferenceVolume();
    document.querySelectorAll('.string-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const freq = Number(btn.getAttribute('data-freq'));
        const note = btn.getAttribute('data-note');
        const statusEl = document.getElementById('tuner-status');
        try {
          const isPlaying = await toggleReferenceTone(freq, note, btn);
          if (isPlaying) {
            document.getElementById('tuner-note').textContent = note;
            statusEl.textContent = `Referencia ${note} sonando · ${freq.toFixed(2)} Hz`;
            updateTunerMeter(
              50,
              'reference',
              `Tono continuo ${note}. Toca de nuevo el botón para detenerlo.`,
              `Tono de referencia ${note}, ${freq.toFixed(2)} Hz, sonando`
            );
          } else {
            statusEl.textContent = `Referencia ${note} detenida.`;
            updateTunerMeter(50, 'idle', statusEl.textContent, statusEl.textContent);
          }
        } catch (error) {
          statusEl.textContent = `No se pudo reproducir el tono: ${error.message}`;
          updateTunerMeter(50, 'idle', statusEl.textContent, statusEl.textContent);
        }
      });
    });

    document.getElementById('btn-mic-tuner').addEventListener('click', async () => {
      if (tunerStream) {
        stopTuner('Micrófono detenido.');
      } else {
        await startTuner();
      }
    });
    document.getElementById('btn-record-audio').addEventListener('click', startAudioRecording);
    document.getElementById('btn-stop-audio').addEventListener('click', () => stopAudioRecording());
    document.getElementById('btn-save-recording').addEventListener('click', saveAudioRecording);

    document.getElementById('new-song-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('new-title').value.trim();
      const category = document.getElementById('new-destination-category').value;
      const repertoireType = category === 'Eventos' ? 'secular' : 'religioso';
      const genre = document.getElementById('new-genre').value;
      const baseKey = document.getElementById('new-key').value;
      const moment = category === 'Misas'
        ? document.getElementById('new-moment').value
        : category === RELIGIOUS_GENERAL_CATEGORY
          ? RELIGIOUS_GENERAL_MOMENT
          : '';
      const mode = document.getElementById('lyrics-input-mode').value;
      const lyricsSource = document.getElementById('new-chordpro').value;
      const conversion = mode === 'convert'
        ? convertChordLinesToChordPro(lyricsSource)
        : { text: lyricsSource, warnings: [] };
      if (conversion.warnings.length) {
        setChordConvertStatus(
          `Revisa o corrige antes de guardar: ${conversion.warnings.join(' ')}`,
          true
        );
        return;
      }
      const chordPro = conversion.text.trim();
      if (!title || !chordPro) {
        setChordConvertStatus(
          !title ? 'Escribe el título de la canción.' : 'Agrega la letra o los acordes antes de guardar.',
          true
        );
        return;
      }

      const wasEditing = Boolean(editingSongId);
      const draftId = editingSongId || 'new';
      const continueAfterSave = !wasEditing
        && ((e.submitter && e.submitter.value === 'continue')
          || document.activeElement.id === 'btn-save-another');
      const songData = {
        title,
        category,
        repertoireType,
        genre,
        moment,
        baseKey,
        artist: document.getElementById('new-artist').value.trim(),
        capo: Number(document.getElementById('new-capo').value) || 0,
        notes: document.getElementById('new-notes').value.trim(),
        meta: '',
        chordPro,
        lyricsInputMode: mode,
        lyricsSource
      };

      if (editingSongId) {
        const index = songs.findIndex((song) => song.id === editingSongId);
        if (index === -1) return;

        const existingSong = songs[index];
        const updatedSong = normalizeSong(Object.assign({}, existingSong, songData, {
          meta: existingSong.meta || '',
          needsReview: false
        }));
        songs[index] = updatedSong;
        if (existingSong.category !== updatedSong.category) {
          moveSongToCategory(updatedSong.id, updatedSong.category);
        }
      } else {
        const id = title.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Date.now().toString().slice(-4);
        songs.unshift(normalizeSong(Object.assign({ id }, songData)));
        if (!Array.isArray(state.setlistsByCategory[category])) state.setlistsByCategory[category] = [];
        state.setlistsByCategory[category].unshift(id);
      }

      window.clearTimeout(editorDraftTimer);
      clearEditorDraft(draftId);
      editingSongId = null;
      const form = document.getElementById('new-song-form');
      form.reset();
      if (continueAfterSave) {
        document.getElementById('new-destination-category').value = category;
        syncEditorScopeFields();
        setEditorSelectValue(document.getElementById('new-genre'), genre, repertoireType);
        setEditorSelectValue(document.getElementById('new-key'), baseKey);
        if (category === 'Misas') setEditorSelectValue(document.getElementById('new-moment'), moment);
        if (category === RELIGIOUS_GENERAL_CATEGORY) {
          setEditorSelectValue(document.getElementById('new-moment'), RELIGIOUS_GENERAL_MOMENT);
        }
        document.querySelector('.editor-advanced').open = false;
        document.getElementById('modal-editor').hidden = false;
        setEditorDraftStatus('Canción guardada. El formulario está listo para agregar otra.', false);
      } else {
        document.getElementById('modal-editor').hidden = true;
      }
      setChordConvertStatus('', false);
      syncEditorLyricsMode();
      renderQuickChordButtons();
      renderEditorPreview();
      updateLobbyCounts();
      renderCatalog();
      renderSetlist();
      renderStage();
      saveState();
      if (continueAfterSave) document.getElementById('new-title').focus();
    });

    window.addEventListener('beforeunload', (event) => {
      if (audioRecorder || (recordingUrl && !recordingDownloaded)) {
        event.preventDefault();
        event.returnValue = '';
      }
    });
  }

  function syncTabs() {
    document.querySelectorAll('.cat-tab').forEach((tab) => {
      const tabCategory = tab.getAttribute('data-category');
      const active = tabCategory === 'Religioso'
        ? isReligiousCategory(state.category)
        : tabCategory === state.category;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
  }

  function openSongPicker() {
    if (!getCurrentSetlist()) return;
    document.getElementById('view-repertoire').classList.add('is-song-picker-open');
    document.getElementById('song-picker-scrim').hidden = false;
    document.body.classList.add('is-picker-open');
    renderCatalog();
    document.getElementById('search-input').focus();
  }

  function closeSongPicker() {
    const repertoireView = document.getElementById('view-repertoire');
    const scrim = document.getElementById('song-picker-scrim');
    if (repertoireView) repertoireView.classList.remove('is-song-picker-open');
    if (scrim) scrim.hidden = true;
    document.body.classList.remove('is-picker-open');
  }

  function setActiveMobilePanel(panel) {
    if (panel !== 'setlist' && panel !== 'catalog') return;
    activeMobilePanel = panel;
    if (panel === 'catalog') closeSongPicker();
    const addSongsButton = document.getElementById('btn-open-song-picker');
    if (addSongsButton) {
      addSongsButton.hidden = panel !== 'setlist' || !getCurrentSetlist();
    }

    const grid = document.querySelector('.repertoire-grid');
    if (grid) grid.setAttribute('data-mobile-panel', activeMobilePanel);
    const repertoireView = document.getElementById('view-repertoire');
    if (repertoireView) repertoireView.setAttribute('data-repertoire-mode', activeMobilePanel);

    document.querySelectorAll('.mobile-panel-tab').forEach((tab) => {
      const active = tab.getAttribute('data-mobile-panel') === activeMobilePanel;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
  }

  loadState();
  loadMetronomeSettings();
  if (!Number.isInteger(state.scrollStepIndex)
    || state.scrollStepIndex < 0
    || state.scrollStepIndex >= SCROLL_STEPS.length) {
    state.scrollStepIndex = 2;
  }
  if (!isReligiousCategory(state.category) && state.category !== 'Eventos') {
    state.category = 'Religioso';
  }
  syncReligiousCardVisibility();
  setActiveMobilePanel(activeMobilePanel);
  syncTabs();
  applyModeUI();
  updateSpeedUI();
  updateLobbyCounts();
  renderCatalog();
  renderSetlist();
  renderStage();
  bindEvents();
  initializeAppViewHistory();
  initializeWelcomeName();
  window.OfflineSync.start({
    getCollections: () => ({ songs, setlists: savedSetlists }),
    applyCollections: applySyncedCollections
  }).catch((error) => {
    window.OfflineSync.showMessage(`No se pudo iniciar la sincronización: ${error.message}`, 'error');
  });
  openSharedUrl();
})();