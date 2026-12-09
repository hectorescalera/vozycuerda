/* app.js */
(function () {
  const NOTES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const NOTES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const STORAGE_KEY = 'trio_legarbo_state_v2';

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

  let songs = Array.isArray(window.INITIAL_SONGS) ? window.INITIAL_SONGS.slice() : [];
  let savedSetlists = [];
  let manualSeason = null;
  let editingSongId = null;

  let state = {
    mode: 'trio',
    category: 'Misas',
    catalogScope: 'category',
    sortBy: 'name',
    search: '',
    genreFilter: '',
    currentSongId: 'sabor-a-mi',
    semitoneOffset: 0,
    lyricSize: 28,
    scrollStepIndex: 2,
    hiddenMassParts: [],
    quickAddPart: 'Entrada',
    setlistsByCategory: {
      'Misas': ['vienen-con-alegria', 'vino-y-pan', 'pescador-de-hombres', 'alma-misionera'],
      [RELIGIOUS_GENERAL_CATEGORY]: [],
      'Eventos': ['sabor-a-mi', 'contigo-aprendi']
    }
  };
  let activeMobilePanel = 'setlist';

  function isReligiousGeneralCategory(category) {
    return category === 'Religioso' || category === RELIGIOUS_GENERAL_CATEGORY;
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

  function getCategoryScope(category) {
    return category === 'Misas' || isReligiousGeneralCategory(category) ? 'religioso' : 'secular';
  }

  function getEventCategories(items) {
    const categories = [
      ...SECULAR_GENRES,
      ...items.map((song) => song.genre).filter(Boolean)
    ];
    return Array.from(new Set(categories)).sort((a, b) => a.localeCompare(b, 'es'));
  }

  function getSongDestinationCategory(scope, moment) {
    if (scope === 'secular') return 'Eventos';
    return MASS_PARTS.includes(moment) ? 'Misas' : RELIGIOUS_GENERAL_CATEGORY;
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
      moment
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
  let wakeLockSentinel = null;
  let audioCtx = null;

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved) {
        state = Object.assign({}, state, saved);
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
    } catch (_) {}
    if (state.setlistsByCategory && Array.isArray(state.setlistsByCategory.Religioso)) {
      const currentList = state.setlistsByCategory[RELIGIOUS_GENERAL_CATEGORY];
      const legacyList = state.setlistsByCategory.Religioso;
      state.setlistsByCategory[RELIGIOUS_GENERAL_CATEGORY] = Array.isArray(currentList)
        ? currentList.concat(legacyList.filter((id) => !currentList.includes(id)))
        : legacyList;
      delete state.setlistsByCategory.Religioso;
    }
    if (state.category === 'Religioso') state.category = RELIGIOUS_GENERAL_CATEGORY;
    savedSetlists = savedSetlists.map((preset) => (
      preset.category === 'Religioso'
        ? Object.assign({}, preset, { category: RELIGIOUS_GENERAL_CATEGORY })
        : preset
    ));
    songs = songs.map(normalizeSong);
    sanitizeSetlistsByScope();
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      localStorage.setItem(STORAGE_KEY + '_songs', JSON.stringify(songs));
      localStorage.setItem(STORAGE_KEY + '_presets', JSON.stringify(savedSetlists));
    } catch (_) {}
  }

  function getActiveSetlistIds() {
    if (!state.setlistsByCategory[state.category]) {
      state.setlistsByCategory[state.category] = [];
    }
    return state.setlistsByCategory[state.category];
  }

  function showView(viewId) {
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('is-active'));
    const target = document.getElementById(viewId);
    if (target) target.classList.add('is-active');
    window.scrollTo(0, 0);
  }

  function noteIndex(note) {
    const idxSharp = NOTES_SHARP.indexOf(note);
    return idxSharp !== -1 ? idxSharp : NOTES_FLAT.indexOf(note);
  }

  function transposeChord(chord, semitones) {
    return chord.replace(/^([A-G][#b]?)(.*)$/, (_, root, suffix) => {
      const idx = noteIndex(root);
      if (idx === -1) return chord;
      const nextIdx = (idx + semitones + 120) % 12;
      const targetNote = chord.includes('b') && semitones === 0 ? NOTES_FLAT[nextIdx] : NOTES_SHARP[nextIdx];
      return targetNote + suffix;
    });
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

  function getSectionTag(line) {
    const match = line.trim().match(/^\[(INTRO|ESTROFA|CORO|PUENTE)\]$/i);
    return match ? match[1].toUpperCase() : null;
  }

  function normalizeChordSuffix(suffix) {
    let normalized = suffix;
    if (/^(menor|minor|min)/i.test(normalized)) {
      normalized = normalized.replace(/^(menor|minor|min)/i, 'm');
    } else if (/^M(?=\d|$)/.test(normalized)) {
      normalized = 'maj' + normalized.slice(1);
    }

    return /^(?:(?:m|maj|sus|dim|aug|add)?(?:\d+)?(?:[b#]\d+)?(?:sus[24]|add\d+)?)?$/i.test(normalized)
      ? normalized
      : null;
  }

  function normalizeChordToken(token) {
    const cleanToken = token.replace(/^[|,]+|[|,]+$/g, '');
    if (!cleanToken) return null;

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
      if (/^[|,]+$/.test(match[0])) continue;
      const chord = normalizeChordToken(match[0]);
      if (!chord) return null;
      tokens.push({ position: match.index, chord });
    }

    return tokens.length ? tokens : null;
  }

  function insertChordsAtPositions(lyricLine, chords) {
    let result = '';
    let lastPosition = 0;

    chords.forEach(({ position, chord }) => {
      const insertAt = Math.max(lastPosition, Math.min(position, lyricLine.length));
      result += lyricLine.slice(lastPosition, insertAt) + `[${chord}]`;
      lastPosition = insertAt;
    });

    return result + lyricLine.slice(lastPosition);
  }

  function convertChordLinesToChordPro(text) {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    const convertedLines = [];
    const output = [];

    for (let index = 0; index < lines.length; index += 1) {
      const chords = readChordLine(lines[index]);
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
        output.push(lines[index]);
      }
    }

    return { text: output.join('\n'), convertedCount: convertedLines.length };
  }

  function getEditorChordProText() {
    const textarea = document.getElementById('new-chordpro');
    const mode = document.getElementById('lyrics-input-mode').value;
    return mode === 'convert'
      ? convertChordLinesToChordPro(textarea.value).text
      : textarea.value;
  }

  function syncEditorLyricsMode() {
    const mode = document.getElementById('lyrics-input-mode').value;
    const isConvertMode = mode === 'convert';
    const convertButton = document.getElementById('btn-convert-chords');
    const help = document.getElementById('lyrics-input-help');
    const textareaLabel = document.getElementById('lyrics-textarea-label');
    const textarea = document.getElementById('new-chordpro');

    convertButton.hidden = !isConvertMode;
    help.textContent = isConvertMode
      ? 'Pega cada línea de acordes encima de la letra; se convertirá al guardar.'
      : 'Escribe o pega los acordes entre corchetes junto a la letra.';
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
    const content = getEditorChordProText().trim();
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
        row.className = 'chord-row';
        parseChordProLine(line).forEach((group) => {
          const syllable = document.createElement('span');
          syllable.className = 'syllable-group';

          const chord = document.createElement('span');
          chord.className = 'chord-slot';
          chord.textContent = group.chord;

          const lyric = document.createElement('span');
          lyric.className = 'lyric-slot';
          lyric.textContent = group.lyric || ' ';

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
    const editButton = document.getElementById('btn-edit-stage-song');
    if (!song) {
      document.getElementById('song-title').textContent = 'Sin canciones';
      document.getElementById('song-meta').textContent = '';
      document.getElementById('current-key').textContent = '—';
      document.getElementById('meta-key').textContent = '—';
      document.getElementById('verses-container').innerHTML = '';
      if (editButton) editButton.disabled = true;
      return;
    }
    if (editButton) editButton.disabled = false;

    const activeKey = transposeChord(song.baseKey, state.semitoneOffset);
    document.getElementById('song-title').textContent = song.title;
    document.getElementById('song-meta').textContent = [song.meta, song.genre || song.category]
      .filter(Boolean)
      .join(' · ');
    document.getElementById('current-key').textContent = activeKey;
    document.getElementById('meta-key').textContent = activeKey;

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
        row.className = 'chord-row';

        parseChordProLine(line).forEach((grp) => {
          const wrap = document.createElement('span');
          wrap.className = 'syllable-group';

          const chordEl = document.createElement('span');
          chordEl.className = 'chord-slot';
          chordEl.textContent = grp.chord ? transposeChord(grp.chord, state.semitoneOffset) : '';

          const lyricEl = document.createElement('span');
          lyricEl.className = 'lyric-slot';
          lyricEl.textContent = grp.lyric || ' ';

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
    const pillEl = document.getElementById('repertoire-pill-tag');

    if (state.catalogScope === 'all') {
      if (titleEl) titleEl.textContent = 'Repertorio General';
      if (noteEl) noteEl.textContent = 'Mostrando temas religiosos y de eventos';
      if (pillEl) pillEl.textContent = 'Repertorio General';
      return;
    }

    const activeScope = getCategoryScope(state.category);
    if (titleEl) {
      titleEl.textContent = activeScope === 'religioso' ? 'Catálogo Religioso' : 'Catálogo de Eventos';
    }
    if (noteEl) {
      noteEl.textContent = activeScope === 'religioso'
        ? `Solo repertorio religioso para ${state.category}`
        : 'Solo repertorio secular y de eventos (cafés, bodas, rancheras, trova y más)';
    }
    if (pillEl) pillEl.textContent = state.category;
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

  function renderCatalog() {
    updateCatalogHeaderUI();
    syncCatalogGenreFilter();

    const q = state.search.trim().toLowerCase();
    const expectedScope = getCategoryScope(state.category);
    const filtered = songs.filter((s) => {
      if (state.catalogScope !== 'all' && getSongScope(s) !== expectedScope) {
        return false;
      }
      if (state.genreFilter && s.genre !== state.genreFilter) {
        return false;
      }
      const hay = [s.title, s.meta, s.baseKey, s.genre, s.category, s.chordPro]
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
      return a.title.localeCompare(b.title, 'es');
    });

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
          : 'No hay temas de eventos que coincidan con este filtro.';
      list.appendChild(emptyEl);
      return;
    }

    filtered.forEach((song) => {
      const card = document.createElement('article');
      card.className = 'catalog-card';
      const cardMeta = [song.genre, song.meta].filter(Boolean).join(' · ');
      card.innerHTML = `
        <div>
          <h3 class="catalog-card-title">${song.title}</h3>
          <p class="catalog-card-meta">${cardMeta}</p>
        </div>
        <div class="catalog-card-actions">
          <span class="tone-chip">${song.baseKey}</span>
          <button type="button" class="circle-btn edit-song-btn" data-id="${song.id}" aria-label="Editar ${song.title}" title="Editar canción">
            <span class="material-symbols-outlined">edit</span>
          </button>
          <button type="button" class="circle-btn add-song-btn" data-id="${song.id}" aria-label="Agregar ${song.title}">
            <span class="material-symbols-outlined">add</span>
          </button>
        </div>
      `;
      list.appendChild(card);
    });
  }

  function createSetlistRow(song, choices, choiceType) {
    const row = document.createElement('div');
    row.className = 'setlist-item';

    let selectHtml = '';
    if (Array.isArray(choices) && choices.length) {
      const property = choiceType === 'genre' ? 'genre' : 'moment';
      const currentChoice = choices.includes(song[property]) ? song[property] : choices[0];
      const optionsHtml = choices
        .map((choice) => `<option value="${choice}" ${choice === currentChoice ? 'selected' : ''}>${choice}</option>`)
        .join('');
      const selectClass = choiceType === 'genre' ? 'genre-mini-select' : 'moment-mini-select';
      const label = choiceType === 'genre' ? 'Cambiar categoría' : 'Cambiar parte de Misa';
      selectHtml = `
        <select class="${selectClass}" data-id="${song.id}" aria-label="${label} de ${song.title}">
          ${optionsHtml}
        </select>
      `;
    }

    row.innerHTML = `
      <div class="setlist-item-info">
        <p class="setlist-item-title open-from-setlist" data-id="${song.id}">${song.title}</p>
        <span class="setlist-item-tone">Tono ${song.baseKey}</span>
      </div>
      <div class="setlist-item-controls">
        ${selectHtml}
        <button type="button" class="circle-btn move-up-btn" data-id="${song.id}" aria-label="Subir">
          <span class="material-symbols-outlined">arrow_upward</span>
        </button>
        <button type="button" class="circle-btn move-down-btn" data-id="${song.id}" aria-label="Bajar">
          <span class="material-symbols-outlined">arrow_downward</span>
        </button>
        <button type="button" class="circle-btn is-danger remove-setlist-btn" data-id="${song.id}" aria-label="Quitar ${song.title}">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>
    `;
    return row;
  }

  function renderSetlist() {
    const groupsContainer = document.getElementById('setlist-groups');
    groupsContainer.innerHTML = '';

    const activeIds = getActiveSetlistIds();
    const items = activeIds.map((id) => songs.find((s) => s.id === id)).filter(Boolean);

    const seasonInfo = getActiveSeasonInfo();
    const seasonBtn = document.getElementById('liturgy-season-btn');
    const seasonLabelEl = document.getElementById('liturgy-season-label');
    if (seasonLabelEl) seasonLabelEl.textContent = seasonInfo.name;
    if (seasonBtn) seasonBtn.style.display = state.category === 'Misas' ? 'inline-flex' : 'none';

    if (!Array.isArray(state.hiddenMassParts)) {
      state.hiddenMassParts = [];
    }

    if (state.category === 'Misas') {
      const visibleItems = items.filter((song) => {
        const moment = MASS_PARTS.includes(song.moment) ? song.moment : MASS_PARTS[0];
        return !state.hiddenMassParts.includes(moment);
      });
      document.getElementById('setlist-count').textContent = `${visibleItems.length} cantos`;
      document.getElementById('setlist-subtitle').textContent = 'Misa · Entrada a Salida';

      const tipEl = document.createElement('p');
      tipEl.className = 'season-note';
      tipEl.textContent = seasonInfo.tip;
      groupsContainer.appendChild(tipEl);

      MASS_PARTS.forEach((partName) => {
        const isHidden = state.hiddenMassParts.includes(partName);
        const partSongs = isHidden
          ? []
          : items.filter((song) => {
              const moment = MASS_PARTS.includes(song.moment) ? song.moment : MASS_PARTS[0];
              return moment === partName;
            });

        const block = document.createElement('div');
        const header = document.createElement('div');
        header.className = 'moment-header' + (isHidden ? ' is-hidden-moment' : '');

        const titleEl = document.createElement('h3');
        titleEl.className = 'moment-label';
        titleEl.textContent = isHidden
          ? `${partName} · Oculta`
          : partSongs.length
            ? `${partName} (${partSongs.length})`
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

        const togglePartBtn = document.createElement('button');
        togglePartBtn.type = 'button';
        togglePartBtn.className = 'tiny-icon-btn toggle-part-btn';
        togglePartBtn.setAttribute('data-part', partName);
        togglePartBtn.setAttribute('title', isHidden ? `Mostrar ${partName}` : `Ocultar ${partName}`);
        togglePartBtn.setAttribute('aria-label', isHidden ? `Mostrar ${partName}` : `Ocultar ${partName}`);
        togglePartBtn.innerHTML = `<span class="material-symbols-outlined">${isHidden ? 'visibility' : 'visibility_off'}</span>`;
        actionsEl.appendChild(togglePartBtn);

        header.appendChild(titleEl);
        header.appendChild(actionsEl);
        block.appendChild(header);

        partSongs.forEach((song) => block.appendChild(createSetlistRow(song, MASS_PARTS, 'moment')));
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
      items.forEach((song) => block.appendChild(createSetlistRow(song)));
      groupsContainer.appendChild(block);
    } else {
      document.getElementById('setlist-count').textContent = `${items.length} temas`;
      document.getElementById('setlist-subtitle').textContent = 'Eventos · canciones por categoría';

      const eventCategories = getEventCategories(items);
      eventCategories.forEach((category) => {
        const categorySongs = items.filter((song) => (song.genre || 'Otro') === category);
        const block = document.createElement('div');
        block.innerHTML = `
          <div class="moment-header">
            <h3 class="moment-label">${category} (${categorySongs.length})</h3>
            <button type="button" class="tiny-icon-btn add-for-part-btn" data-part="${category}" aria-label="Agregar a ${category}">
              <span class="material-symbols-outlined">add</span>
            </button>
          </div>
        `;
        categorySongs.forEach((song) => block.appendChild(createSetlistRow(song, eventCategories, 'genre')));
        groupsContainer.appendChild(block);
      });
    }
  }

  function updateLobbyCounts() {
    const misas = songs.filter((s) => s.category === 'Misas' && getSongScope(s) === 'religioso').length;
    const religioso = songs.filter((s) => getSongScope(s) === 'religioso').length;
    const eventos = songs.filter((s) => s.category === 'Eventos' && getSongScope(s) === 'secular').length;

    const elMisas = document.getElementById('count-misas');
    const elReligioso = document.getElementById('count-religioso');
    const elEventos = document.getElementById('count-eventos');
    if (elMisas) elMisas.textContent = `${misas} cantos`;
    if (elReligioso) elReligioso.textContent = `${religioso} temas`;
    if (elEventos) elEventos.textContent = `${eventos} temas`;
  }

  function syncEditorScopeFields() {
    const scopeSelect = document.getElementById('new-repertoire-type');
    const genreSelect = document.getElementById('new-genre');
    const momentSelect = document.getElementById('new-moment');
    const momentField = document.getElementById('new-moment-field');
    if (!scopeSelect || !genreSelect || !momentSelect || !momentField) return;

    const targetScope = scopeSelect.value;
    momentField.hidden = targetScope !== 'religioso';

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
      const optScope = opt.getAttribute('data-scope') || 'secular';
      const allowed = targetScope === 'religioso' && optScope === 'religioso';
      opt.hidden = !allowed;
      opt.disabled = !allowed;
    });
    Array.from(momentSelect.querySelectorAll('optgroup')).forEach((group) => {
      group.hidden = !Array.from(group.querySelectorAll('option')).some((opt) => !opt.disabled);
    });
    if (momentSelect.selectedOptions[0] && momentSelect.selectedOptions[0].disabled) {
      const firstMoment = Array.from(momentSelect.options).find((opt) => !opt.disabled);
      if (firstMoment) momentSelect.value = firstMoment.value;
    }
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

  function openSongEditor(songId) {
    const form = document.getElementById('new-song-form');
    const song = songId ? songs.find((candidate) => candidate.id === songId) : null;
    if (songId && !song) return;

    form.reset();
    editingSongId = song ? song.id : null;
    document.getElementById('editor-title').textContent = song
      ? 'Editar canción'
      : 'Agregar Canción al Repertorio';
    document.getElementById('btn-save-song').textContent = song
      ? 'Guardar cambios'
      : 'Guardar en Repertorio';
    document.getElementById('btn-delete-song').hidden = !song;

    const scope = song ? getSongScope(song) : getCategoryScope(state.category);
    document.getElementById('new-repertoire-type').value = scope;
    syncEditorScopeFields();
    syncEditorLyricsMode();

    if (song) {
      document.getElementById('new-title').value = song.title;
      setEditorSelectValue(document.getElementById('new-genre'), song.genre, scope);
      setEditorSelectValue(document.getElementById('new-key'), song.baseKey);
      if (scope === 'religioso') {
        setEditorSelectValue(
          document.getElementById('new-moment'),
          MASS_PARTS.includes(song.moment) ? song.moment : RELIGIOUS_GENERAL_MOMENT
        );
      }
      document.getElementById('new-chordpro').value = song.chordPro;
    }

    document.getElementById('chord-convert-status').textContent = '';
    renderEditorPreview();
    document.getElementById('modal-editor').hidden = false;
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
  }

  function removeSongFromSetlists(songId) {
    Object.keys(state.setlistsByCategory).forEach((category) => {
      const setlist = state.setlistsByCategory[category];
      if (Array.isArray(setlist)) {
        state.setlistsByCategory[category] = setlist.filter((id) => id !== songId);
      }
    });
    savedSetlists = savedSetlists.map((preset) => Object.assign({}, preset, {
      songIds: (Array.isArray(preset.songIds) ? preset.songIds : []).filter((id) => id !== songId)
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
    songs = songs.filter((candidate) => candidate.id !== deletedId);
    removeSongFromSetlists(deletedId);
    if (state.currentSongId === deletedId) {
      state.currentSongId = songs.length ? songs[0].id : '';
      state.semitoneOffset = 0;
    }

    editingSongId = null;
    document.getElementById('modal-editor').hidden = true;
    updateLobbyCounts();
    renderCatalog();
    renderSetlist();
    renderStage();
    saveState();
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
    const speedVal = isScrolling ? SCROLL_STEPS[scrollStepIndex] : 0.0;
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

  function stepAutoScroll(timestamp) {
    if (!isScrolling) {
      lastFrameTime = null;
      return;
    }
    if (lastFrameTime !== null) {
      const dt = Math.min(100, timestamp - lastFrameTime);
      const pxPerSec = 28 * SCROLL_STEPS[scrollStepIndex];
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
    if (SCROLL_STEPS[scrollStepIndex] === 0) {
      scrollStepIndex = 2;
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

  function playTone(freq) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 1.1);
    } catch (_) {}
  }

  function bindEvents() {
    document.querySelectorAll('[data-go-view]').forEach((btn) => {
      btn.addEventListener('click', () => showView(btn.getAttribute('data-go-view')));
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
        setActiveMobilePanel('setlist');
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
        setActiveMobilePanel('setlist');
        syncTabs();
        renderCatalog();
        renderSetlist();
        saveState();
      });
    });

    document.querySelectorAll('.mobile-panel-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        setActiveMobilePanel(tab.getAttribute('data-mobile-panel'));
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

    const seasonBtn = document.getElementById('liturgy-season-btn');
    if (seasonBtn) {
      seasonBtn.addEventListener('click', () => {
        const current = getActiveSeasonInfo().name;
        manualSeason = SEASONS[(SEASONS.indexOf(current) + 1) % SEASONS.length];
        renderSetlist();
      });
    }

    const saveSetBtn = document.getElementById('btn-save-setlist');
    if (saveSetBtn) {
      saveSetBtn.addEventListener('click', () => {
        const name = prompt('Nombre para guardar este setlist:', `${state.category} — Set`);
        if (!name || !name.trim()) return;
        savedSetlists.push({
          id: 'set-' + Date.now(),
          name: name.trim(),
          category: state.category,
          songIds: getActiveSetlistIds().slice()
        });
        saveState();
      });
    }

    const loadSetBtn = document.getElementById('btn-load-setlist');
    if (loadSetBtn) {
      loadSetBtn.addEventListener('click', () => {
        if (!savedSetlists.length) {
          alert('Aún no tienes setlists guardados.');
          return;
        }
        const optionsText = savedSetlists.map((p, i) => `${i + 1}. ${p.name} (${p.category})`).join('\n');
        const pick = prompt(`Escribe el número del setlist a cargar:\n${optionsText}`);
        const idx = Number(pick) - 1;
        if (!Number.isNaN(idx) && savedSetlists[idx]) {
          const chosen = savedSetlists[idx];
          const chosenCategory = chosen.category === 'Religioso'
            ? RELIGIOUS_GENERAL_CATEGORY
            : chosen.category;
          state.category = chosenCategory;
          state.setlistsByCategory[chosenCategory] = chosen.songIds.slice();
          syncTabs();
          renderCatalog();
          renderSetlist();
          saveState();
        }
      });
    }

    document.addEventListener('click', (e) => {
      const editSongBtn = e.target.closest('.edit-song-btn');
      if (editSongBtn) {
        openSongEditor(editSongBtn.getAttribute('data-id'));
        return;
      }

      const togglePartBtn = e.target.closest('.toggle-part-btn');
      if (togglePartBtn) {
        const part = togglePartBtn.getAttribute('data-part');
        const idx = state.hiddenMassParts.indexOf(part);
        if (idx === -1) state.hiddenMassParts.push(part);
        else state.hiddenMassParts.splice(idx, 1);
        renderSetlist();
        saveState();
        return;
      }

      const addForPartBtn = e.target.closest('.add-for-part-btn');
      if (addForPartBtn) {
        state.quickAddPart = addForPartBtn.getAttribute('data-part');
        renderSetlist();
        saveState();
        document.getElementById('search-input').focus();
        return;
      }

      const addBtn = e.target.closest('.add-song-btn');
      if (addBtn) {
        const song = songs.find((s) => s.id === addBtn.getAttribute('data-id'));
        if (!song) return;

        const scope = getSongScope(song);
        const songCategory = song.category;
        let targetCategory = state.category;
        if (state.catalogScope !== 'category' || scope !== getCategoryScope(state.category)) {
          if (songCategory === 'Misas' && scope === 'religioso') {
            targetCategory = 'Misas';
          } else if (isReligiousGeneralCategory(songCategory) && scope === 'religioso') {
            targetCategory = RELIGIOUS_GENERAL_CATEGORY;
          } else if (songCategory === 'Eventos' && scope === 'secular') {
            targetCategory = 'Eventos';
          } else {
            targetCategory = scope === 'religioso' ? RELIGIOUS_GENERAL_CATEGORY : 'Eventos';
          }
        }
        if (targetCategory === 'Eventos') {
          const targetGenres = getEventCategories(
            songs.filter((candidate) => getSongScope(candidate) === 'secular')
          );
          if (targetGenres.includes(state.quickAddPart)) {
            song.genre = state.quickAddPart;
          }
          song.category = 'Eventos';
          song.moment = '';
        } else {
          const targetParts = targetCategory === 'Misas' ? MASS_PARTS : [RELIGIOUS_GENERAL_MOMENT];
          if (targetParts.includes(state.quickAddPart)) {
            song.moment = state.quickAddPart;
          } else if (!targetParts.includes(song.moment)) {
            song.moment = targetParts[0];
          }
          song.category = targetCategory;
        }
        state.category = targetCategory;
        syncTabs();
        getActiveSetlistIds().push(song.id);
        renderSetlist();
        renderCatalog();
        saveState();
        return;
      }

      const removeBtn = e.target.closest('.remove-setlist-btn');
      if (removeBtn) {
        const list = getActiveSetlistIds();
        const idx = list.indexOf(removeBtn.getAttribute('data-id'));
        if (idx !== -1) {
          list.splice(idx, 1);
          renderSetlist();
          saveState();
        }
        return;
      }

      const upBtn = e.target.closest('.move-up-btn');
      if (upBtn) {
        const list = getActiveSetlistIds();
        const idx = list.indexOf(upBtn.getAttribute('data-id'));
        if (idx > 0) {
          [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
          renderSetlist();
          saveState();
        }
        return;
      }

      const downBtn = e.target.closest('.move-down-btn');
      if (downBtn) {
        const list = getActiveSetlistIds();
        const idx = list.indexOf(downBtn.getAttribute('data-id'));
        if (idx !== -1 && idx < list.length - 1) {
          [list[idx], list[idx + 1]] = [list[idx + 1], list[idx]];
          renderSetlist();
          saveState();
        }
        return;
      }

      const openSetlistSong = e.target.closest('.open-from-setlist');
      if (openSetlistSong) {
        state.currentSongId = openSetlistSong.getAttribute('data-id');
        state.semitoneOffset = 0;
        renderStage();
        saveState();
        showView('view-stage');
      }
    });

    document.addEventListener('change', (e) => {
      const genreSelect = e.target.closest('.genre-mini-select');
      if (genreSelect) {
        const song = songs.find((s) => s.id === genreSelect.getAttribute('data-id'));
        if (song) {
          song.genre = genreSelect.value;
          renderSetlist();
          renderCatalog();
          saveState();
        }
        return;
      }

      const momentSelect = e.target.closest('.moment-mini-select');
      if (!momentSelect) return;

      const song = songs.find((s) => s.id === momentSelect.getAttribute('data-id'));
      if (song) {
        song.moment = momentSelect.value;
        renderSetlist();
        saveState();
      }
    });

    document.getElementById('btn-start-stage').addEventListener('click', () => {
      const list = getActiveSetlistIds();
      if (list.length) state.currentSongId = list[0];
      state.semitoneOffset = 0;
      renderStage();
      saveState();
      showView('view-stage');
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
      state.lyricSize = Math.max(20, state.lyricSize - 2);
      renderStage();
      saveState();
    });

    document.getElementById('font-up').addEventListener('click', () => {
      state.lyricSize = Math.min(40, state.lyricSize + 2);
      renderStage();
      saveState();
    });

    document.getElementById('toggle-scroll').addEventListener('click', () => {
      if (isScrolling) stopScrolling();
      else startScrolling();
    });

    const speedDownBtn = document.getElementById('speed-down');
    const speedUpBtn = document.getElementById('speed-up');
    if (speedDownBtn) {
      speedDownBtn.addEventListener('click', () => {
        scrollStepIndex = Math.max(0, scrollStepIndex - 1);
        if (SCROLL_STEPS[scrollStepIndex] === 0) stopScrolling();
        else if (!isScrolling) startScrolling();
        else updateSpeedUI();
      });
    }
    if (speedUpBtn) {
      speedUpBtn.addEventListener('click', () => {
        scrollStepIndex = Math.min(SCROLL_STEPS.length - 1, scrollStepIndex + 1);
        if (!isScrolling && SCROLL_STEPS[scrollStepIndex] > 0) startScrolling();
        else updateSpeedUI();
      });
    }

    function stepSong(dir) {
      const list = getActiveSetlistIds().length ? getActiveSetlistIds() : songs.map((s) => s.id);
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
    });
    ['btn-open-editor', 'btn-open-editor-rep'].forEach((buttonId) => {
      const button = document.getElementById(buttonId);
      if (button) button.addEventListener('click', () => openSongEditor());
    });
    document.getElementById('btn-edit-stage-song').addEventListener('click', () => {
      openSongEditor(state.currentSongId);
    });
    document.getElementById('new-repertoire-type').addEventListener('change', syncEditorScopeFields);
    document.getElementById('new-chordpro').addEventListener('input', renderEditorPreview);
    document.getElementById('lyrics-input-mode').addEventListener('change', () => {
      document.getElementById('chord-convert-status').textContent = '';
      syncEditorLyricsMode();
      renderEditorPreview();
    });
    document.getElementById('btn-convert-chords').addEventListener('click', () => {
      const textarea = document.getElementById('new-chordpro');
      const converted = convertChordLinesToChordPro(textarea.value);
      textarea.value = converted.text;
      document.getElementById('chord-convert-status').textContent = converted.convertedCount
        ? `Se convirtieron ${converted.convertedCount} línea(s) de acordes.`
        : 'No se detectaron líneas de acordes sobre la letra.';
      renderEditorPreview();
      textarea.focus();
    });
    document.querySelectorAll('[data-section-tag]').forEach((button) => {
      button.addEventListener('click', () => insertSectionTag(button.getAttribute('data-section-tag')));
    });
    document.getElementById('btn-delete-song').addEventListener('click', deleteEditingSong);
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.getAttribute('data-close-modal')).hidden = true;
        if (btn.getAttribute('data-close-modal') === 'modal-editor') {
          editingSongId = null;
        }
      });
    });

    document.querySelectorAll('.string-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const freq = Number(btn.getAttribute('data-freq'));
        const note = btn.getAttribute('data-note');
        document.getElementById('tuner-note').textContent = note;
        document.getElementById('tuner-status').textContent = `Referencia ${freq} Hz`;
        playTone(freq);
      });
    });

    document.getElementById('btn-mic-tuner').addEventListener('click', async () => {
      const statusEl = document.getElementById('tuner-status');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        statusEl.textContent = 'Micrófono no disponible en este navegador';
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
        statusEl.textContent = 'Micrófono listo — usa las cuerdas o conecta un afinador de clip';
      } catch (_) {
        statusEl.textContent = 'Permiso de micrófono denegado';
      }
    });

    document.getElementById('new-song-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('new-title').value.trim();
      const repertoireType = document.getElementById('new-repertoire-type').value;
      const genre = document.getElementById('new-genre').value;
      const baseKey = document.getElementById('new-key').value;
      const moment = repertoireType === 'religioso'
        ? document.getElementById('new-moment').value
        : '';
      const chordPro = getEditorChordProText().trim();
      if (!title || !chordPro) return;

      const category = getSongDestinationCategory(repertoireType, moment);
      const songData = {
        title,
        category,
        repertoireType,
        genre,
        moment,
        baseKey,
        meta: '',
        chordPro
      };

      if (editingSongId) {
        const index = songs.findIndex((song) => song.id === editingSongId);
        if (index === -1) return;

        const existingSong = songs[index];
        const updatedSong = normalizeSong(Object.assign({}, existingSong, songData, {
          meta: existingSong.meta || ''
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

      editingSongId = null;
      document.getElementById('modal-editor').hidden = true;
      document.getElementById('new-song-form').reset();
      syncEditorLyricsMode();
      updateLobbyCounts();
      renderCatalog();
      renderSetlist();
      renderStage();
      saveState();
    });
  }

  function syncTabs() {
    document.querySelectorAll('.cat-tab').forEach((tab) => {
      const active = tab.getAttribute('data-category') === state.category;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
  }

  function setActiveMobilePanel(panel) {
    if (panel !== 'setlist' && panel !== 'catalog') return;
    activeMobilePanel = panel;

    const grid = document.querySelector('.repertoire-grid');
    if (grid) grid.setAttribute('data-mobile-panel', activeMobilePanel);

    document.querySelectorAll('.mobile-panel-tab').forEach((tab) => {
      const active = tab.getAttribute('data-mobile-panel') === activeMobilePanel;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
  }

  loadState();
  if (state.category !== 'Misas' && state.category !== RELIGIOUS_GENERAL_CATEGORY && state.category !== 'Eventos') {
    state.category = 'Misas';
  }
  setActiveMobilePanel(activeMobilePanel);
  syncTabs();
  applyModeUI();
  updateSpeedUI();
  updateLobbyCounts();
  renderCatalog();
  renderSetlist();
  renderStage();
  bindEvents();
})();