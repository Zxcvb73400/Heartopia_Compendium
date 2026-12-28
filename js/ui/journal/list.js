/* =====================================================================
 * list.js ── 圖鑑追蹤頁（分類膠囊、即時狀態列、篩選、排序、列表、展開區）與活動頁
 * ===================================================================== */
const List = (() => {
  'use strict';

  const { $, $$, esc, fmt, toast } = UI;
  const CATS = { fish: '釣魚', bugs: '捕蟲', birds: '觀鳥', plants: '園藝', dishes: '烹飪' };
  const ICON = Object.fromEntries(['fish', 'bugs', 'birds', 'plants', 'dishes'].map(c => [c, Journal.img('st-' + c, 'stk')]));
  const NOUN = { fish: '魚類', bugs: '蟲類', birds: '鳥類', plants: '花卉或作物', dishes: '料理' };
  const TIMES = ['0–6', '6–12', '12–18', '18–24'];
  const KINDS = ['日常', '當前活動', '過往活動'];
  // 過往活動全部不計入時，收錄類型不提供也不顯示「過往活動」
  const kindsShown = () => (Store.hasPast() ? KINDS : KINDS.slice(0, 2));
  const kindText = f => f.kind.filter(k => kindsShown().includes(k)).join('、') || '未選擇收錄類型';
  const WEATHER_STICKER = { 晴: 'wx-sun', 雨: 'wx-rain', 彩虹: 'wx-rb' };
  const WEATHER = [['晴', '晴天'], ['雨', '雨天'], ['彩虹', '彩虹日'], ['rainbow-only', '彩虹日限定']];
  const HEAD = {
    fish: ['出沒時段', '天氣', '魚影'],
    bugs: ['出沒時段', '天氣'],
    birds: ['五星時段', '五星天氣', '一般出沒'],
    plants: ['生長', '花色'],
  };
  // 排序鈕 → 原版的排序值（存在同一個欄位，兩版共用）
  const SORT_VALUE = { name: 'name', loc: 'location', lv: 'level', gr: 'growth', pr: 'price', pf: 'profit' };
  // 花色的實際顏色（資料內容，不隨外觀改變）
  const FLOWER = { 紅: '#C9525C', 黃: '#ECC85E', 白: '#D9CFBA', 粉: '#E495B0', 橙: '#E89A4F', 桃: '#D0608A', 黑: 'var(--fl-black,#4A4A4A)', 紫: '#9B7FD1', 藍: '#6E9FD6', 綠: '#6FA56A', 夜光: '#A9D4FF', 霞光: '#FFB36B' };

  // mat：依材料排序的方向（原版沒有這個排序值，只在本次畫面有效）
  const view = { cat: 'fish', query: '', mat: 0, open: new Set() };
  let eventName = '';
  let jumped = { name: '', word: '' }; // 上次從頂部搜尋跳來的項目與使用者打的字

  /* ---------- 單一項目的顯示 ---------- */

  const muted = text => '<span class="nl-s">' + text + '</span>';
  const NONE = muted('—');
  const raw = row => row.item.raw || {};
  const ingredients = row => Object.entries(row.item.ingredients || {});
  const places = row => Detail.places(row.item);
  const slots = row => (row.item.times || []).map(t => Store.TIME_KEYS.indexOf(t)).filter(i => i >= 0).sort();
  const weathers = row => {
    const w = row.item.weather || [];
    return w.length && w.length < 3 ? w : null;
  };
  const profitStar = () => Number(Store.filter('dishes').profitStar || 1);
  const economy = (row, star) => row.item.economics?.stars?.find(s => s.star === star);
  const price = (row, star) => economy(row, star)?.price ?? null;
  const profit = (row, star) => (JournalCore.excludesProfit(row.item) ? 'X' : economy(row, star)?.profit ?? null);
  const headOf = cat => (cat === 'dishes' ? ['材料', '★' + profitStar() + ' 售價', '★' + profitStar() + ' 利潤'] : HEAD[cat]);

  // [開始, 結束] 時段清單 → 「0–6、12–18 點」，相連合併、跨午夜合併
  function span(list) {
    const merged = [];
    for (const [a, b] of list.slice().sort((x, y) => x[0] - y[0])) {
      const last = merged[merged.length - 1];
      if (last && a <= last[1]) last[1] = Math.max(last[1], b);
      else merged.push([a, b]);
    }
    if (!merged.length) return '—';
    if (merged.length === 1 && merged[0][0] === 0 && merged[0][1] === 24) return '全天';
    if (merged.length > 1 && merged[0][0] === 0 && merged[merged.length - 1][1] === 24) {
      const first = merged.shift();
      merged[merged.length - 1][1] = first[1];
    }
    return merged.map(([a, b]) => a + '–' + b).join('、') + ' 點';
  }
  const slotSpan = row => span(slots(row).map(i => [i * 6, i * 6 + 6]));

  const timeCell = row => {
    const s = slots(row);
    if (s.length === 4) return muted('全天');
    return slotSpan(row);
  };
  const weatherCell = list =>
    list && list.length
      ? list.map(esc).join('、')
      : muted('不限');

  function birdCells(row) {
    const five = row.item.fiveStar;
    let time = NONE, weather = NONE;
    if (five) {
      const ranges = [...String(five.timeLabel || '').matchAll(/(\d\d):00～(\d\d):00/g)].map(m => [+m[1], +m[2]]);
      if ((five.times || []).length === 4) time = '<b>全天</b>';
      else if (ranges.length) {
        const text = span(ranges);
        time = '<b>' + text + '</b>';
      }
      weather = (five.weather || []).length ? '<b>' + weatherCell(five.weather) + '</b>' : muted('不限');
    }
    const general = (slots(row).length === 4 ? '全天' : slotSpan(row)) + '・' + (weathers(row) ? weathers(row).join('、') : '不限');
    return [time, weather, muted(esc(general))];
  }

  function flowerDots(row) {
    const done = Store.colorsDone(row);
    const dots = row.colors.map((name, k) =>
      '<i class="' + (done[k] ? 'on' : '') + '" style="--fc:' + (FLOWER[name] || 'currentColor') + '" title="' + esc(name) + (done[k] ? '（已收集）' : '（未收集）') + '"></i>').join('');
    return '<div class="nl-mini"><div class="nl-dots">' + dots + '</div><span><b>' + done.filter(Boolean).length + '</b>/' + done.length + '</span></div>';
  }

  // 花色資料還沒有的花卉：不能勾選，沒有的資料一律寫「未知」
  const unknownFlower = row => row.cat === 'plants' && row.fixed;
  const orUnknown = (row, v) => (unknownFlower(row) && (v == null || v === '' || String(v).startsWith('N/A')) ? '未知' : v);

  function cells(row) {
    if (row.cat === 'fish') return [timeCell(row), weatherCell(weathers(row)), esc(raw(row)['魚影大小'] || '') || NONE];
    if (row.cat === 'bugs') return [timeCell(row), weatherCell(weathers(row))];
    if (row.cat === 'birds') return birdCells(row);
    if (row.cat === 'plants') return [esc(orUnknown(row, raw(row)['生長週期']) || '') || NONE, unknownFlower(row) ? '未知' : row.colors ? flowerDots(row) : ''];
    const mats = ingredients(row)
      .map(([name, q]) => '<span class="nl-mat"><span class="' + (Store.limited(name) ? 'nl-lim' : '') + '">' + esc(name) + '</span><span>×' + q + '</span></span>')
      .join('');
    const p = price(row, profitStar()), gain = profit(row, profitStar());
    return [
      mats ? '<div class="nl-mats">' + mats + '</div>' : NONE,
      p == null ? NONE : fmt(p),
      gain == null ? NONE : gain === 'X' ? 'X' : '<b class="' + (gain < 0 ? 'neg' : '') + '">' + fmt(gain) + '</b>',
    ];
  }

  const needsStation = row => JournalCore.needsActivityStation(row.item) === true;
  // 角落標籤：活動限定／限時材料／限時解鎖，由 JournalCore.acquisition 判斷
  const FLAG_CLASS = { 限時材料: ' mat', 限時解鎖: ' only' };
  const flagOf = row => {
    const flag = JournalCore.acquisition(row.item, { has: Store.limited });
    return flag ? '<span class="nl-flag' + (FLAG_CLASS[flag] || '') + '" title="' + JournalCore.ACQUISITION[flag] + '">' + flag + '</span>' : '';
  };

  function detail(row, linked) {
    const item = row.item, r = raw(row), out = [];
    const line = (parts, cls = '') => '<div class="nl-line ' + cls + '">' + parts.join('') + '</div>';
    const pair = (label, value) => '<span><small>' + label + '</small>' + value + '</span>';

    if (unknownFlower(row)) out.push(line([pair('花色', '未知')]));
    else if (row.fixed) out.push(line(['<span class="nl-note">僅供展示，不列入收集</span>']));
    if (row.cat === 'dishes') {
      const names = ingredients(row).map(a => a[0]).filter(Store.limited);
      const station = needsStation(row);
      if (station || names.length)
        out.push(line(['<span class="nl-note">' + (station ? '需限時料理台' : '') + (station && names.length ? '；' : '') + (names.length ? '限時材料：' + esc(names.join('、')) : '') + '</span>']));
      const parts = [];
      if (r['解鎖方式']) parts.push(pair('解鎖', linked && item.eventName
        ? '<button type="button" class="xbtn" data-ev="' + esc(item.eventName) + '" title="前往活動頁：' + esc(item.eventName) + '">' + esc(r['解鎖方式']) + ' →</button>'
        : esc(r['解鎖方式'])));
      if (r['製作方式']) parts.push(pair('製作方式', esc(r['製作方式'])));
      parts.push('<button type="button" class="xbtn" data-go="calc">加入計算機 →</button>');
      out.push(line(parts));
      out.push(Detail.economics(item));
    }
    if (row.cat === 'birds') out.push(Detail.bird(item));
    if (row.colors && !row.fixed) {
      const done = Store.colorsDone(row);
      const button = k => {
        const name = row.colors[k];
        return '<button type="button" role="checkbox" aria-checked="' + done[k] + '" class="' + (done[k] ? 'on' : '') + '" data-color="' + k + '" style="--fc:' + (FLOWER[name] || 'currentColor') + '" aria-label="' + esc(row.name + ' ' + name) + '"><i></i><b>' + esc(name) + '</b></button>';
      };
      const groups = [1, 2, 3, 4, 5, 0].map(star => {
        const keys = row.colors.map((_, k) => k).filter(k => row.stars[k] === star);
        const cost = star ? r[star + '星'] : '';
        const sale = cost == null || cost === '' ? '' : '<span class="nl-pr">' + (isNaN(+cost) ? (cost === 'N/A' ? '—' : esc(cost)) : fmt(+cost)) + '</span>';
        return keys.length || sale
          ? '<div class="nl-grp' + (keys.length ? '' : ' bare') + '"><em>' + (star ? '★'.repeat(star) : '花色') + '</em><div class="nl-cs">' + keys.map(button).join('') + '</div>' + sale + '</div>'
          : '';
      }).join('');
      out.push('<div class="nl-fl"><span class="nl-all"><button type="button" data-all="1">全選</button><button type="button" data-all="0">全取消</button></span><div class="nl-grps">' + groups + '</div></div>');
    }
    if (row.cat === 'plants' && r['種子價格'] !== '' && r['種子價格'] != null) out.push(line([pair('種子', esc(r['種子價格']))]));
    if (row.cat !== 'dishes') {
      const prices = [1, 2, 3, 4, 5].map(i => orUnknown(row, r[i + '星']));
      if (prices.some(v => v != null && v !== ''))
        out.push(line(['<span><small>售價</small></span>', ...prices.map((v, i) => pair('<i class="st">★</i>' + (i + 1), v == null || v === '' || v === 'N/A' ? '—' : isNaN(+v) ? esc(v) : fmt(+v)))], 'nl-sale' + (row.colors && !row.fixed ? ' dup' : '')));
    }
    out.push(Detail.tokens(item), Detail.drops(item));
    return out.join('') || line([muted('沒有其他資料')]);
  }

  /* ---------- 表格 ---------- */

  // linked：活動名稱可點，前往活動頁（活動頁自己就不用）
  function table(cat, list, linked) {
    const titles = headOf(cat);
    const head = '<div class="nl-row nl-th nl-' + cat + '"><div>五星</div><div>名稱</div><div class="nl-mid">' + titles.map(t => '<div>' + t + '</div>').join('') + '</div><div>等級</div><div></div></div>';
    const body = list.map(row => {
      const done = Store.isDone(row), open = view.open.has(row.key), item = row.item;
      const kind = item.kind || '日常';
      const tagClass = kind === '日常' ? 'nl-d' : kind === '過往活動' ? 'nl-p' : 'nl-e';
      const tag = JournalCore.kindLabel({ ...item, kind });
      const star = row.fixed
        ? '<button type="button" class="star" disabled title="' + (unknownFlower(row) ? '花色未知' : '僅供展示，不列入收集') + '" aria-label="' + esc(row.name) + (unknownFlower(row) ? ' 花色未知' : ' 僅供展示') + '"></button>'
        : '<button type="button" class="star' + (done ? ' on' : '') + '" data-star aria-pressed="' + done + '" aria-label="標記五星：' + esc(row.name) + '"></button>';
      const where = places(row);
      return '<div class="nl-item" data-key="' + esc(row.key) + '"><div class="nl-row nl-td nl-' + cat + (open ? ' open' : '') + '">'
        + flagOf(row)
        + '<div>' + star + '</div>'
        + '<div><div class="nl-name"><b>' + esc(row.name) + '</b>' + (linked && item.eventName ? '<button type="button" class="nl-tag ' + tagClass + '" data-ev="' + esc(item.eventName) + '" title="前往活動頁：' + esc(item.eventName) + '">' + esc(tag) + ' →</button>' : '<span class="nl-tag ' + tagClass + '">' + esc(tag) + '</span>') + '</div>' + (where ? '<div class="nl-sub">' + esc(where) + '</div>' : '') + '</div>'
        + '<div class="nl-mid">' + cells(row).map((v, i) => '<div' + (v ? ' data-label="' + titles[i] + '"' : '') + '>' + v + '</div>').join('') + '</div>'
        + '<div class="nl-lv">' + (item.level == null ? (unknownFlower(row) ? '未知' : '—') : esc(item.level) + ' 等') + '</div>'
        + '<button type="button" class="nl-chev" aria-expanded="' + open + '" aria-label="' + (open ? '收起詳情：' : '展開詳情：') + esc(row.name) + '">' + (open ? '▴' : '▾') + '</button></div>'
        + (open ? '<div class="nl-det">' + detail(row, linked) + '</div>' : '') + '</div>';
    }).join('');
    return '<div class="nl">' + head + body + '</div>';
  }

  /* ---------- 排序 ---------- */

  const sortName = key => ({ name: '名稱', loc: '地點', gr: '生長', mt: '材料', pr: '★' + profitStar() + ' 售價', pf: '★' + profitStar() + ' 利潤', lv: '等級' })[key];
  const sortKeys = cat => [
    'name',
    ...(Store.HABITAT.includes(cat) ? ['loc'] : []),
    ...(cat === 'plants' ? ['gr'] : []),
    ...(cat === 'dishes' ? ['mt', 'pr', 'pf'] : []),
    'lv',
  ];

  // 目前的排序：key 空字串代表預設
  function currentSort() {
    if (view.mat) return { key: 'mt', dir: view.mat };
    const value = Store.filter(view.cat).sort;
    const base = value.replace(/-(asc|desc)$/, '');
    const key = Object.keys(SORT_VALUE).find(k => SORT_VALUE[k] === base) || '';
    return { key, dir: value.endsWith('-desc') ? -1 : 1 };
  }

  function pickSort(key) {
    const now = currentSort();
    const dir = key && now.key === key ? -now.dir : 1;
    view.mat = key === 'mt' ? dir : 0;
    if (key === 'mt') {
      renderTable();
      return;
    }
    const base = SORT_VALUE[key];
    const value = !key ? 'number' : dir < 0 ? base + '-desc' : base === 'price' || base === 'profit' ? base + '-asc' : base;
    Store.setFilter(view.cat, { sort: value });
  }

  // 順序一律交給 JournalCore（和原版同一套：筆畫、生長時間、活動分組、未知值排最後）
  function sorted(list) {
    const f = { sort: view.mat ? 'number' : Store.filter(view.cat).sort, profitStar: String(profitStar()), eventFirst: Store.filter(view.cat).eventFirst };
    const item = row => (row.cat === 'plants' ? { ...row.item, color: '' } : row.item);
    const compare = (a, b) => JournalCore.compareItems(item(a), item(b), f);
    if (view.mat) {
      const text = row => ingredients(row).map(a => a[0]).join('');
      const last = row => (JournalCore.excludesProfit(row.item) ? 1 : 0);
      const first = row => (f.eventFirst && JournalCore.isCurrentEvent(row.item) ? 0 : 1);
      return list.sort((a, b) => last(a) - last(b) || first(a) - first(b) || text(a).localeCompare(text(b), 'zh-Hant') * view.mat || compare(a, b));
    }
    // 預設排序：日常 → 活動 → 過往活動（烹飪依編號）
    if (f.sort === 'number' && view.cat !== 'dishes') {
      const rank = row => (f.eventFirst && JournalCore.isCurrentEvent(row.item) ? -1 : (row.item.kind || '日常') === '日常' ? 0 : row.item.kind === '過往活動' ? 2 : 1);
      return list.sort((a, b) => rank(a) - rank(b) || compare(a, b));
    }
    return list.sort(compare);
  }

  function renderSort() {
    const now = currentSort();
    const button = (key, label) =>
      '<button type="button" data-sort="' + key + '" class="' + (now.key === key ? 'on' : '') + '" aria-pressed="' + (now.key === key) + '">'
      + label + (key && now.key === key ? (now.dir > 0 ? ' ▲' : ' ▼') : '') + '</button>';
    $('#sortBar').innerHTML = '<span>排序</span><div class="seg sortseg">'
      + button('', view.cat === 'dishes' ? '編號' : '預設') + sortKeys(view.cat).map(k => button(k, sortName(k))).join('') + '</div>';
  }

  /* ---------- 控制列 ---------- */

  const segment = (el, options, current) => {
    el.innerHTML = options
      .map(([v, label, cls]) => '<button type="button" data-v="' + v + '" class="' + (v === current ? 'on ' : '') + (cls || '') + '" aria-pressed="' + (v === current) + '">' + label + '</button>')
      .join('');
  };

  function renderPills() {
    const pills = $('#catPills');
    pills.innerHTML = Object.keys(CATS).map(c => {
      const [done, total] = Store.progress(c);
      return '<button type="button" class="' + (c === view.cat ? 'on' : '') + '" aria-pressed="' + (c === view.cat) + '" data-c="' + c + '">' + ICON[c] + '<span class="nm">' + CATS[c] + '</span><em>' + done + '/' + total + '</em></button>';
    }).join('');
    const on = pills.querySelector('.on');
    pills.scrollLeft = on.offsetLeft - (pills.clientWidth - on.offsetWidth) / 2;
  }

  const locationLabel = (cat, value) => {
    const name = value.replace(/^(group|exact):/, '');
    return cat === 'bugs' && name === '事件' ? '引蟲出洞（事件）' : Detail.placeLabel(name);
  };

  // 這個分類有進行中活動的項目時，才提供「當前活動優先」
  const hasCurrentEvent = cat => Store.rows(cat).some(row => JournalCore.isCurrentEvent(row.item));

  // 目前收起項目的條件（天氣、時段已經看得到，不重複列）
  function conditions(cat) {
    const f = Store.filter(cat), out = [];
    if (f.level !== 'all') out.push([f.level + ' 等以下', { level: 'all' }]);
    if (f.kind.length !== KINDS.length) out.push([kindText(f), { kind: [...KINDS] }]);
    if (Store.HABITAT.includes(cat) && f.location !== 'all') out.push([locationLabel(cat, f.location), { location: 'all' }]);
    if (f.cookableOnly) out.push(['當前可獲取', { cookableOnly: false }]);
    else if (cat === 'dishes' && f.craftableOnly) out.push(['當前可製作', { craftableOnly: false }]);
    if (f.eventFirst && hasCurrentEvent(cat)) out.push(['當前活動優先', { eventFirst: false }]);
    return out;
  }

  function renderControls() {
    const cat = view.cat, f = Store.filter(cat);
    // 只顯示這個分類用得到的控制項
    $$('#live [data-for]').forEach(el => (el.hidden = !el.dataset.for.split(' ').includes(cat)));
    // 捲到固定在上方時只當文字看
    $('#lvText').textContent = f.level === 'all' ? '不限等級' : f.level + ' 等';
    const shared = Store.filter('fish');
    segment($('#segTime'), [['all', '全部'], ...Store.TIME_KEYS.map((k, i) => [k, TIMES[i]])], shared.time);
    segment($('#segWx'), WEATHER.map(([v, label]) => [v, (WEATHER_STICKER[v] ? Journal.img(WEATHER_STICKER[v], 'stk') : '') + label]), shared.weather);
    segment($('#segPlant'), [['all', '全部'], ['flower', '花卉'], ['crop', '作物']], Store.filter('plants').plantType);
    segment($('#segStar'), [1, 2, 3, 4, 5].map(n => [String(n), '★' + n]), String(profitStar()));
    const five = !!Store.filter('birds').fiveStarOnly;
    $('#five').classList.toggle('on', five);
    $('#five').setAttribute('aria-pressed', five);
    segment($('#segDone'), [['all', '全部'], ['todo', '未完成'], ['done', '已完成']], f.status);
    // 按鈕上的數字＝目前正在收起項目的條件數，和下面的條件標籤一致
    const applied = conditions(cat);
    const n = applied.length;
    $('#advCount').hidden = !n;
    $('#advCount').textContent = n;
    $('#advBtn').classList.toggle('has', n > 0);
    // 收錄類型全選時沒有擋掉任何項目，只當文字顯示，不能取消、也不算進條件數
    const allKinds = f.kind.length === KINDS.length;
    $('#conds').hidden = !applied.length && !allKinds;
    $('#conds').innerHTML = '<span>目前篩選：</span>'
      + (allKinds ? '<span class="chip-all">全部收錄類型</span>' : '')
      + applied.map(([label], i) => '<button type="button" class="chip" data-cond="' + i + '" aria-label="取消條件：' + esc(label) + '">' + esc(label) + ' ×</button>').join('')
      + (applied.length ? '<button type="button" class="chip-clear" data-clear>清除其他篩選</button>' : '');
    renderAdvanced(f);
  }

  function renderAdvanced(f) {
    const c = view.cat, habitat = Store.HABITAT.includes(c);
    const option = (v, label, cur) => '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(label) + '</option>';
    const check = (key, label, checked, disabled) =>
      '<label class="adv-check"><input type="checkbox" data-adv="' + key + '"' + (checked ? ' checked' : '') + (disabled ? ' disabled' : '') + '>' + label + '</label>';
    $('#adv').innerHTML =
      '<label>愛好等級（含以下）<select data-adv="level">' + option('all', '不限', f.level) + Array.from({ length: 14 }, (_, i) => String(i + 1)).map(v => option(v, v + ' 等', f.level)).join('') + '</select></label>'
      + '<fieldset><legend>收錄類型</legend>' + kindsShown().map(k => '<label class="adv-check"><input type="checkbox" data-kind="' + k + '"' + (f.kind.includes(k) ? ' checked' : '') + '>' + k + '</label>').join('') + '</fieldset>'
      + (habitat ? '<label>地點<select data-adv="location">' + option('all', '不限', f.location) + Store.places(c).map(p => option('group:' + p, locationLabel(c, p), f.location)).join('') + '</select></label>' : '')
      + check('cookableOnly', '當前可獲取', f.cookableOnly)
      + (c === 'dishes' ? check('craftableOnly', '當前可製作', f.craftableOnly || f.cookableOnly, f.cookableOnly) : '')
      + (hasCurrentEvent(c) ? check('eventFirst', '當前活動優先', f.eventFirst) : '')
      + '<button type="button" class="btn" data-adv-reset>重設預設條件</button>';
  }

  // 沒有結果時說明原因，有套用條件就給「清除篩選」
  function emptyState() {
    const c = view.cat, f = Store.filter(c), applied = [];
    if (f.status !== 'all') applied.push({ todo: '未完成', done: '已完成' }[f.status]);
    if (view.query) applied.push('搜尋「' + view.query + '」');
    // 「當前活動優先」只影響排序，不會讓清單變空，不列為原因
    conditions(c).filter(([, off]) => !('eventFirst' in off)).forEach(([label]) => applied.push(label));
    if (c === 'plants' && f.plantType !== 'all') applied.push({ flower: '花卉', crop: '作物' }[f.plantType]);
    if (c === 'birds' && f.fiveStarOnly) applied.push('僅五星');
    return '<div class="card stub"><b>目前沒有符合條件的' + NOUN[c] + '。</b>'
      + (applied.length
        ? '<p>已套用：' + esc(applied.join(' · ')) + '</p><button type="button" class="btn pri" data-clear>清除篩選</button>'
        : Store.HABITAT.includes(c) ? '<p>試著調整天氣或時段。</p>' : '')
      + '</div>';
  }

  function renderTable() {
    const list = sorted(Store.visible(view.cat, view.query));
    renderSort();
    const hidden = Store.shown(view.cat).length - list.length;
    $('#listCount').textContent = '顯示 ' + list.length + ' 項' + (hidden ? ' · 另有 ' + hidden + ' 項未顯示' : '');
    $('#listBox').innerHTML = list.length ? table(view.cat, list, true) : emptyState();
  }

  // 問題紀錄用的篩選摘要
  function summary() {
    const c = view.cat, f = Store.filter(c), habitat = Store.HABITAT.includes(c);
    const parts = [
      f.level === 'all' ? '不限等級' : f.level + ' 等以下',
      f.kind.length === 3 ? '全部收錄類型' : kindText(f),
      { all: '全部完成狀態', todo: '未完成', done: '已完成' }[f.status],
    ];
    if (view.query) parts.push('搜尋：' + view.query);
    if (habitat) {
      parts.push(
        (WEATHER.find(w => w[0] === f.weather) || [])[1] || f.weather,
        TIMES[Store.TIME_KEYS.indexOf(f.time)] || '全部時段',
        f.location === 'all' ? '所有地點' : locationLabel(c, f.location),
      );
      if (c === 'birds') parts.push(f.fiveStarOnly ? '五星條件' : '一般出沒條件');
    }
    if (c === 'plants') parts.push({ all: '花卉與作物', flower: '花卉', crop: '作物' }[f.plantType]);
    if (c === 'dishes') parts.push(f.profitStar + ' 星利潤');
    if (f.cookableOnly) parts.push('當前可獲取');
    else if (c === 'dishes' && f.craftableOnly) parts.push('當前可製作');
    if (f.eventFirst && hasCurrentEvent(c)) parts.push('當前活動優先');
    return '目前篩選：' + parts.join(' · ');
  }

  /* ---------- 活動頁 ---------- */

  const eventRows = name => Object.keys(CATS).flatMap(c => Store.rows(c).filter(row => row.item.eventName === name));

  let back = null;
  const eventCount = list => list.filter(Store.isDone).length + ' / ' + list.filter(row => !row.fixed).length;
  // 一個活動的限定項目，依分類列出（活動頁與即將到期頁共用）；todoOnly 只列還沒完成的
  function eventSections(name, todoOnly = false) {
    const all = eventRows(name);
    return Object.keys(CATS).map(c => {
      const own = all.filter(row => row.cat === c);
      const list = todoOnly ? own.filter(row => !row.fixed && !Store.isDone(row)) : own;
      if (!list.length) return '';
      return '<section class="evsec"><h3>' + ICON[c] + ' ' + CATS[c] + (own.some(row => !row.fixed) ? '<small>' + eventCount(own) + '</small>' : '') + '</h3>'
        + '<div class="nl-scroll">' + table(c, list) + '</div></section>';
    }).join('');
  }
  function renderEvent() {
    if (!eventName) return;
    $('#v-event').innerHTML = '' + (back === null ? '<button type="button" class="evback" data-go="home">← 回首頁</button>' : '<button type="button" class="evback" data-back>← 回圖鑑</button>') + '<div class="page-title"><div><h2><span class="hl">' + esc(eventName) + '</span></h2><p>限定項目五星 ' + eventCount(eventRows(eventName)) + '・點一列展開詳情</p></div></div>'
      + (eventSections(eventName) || '<div class="card stub">這個活動沒有可勾選的限定項目</div>');
  }

  // from：從圖鑑清單點過來時的捲動位置，返回時回到同一列
  function openEvent(name, from = null) {
    eventName = name;
    back = from;
    renderEvent();
    UI.go('event');
  }

  /* ---------- 對外操作 ---------- */

  function render() {
    renderPills();
    renderControls();
    renderTable();
    renderEvent();
    Expiring.render();
  }

  // 固定區＝分類＋時段天氣。先跟著頁面捲走，剩下的高度剛好等於精簡版時才固定並縮小，
  // 少掉的高度補在下方，所以內容不會跳動，也不會空出一塊。
  const fold = { key: '', full: 0, slim: 0 };
  const stuckTop = () => $('#pin').classList.contains('stuck');
  function pin() {
    const box = $('#pin');
    if (!box.offsetHeight) return;
    const key = view.cat + innerWidth;
    if (key !== fold.key) {
      box.style.marginBottom = '';
      box.classList.add('stuck');
      fold.slim = box.offsetHeight;
      box.classList.remove('stuck');
      fold.full = box.offsetHeight;
      fold.key = key;
      document.documentElement.style.setProperty('--pinh', fold.slim + 'px');
    }
    const on = scrollY > fold.full - fold.slim + 4;
    if (on === stuckTop()) return;
    box.style.marginBottom = '';
    const margin = parseFloat(getComputedStyle(box).marginBottom);
    box.classList.toggle('stuck', on);
    if (on) box.style.marginBottom = margin + fold.full - fold.slim + 'px';
  }
  const listTop = () => $('#listBox').getBoundingClientRect().top + scrollY - UI.topbarHeight() - fold.slim - 12;

  function clearSearch() {
    view.query = '';
    $('#q').value = '';
  }

  // 換分類：收錄類型、可獲取、完成狀態沿用；query 是新分類要帶入的搜尋字，沒給就清空
  function show(cat, query = '') {
    const from = view.cat;
    view.cat = cat;
    view.mat = 0;
    view.query = query;
    $('#q').value = query;
    Store.rememberView(cat);
    Store.switchCategory(from, cat);
  }

  // 啟動時回到上次的分類
  function start(cat) {
    view.cat = cat;
  }

  function reveal(row) {
    if (Store.reveal(row)) toast('已切換到「' + row.name + '」會出現的時段與天氣');
  }

  // 點分類：搜尋字一起帶過去；名稱符合的項目被篩選擋住時，放寬到看得見（完成狀態維持使用者選的）
  function switchTo(cat) {
    const word = view.query && view.query === jumped.name ? jumped.word || view.query : view.query;
    show(cat, word);
    if (!word) return;
    const named = Store.shown(cat).filter(row => row.name.includes(word));
    const shown = new Set(Store.visible(cat, word));
    if (named.every(row => shown.has(row))) return;
    const { status } = Store.filter(cat);
    Store.clearFilters(cat);
    if (status !== 'all') Store.setFilter(cat, { status });
    if (!Store.visible(cat, word).length) reveal(named[0]);
  }

  // 全圖鑑搜尋的結果：切到分類、展開該項目；word 是使用者輸入的字
  function jump(row, word = '') {
    jumped = { name: row.name, word };
    view.open.add(row.key);
    show(row.cat, row.name);
    UI.go('tracker');
    reveal(row);
    // 停在搜尋列，看得出目前是在搜尋結果裡
    const box = $('#q').closest('.filters');
    window.scrollTo({ top: Math.max(0, box.getBoundingClientRect().top + scrollY - UI.topbarHeight() - (pin(), fold.slim) - 12) });
  }

  const rowOf = el => {
    const key = el.closest('.nl-item').dataset.key;
    return Store.rows(key.slice(0, key.indexOf(':'))).find(row => row.key === key);
  };

  function popStar(key) {
    document.querySelectorAll('.nl-item').forEach(el => {
      if (el.dataset.key === key) el.querySelector('.star.on')?.classList.add('pop');
    });
  }

  function clearAll() {
    clearSearch();
    Store.clearFilters(view.cat);
  }

  // 列表上的勾選、展開、花色（圖鑑追蹤與活動頁共用）
  function onListClick(e) {
    if (e.target.closest('[data-back]')) {
      const top = back;
      UI.go('tracker');
      pin();
      window.scrollTo({ top });
      return;
    }
    const link = e.target.closest('[data-ev]');
    if (link) {
      openEvent(link.dataset.ev, scrollY);
      return;
    }
    if (e.target.closest('[data-clear]')) {
      clearAll();
      return;
    }
    if (!e.target.closest('.nl-item') || e.target.closest('summary, details')) return;
    const row = rowOf(e.target);
    if (e.target.closest('[data-go]')) {
      Calc.add(row.item.id);
      return;
    }
    let t;
    if (e.target.closest('[data-star]')) {
      Store.toggleRow(row);
      if (Store.isDone(row)) popStar(row.key);
    } else if ((t = e.target.closest('[data-color]'))) Store.toggleColor(row, +t.dataset.color);
    else if ((t = e.target.closest('[data-all]'))) Store.setRow(row, t.dataset.all === '1');
    else if (e.target.closest('.nl-row')) {
      view.open.has(row.key) ? view.open.delete(row.key) : view.open.add(row.key);
      UI.keepFocus(() => {
        renderTable();
        renderEvent();
        Expiring.render();
      });
    }
  }

  function init() {
    $('#listBox').addEventListener('click', onListClick);
    $('#v-event').addEventListener('click', onListClick);
    $('#v-expiring').addEventListener('click', onListClick);
    $('#sortBar').addEventListener('click', e => {
      const b = e.target.closest('[data-sort]');
      if (b) pickSort(b.dataset.sort);
    });
    $('#conds').addEventListener('click', e => {
      if (e.target.closest('[data-clear]')) {
        clearAll();
        return;
      }
      const b = e.target.closest('[data-cond]');
      if (b) Store.setFilter(view.cat, conditions(view.cat)[+b.dataset.cond][1]);
    });
    $('#catPills').addEventListener('click', e => {
      const b = e.target.closest('[data-c]');
      if (!b) return;
      const stuck = stuckTop();
      switchTo(b.dataset.c);
      pin();
      if (stuck) window.scrollTo({ top: Math.max(0, listTop()) });
    });
    $('#segTime').addEventListener('click', e => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      Store.setFilter('fish', { time: b.dataset.v });
    });
    $('#nowBtn').addEventListener('click', () => Daily.applyNow());
    const onSegment = (selector, apply) =>
      $(selector).addEventListener('click', e => {
        const b = e.target.closest('[data-v]');
        if (b) apply(b.dataset.v);
      });
    onSegment('#segWx', weather => Store.setFilter('fish', { weather }));
    onSegment('#segPlant', plantType => Store.setFilter('plants', { plantType }));
    onSegment('#segStar', star => Store.setFilter('dishes', { profitStar: star }));
    onSegment('#segDone', status => Store.setFilter(view.cat, { status }));
    $('#five').addEventListener('click', () => Store.setFilter('birds', { fiveStarOnly: !Store.filter('birds').fiveStarOnly }));
    $('#advBtn').addEventListener('click', () => $('#adv').classList.toggle('open'));
    $('#adv').addEventListener('click', e => {
      if (!e.target.closest('[data-adv-reset]')) return;
      clearSearch();
      view.mat = 0;
      Store.resetFilters(view.cat);
    });
    $('#adv').addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.kind) {
        Store.setFilter(view.cat, { kind: [...$('#adv').querySelectorAll('[data-kind]:checked')].map(x => x.dataset.kind).concat(Store.hasPast() ? [] : '過往活動') });
      } else if (t.dataset.adv) {
        const patch = { [t.dataset.adv]: t.type === 'checkbox' ? t.checked : t.value };
        // 料理勾「當前可獲取」時一定也要可製作（同原版）
        if (t.dataset.adv === 'cookableOnly' && t.checked && view.cat === 'dishes') patch.craftableOnly = true;
        Store.setFilter(view.cat, patch);
      }
    });
    $('#q').addEventListener('input', e => {
      view.query = e.target.value.trim();
      renderTable();
    });
    // 捲到一半換時段、天氣時，回到清單開頭看新的結果
    $('#live').addEventListener('click', e => {
      if (e.target.closest('button') && stuckTop()) window.scrollTo({ top: Math.max(0, listTop()) });
    });
    window.addEventListener('scroll', pin, { passive: true });
    // 切到別頁再回來不會有捲動事件，靠高度變化重新判斷要不要固定
    new ResizeObserver(pin).observe($('#pin'));
    window.addEventListener('resize', () => {
      fold.key = '';
      pin();
    });
  }

  return { CATS, ICON, init, render, show, start, jump, openEvent, eventRows, eventSections, summary, category: () => view.cat };
})();
