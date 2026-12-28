/* =====================================================================
 * store.js ── 圓框與手帳的資料層：存檔、勾選、篩選、匯出匯入
 *
 * 不碰畫面。和原版 app.js 使用同一組 localStorage key 與備份格式，
 * 規則（篩選、活動檔期、存檔檢查）一律沿用 JournalCore。
 * ===================================================================== */
const Store = (() => {
  'use strict';

  const KEY = 'heartopia-five-star-atlas.v1';
  const HABITAT = ['fish', 'bugs', 'birds'];
  const TIME_KEYS = ['0-6時', '6-12時', '12-18時', '18-24時'];

  let data = null; // AtlasData 的載入結果
  let items = [];
  let retired = [];
  let limited = new Set();
  let state = null;
  let backupMeta = {};
  let locked = false; // 存檔讀不懂時停止寫入，避免蓋掉玩家紀錄
  let saveText = ''; // 首頁顯示的儲存狀態
  let lockText = ''; // 停止寫入的原因
  let savedText = null; // 這個分頁上次讀到或寫入的存檔內容
  let savedProgressKey = '';
  const progressKey = () => JSON.stringify([state.done, state.achievements, state.pets]);
  let allowed = {}; // 各分類通過篩選的 id（快取）
  const rows = {};
  const listeners = [];
  let notify = () => {};

  const read = (k, fallback = null) => {
    try {
      const v = localStorage.getItem(k);
      return v === null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  };
  const write = (k, v) => {
    try {
      localStorage.setItem(k, v);
      return true;
    } catch (e) {
      return false;
    }
  };
  const parse = text => {
    try {
      return JSON.parse(text) || {};
    } catch (e) {
      return {};
    }
  };

  /* ---------- 載入 ---------- */

  async function load(onNotify) {
    notify = onNotify || notify;
    data = await AtlasData.loadOrShowError();
    if (!data) return null;
    items = data.items.map(i => JournalCore.applyEventSchedule(i, Date.now(), data.activitySchedules));
    retired = data.retiredItemIds || [];
    limited = new Set(data.limitedMaterials || []);
    computeCosts();
    buildRows();
    readState(true);
    backupMeta = parse(read(KEY + '.backup', '{}'));
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', refreshSchedules);
    document.addEventListener('visibilitychange', () => document.hidden || refreshSchedules());
    refreshSchedules();
    return data;
  }

  let eventTimer;
  function refreshSchedules() {
    clearTimeout(eventTimer);
    const now = Date.now();
    let changed = false;
    data.items.forEach((source, index) => {
      const updated = JournalCore.applyEventSchedule(source, now, data.activitySchedules), current = items[index];
      if (['kind', 'eventStatus', 'eventAvailable'].every(k => current[k] === updated[k])) return;
      Object.assign(current, updated);
      changed = true;
    });
    if (changed) {
      computeCosts();
      allowed = {};
      emit();
    }
    // 排到下一個開始或結束的時間點
    const next = [...data.items.map(i => i.eventSchedule), ...Object.values(data.activitySchedules || {})]
      .flatMap(s => [s?.startsAt, s?.endsAt])
      .filter(Boolean)
      .map(Date.parse)
      .filter(t => t > now);
    if (next.length) eventTimer = setTimeout(refreshSchedules, Math.min(Math.max(1, Math.min(...next) - now), 2147483647));
  }

  // 料理成本以材料目錄即時計算（材料單價都已知時）
  function computeCosts() {
    const byName = new Map();
    for (const m of data.materials) {
      byName.set(m.name, m);
      for (const a of m.aliases || []) byName.set(a, m);
    }
    for (const i of items) {
      if (i.category !== 'dishes' || !i.economics) continue;
      const list = Object.entries(i.ingredients || {});
      if (!list.length || !list.every(([n]) => Number.isFinite(byName.get(n)?.cost))) continue;
      const cost = list.reduce((sum, [n, q]) => sum + byName.get(n).cost * q, 0);
      // 各星級利潤跟著同一個成本重算（排序與詳情都用這份）
      const stars = (i.economics.stars || []).map(s => ({ ...s, profit: Number.isFinite(s.price) ? s.price - cost : null }));
      i.economics = { ...i.economics, cost, stars };
    }
  }

  // 一列＝畫面上的一個項目；花卉把同名的各花色併成一列
  function buildRows() {
    for (const c of JournalCore.categories) {
      const list = items.filter(i => i.category === c);
      // fixed：僅供展示、不能勾選的項目（和原版一樣列出來，但不算進度）
      const make = i => ({ cat: c, key: c + ':' + i.id, name: i.name, item: i, ids: [i.id], colors: null, fixed: i.trackable === false });
      if (c !== 'plants') {
        rows[c] = list.map(make);
        continue;
      }
      const crops = [];
      const flowers = new Map();
      for (const i of list) {
        if (i.plantType === 'crop') {
          crops.push(make(i));
          continue;
        }
        let row = flowers.get(i.name);
        if (!row) flowers.set(i.name, (row = { ...make(i), ids: [], colors: [], stars: [] }));
        if (i.trackable === false) row.fixed = true;
        if (i.color && !row.colors.includes(i.color)) {
          row.colors.push(i.color);
          row.ids.push(i.id);
          row.stars.push(i.stars?.[0] || 0);
        } else if (!i.color && !row.ids.length) {
          row.ids.push(i.id);
          row.fixed = true;
        }
      }
      rows[c] = [...crops, ...flowers.values()];
    }
  }

  function lock(reason) {
    locked = true;
    lockText = reason;
    saveText = '⚠ 進度讀取異常';
    notify(reason);
  }

  // fresh：剛開啟網站時，時段改回現在、搜尋清空
  function readState(fresh) {
    savedText = read(KEY);
    const loaded = JournalCore.loadSaved(savedText, items, retired);
    state = loaded.state;
    locked = false;
    if (loaded.damaged) lock(loaded.damaged);
    else if (fresh) {
      const text = JournalCore.withDefaults(savedText);
      if (text !== savedText && write(KEY, text)) savedText = text;
    }
    if (fresh) resetSession();
    else allowed = {};
    const hasProgress = Object.keys(state.done).length || Object.keys(state.achievements).length || state.pets.length;
    saveText = locked ? '⚠ 進度讀取異常' : hasProgress ? '✓ 本機保存已就緒' : '尚未開始記錄';
    savedProgressKey = progressKey();
  }

  // 和原版相同：篩選沿用上次設定，只有時段改回現在、搜尋清空
  function resetSession() {
    for (const c of JournalCore.categories)
      state.filters[c] = { ...state.filters[c], time: JournalCore.defaults(c).time, search: '' };
    allowed = {};
  }

  function onStorage(e) {
    if (e.key === KEY + '.backup') {
      backupMeta = parse(e.newValue || '{}');
      emit();
    } else if (e.key === KEY) {
      // 其他分頁存了壞掉的內容：保留目前畫面，停止寫入
      const damaged = JournalCore.loadSaved(read(KEY), items, retired).damaged;
      if (damaged) lock(damaged);
      else {
        readState(false);
        saveText = '✓ 已同步其他分頁';
      }
      emit();
    }
  }

  const emit = () => listeners.forEach(fn => fn());

  // 其他分頁剛存、還沒同步過來的紀錄先併進來，才不會互相蓋掉；存檔壞掉時停止寫入
  function pull() {
    const text = read(KEY);
    if (text === savedText) return true;
    const damaged = JournalCore.mergeSaved(text, savedProgressKey, state, items, retired);
    if (damaged) lock(damaged);
    return !damaged;
  }
  function push() {
    const text = JSON.stringify(state);
    if (!write(KEY, text)) return false;
    savedText = text;
    return true;
  }

  function commit() {
    allowed = {};
    if (locked) {
      // 只有收藏進度變了才提醒，換分類、改篩選不算
      const key = progressKey();
      if (key !== savedProgressKey) {
        savedProgressKey = key;
        notify(lockText);
      }
    } else if (pull()) {
      const ok = push();
      // 只有收藏進度變了才顯示「已儲存」（換分類、改篩選不算）
      const key = progressKey();
      if (!ok) {
        saveText = '⚠ 未儲存，請匯出備份';
        notify('瀏覽器無法保存進度；請按「匯出備份」保留這次勾選。');
      } else if (key !== savedProgressKey) {
        savedProgressKey = key;
        saveText = '✓ 已儲存在本機';
      }
    }
    emit();
  }

  /* ---------- 勾選 ---------- */

  const isDone = row => !row.fixed && row.ids.length > 0 && row.ids.every(id => !!state.done[id]);
  const colorsDone = row => row.ids.map(id => !!state.done[id]);

  function mark(ids, on) {
    for (const id of ids) {
      if (on) state.done[id] = true;
      else delete state.done[id];
    }
    commit();
  }
  // 勾五星＝全部花色；花色全收齊＝自動五星
  const setRow = (row, on) => row.fixed || mark(row.ids, on);
  const toggleRow = row => row.fixed || mark(row.ids, !isDone(row));
  const toggleColor = (row, index) => row.fixed || mark([row.ids[index]], !state.done[row.ids[index]]);

  const trackable = c => rows[c].filter(row => !row.fixed);
  // 圖鑑裡列出的項目：不含取消勾選的過往活動
  const shown = c => rows[c].filter(row => JournalCore.isCounted(row.item, state.skipEvents));
  const hasPast = () => JournalCore.hasPast(items, state.skipEvents);
  // 進度與總數：不含玩家取消勾選的過往活動
  const progress = c => {
    const counted = shown(c).filter(row => !row.fixed);
    return [counted.filter(isDone).length, counted.length];
  };

  /* ---------- 篩選 ---------- */

  const filter = c => state.filters[c];

  function setFilter(c, patch) {
    Object.assign(state.filters[c], patch);
    // 天氣與時段：魚、蟲、鳥共用
    for (const key of ['weather', 'time'])
      if (key in patch) for (const h of HABITAT) state.filters[h][key] = patch[key];
    commit();
  }

  function passing(c, override) {
    const f = { ...state.filters[c], search: '', status: 'all', sort: 'number', ...override };
    return new Set(
      JournalCore.filterItems(items.filter(i => i.category === c), f, state.done, limited).map(i => i.id),
    );
  }

  // query：名稱、地點、食材、活動、解鎖方式都找（和原版同一套比對）
  function visible(c, query) {
    const ids = query ? passing(c, { search: query }) : (allowed[c] = allowed[c] || passing(c));
    const status = state.filters[c].status;
    return shown(c).filter(
      row =>
        row.ids.some(id => ids.has(id)) &&
        (status === 'all' || (status === 'done') === isDone(row)),
    );
  }

  // 換分類時沿用收錄類型、可獲取、完成狀態、當前活動優先（同原版）
  function switchCategory(from, to) {
    if (from !== to) {
      const a = state.filters[from];
      Object.assign(state.filters[to], { kind: [...a.kind], cookableOnly: a.cookableOnly, status: a.status, eventFirst: a.eventFirst });
    }
    state.active = to;
    commit();
  }

  // 清除篩選：天氣、時段保留（同原版「清除其他篩選」）
  const clearFilters = c =>
    setFilter(c, {
      eventFirst: false,
      level: 'all',
      kind: ['日常', '當前活動', '過往活動'],
      location: 'all',
      status: 'all',
      plantType: 'all',
      fiveStarOnly: false,
      cookableOnly: false,
      craftableOnly: false,
    });

  // 上次瀏覽的頁面（和原版共用：home、分類代碼、calculator、achievements、pets）
  const lastView = () => read(KEY + '.view', 'home');
  const rememberView = v => write(KEY + '.view', v);

  // 重設預設條件：目前分類的篩選與排序全部回到初始值（同原版）
  function resetFilters(c) {
    state.filters[c] = JournalCore.defaults(c);
    JournalCore.syncHabitatFilters(state, c);
    commit();
  }
  const places = c => JournalCore.locationChoices(items.filter(i => i.category === c && JournalCore.isCounted(i, state.skipEvents))).groups;

  // 從搜尋跳到某一項時放寬條件；回傳 true 代表時段或天氣也被切換了
  function reveal(row) {
    const c = row.cat;
    Object.assign(state.filters[c], {
      level: 'all',
      kind: ['日常', '當前活動', '過往活動'],
      location: 'all',
      cookableOnly: false,
      craftableOnly: false,
      status: 'all',
      fiveStarOnly: false,
      plantType: 'all',
    });
    let moved = false;
    const shows = override => row.ids.some(id => passing(c, override).has(id));
    if (HABITAT.includes(c) && !shows()) {
      const now = state.filters[c];
      const times = [now.time, ...TIME_KEYS];
      const weathers = [now.weather, '晴', '雨', '彩虹'];
      search: for (const weather of weathers)
        for (const time of times)
          if (shows({ weather, time })) {
            for (const h of HABITAT) Object.assign(state.filters[h], { weather, time });
            moved = true;
            break search;
          }
    }
    commit();
    return moved;
  }

  /* ---------- 備份 ---------- */

  // 和上次匯出／匯入相比，有幾項的五星完成狀態不同（花卉按整種花算）
  function changes() {
    const base = backupMeta.done && typeof backupMeta.done === 'object' ? backupMeta.done : {};
    return JournalCore.categories
      .flatMap(trackable)
      .filter(row => row.ids.every(id => !!base[id]) !== isDone(row)).length;
  }
  function rememberBackup(meta) {
    backupMeta = meta;
    write(KEY + '.backup', JSON.stringify(meta));
  }

  function exportBackup() {
    const backup = {
      app: 'heartopia-five-star-journal',
      version: 1,
      exportedAt: new Date().toISOString(),
      sourceFetchedAt: data.fetchedAt,
      state,
    };
    rememberBackup({ exportedAt: backup.exportedAt, done: { ...state.done } });
    emit();
    return {
      name: '心動小鎮五星進度-' + new Date().toLocaleDateString('sv-SE') + '.json',
      text: JSON.stringify(backup, null, 2),
    };
  }

  // 檢查備份檔；格式不對會丟出錯誤
  function readImport(text) {
    const pending = JournalCore.readBackup(JSON.parse(text), items, retired);
    const count = done => Object.keys(done).filter(id => done[id]).length;
    return {
      pending,
      current: count(state.done),
      incoming: count(pending.state.done),
      achievements: Object.keys(pending.state.achievements).length,
      pets: pending.state.pets.length,
      skipped: pending.skipped,
    };
  }

  // 回傳是否寫進瀏覽器
  function restore(pending, merge) {
    const imported = { ...pending.state.done };
    if (merge) {
      if (!locked) pull();
      state.done = { ...state.done, ...pending.state.done };
      state.achievements = { ...state.achievements, ...pending.state.achievements };
      state.pets = JournalCore.mergePets(state.pets, pending.state.pets);
    } else state = pending.state;
    locked = false;
    resetSession();
    const saved = push();
    savedProgressKey = progressKey();
    saveText = saved ? '✓ 已儲存在本機' : '⚠ 未儲存，請匯出備份';
    if (saved) rememberBackup({ importedAt: new Date().toISOString(), done: imported });
    emit();
    return saved;
  }

  /* ---------- 成就、寵物、料理計算機需要的資料 ---------- */

  const findRow = id => JournalCore.categories.flatMap(shown).find(row => row.ids.includes(id));

  function setAchievements(ids, on) {
    for (const id of ids) {
      if (on) state.achievements[id] = true;
      else delete state.achievements[id];
    }
    commit();
  }

  return {
    findRow,
    setAchievements,
    achievements: () => state.achievements,
    pets: () => state.pets,
    setPets(list) {
      state.pets = list;
      commit();
    },
    save: commit,
    skipEvents: () => state.skipEvents,
    setSkipEvents(names) {
      state.skipEvents = names;
      JournalCore.syncSkipped(state, items);
      commit();
    },
    data: () => data,
    items: c => items.filter(i => i.category === c),
    KEY,
    HABITAT,
    TIME_KEYS,
    load,
    onChange: fn => listeners.push(fn),
    rows: c => rows[c],
    shown,
    hasPast,
    switchCategory,
    clearFilters,
    lastView,
    rememberView,
    active: () => state.active,
    saveText: () => saveText,
    backupMeta: () => backupMeta,
    isDone,
    colorsDone,
    setRow,
    toggleRow,
    toggleColor,
    progress,
    filter,
    setFilter,
    visible,
    resetFilters,
    places,
    reveal,
    changes,
    exportBackup,
    readImport,
    restore,
    limited: name => limited.has(name),
    schedules: () => data?.activitySchedules || {},
  };
})();
