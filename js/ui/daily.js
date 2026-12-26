/* =====================================================================
 * daily.js ── 日報（資源位置、今日天氣、未來七天）與進行中活動列
 * 圓框與原版共用；手帳的在 js/ui/journal/daily.js。
 * 原版只用這裡的計算，日報的長相由 UI.report（js/ui/classic.js）決定。
 * ===================================================================== */
const Daily = (() => {
  'use strict';

  const { $, esc, toast } = UI;
  const TIMES = ['0–6', '6–12', '12–18', '18–24'];
  const svg = body => '<svg class="wxi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
  const METEOR = svg('<path d="M8.5 9.6l1.8 3.7 4 .6-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4-2.9-2.8 4-.6z" fill="currentColor" stroke-width="1.4"/><path d="M13.5 10.5L21 3"/><path d="M10.5 7L14 3.5" opacity=".6"/><path d="M17 13.5l3.5-3.5" opacity=".6"/>');
  const MOONBOW = svg('<path d="M3 20a9 9 0 0 1 18 0"/><path d="M6.5 20a5.5 5.5 0 0 1 11 0" opacity=".6"/><path d="M17 3.2a4 4 0 1 0 3.8 5.3A5 5 0 0 1 17 3.2z" fill="currentColor" stroke="none"/>');
  const AURORA = svg('<path d="M3 15c2.5-6 5 3 8-2s4.500-6 10-4"/><path d="M3 20c2.500-6 5 3 8-2s4.500-6 10-4" opacity=".6"/><path d="M6 3v3M4.500 4.500h3M15 3.500v2M14 4.500h2" stroke-width="1.6"/>');
  // 資料裡的天氣名稱 → [類別, 圖示, 顯示名稱]
  const WEATHER = {
    晴朗: ['sun', '☀️', '晴'], 晴天: ['sun', '☀️', '晴'], 雨天: ['rain', '🌧', '下雨'], 下雪: ['snow', '❄️', '下雪'],
    彩虹: ['rb', '🌈', '彩虹'], 月虹: ['oth', MOONBOW, '月虹'], 流星雨: ['oth', METEOR, '流星雨'], 極光: ['aurora', AURORA, '極光'],
    花瓣雨: ['petal', '🌸', '花瓣雨'], 酷暑: ['heat', '🔥', '酷暑'],
  };
  const SPECIAL = ['rain', 'snow', 'rb'];
  const NAME = { snow: '下雪', rain: '下雨', rb: '彩虹' };
  const ICON = { snow: '❄️', rain: '🌧', rb: '🌈' };
  const FILTER_WEATHER = { sun: '晴', rain: '雨', snow: '雨', rb: '彩虹', aurora: '晴' };

  let daily = null;
  let failed = false;
  let week = [];
  let drawn = ''; // 畫面是哪一天、哪個時段的
  const stampOf = d => dateKey(d) + '/' + blockOf(d);

  const pad = n => String(n).padStart(2, '0');
  const dateKey = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const weekday = d => '日一二三四五六'[d.getDay()];
  const blockOf = d => Math.floor(d.getHours() / 6);
  const slotText = s => s.start * 6 + '–' + s.end * 6;
  const relative = offset => (offset === 0 ? '今天' : offset === 1 ? '明天' : offset + ' 天後');

  // 某一天四個時段的天氣；沒有資料回傳 null
  function weatherOf(date) {
    if (!daily) return null;
    const key = dateKey(date);
    const value = daily.weather[key] ?? daily.weatherByDay?.[key.slice(5)];
    if (!value) return null;
    return (Array.isArray(value) ? value : [value, value, value, value]).map((name, i) => {
      const [kind, icon, label] = WEATHER[name] || ['oth', '❔', name];
      const night = kind === 'sun' && (i === 0 || i === 3);
      return { kind, icon: night ? '🌙' : icon, label, night };
    });
  }

  // 特殊天氣時段：只有雨、雪、彩虹（使用者指定），今天與未來七天相同
  function specialSlots(blocks) {
    const out = [];
    blocks.forEach((b, i) => {
      if (!SPECIAL.includes(b.kind)) return;
      const last = out[out.length - 1];
      if (last && last.label === b.label && last.end === i) last.end = i + 1;
      else out.push({ kind: b.kind, icon: b.icon, label: b.label, start: i, end: i + 1 });
    });
    return out;
  }

  // 資源位置：每日 06:00 換日
  function resourceOf(now) {
    const day = addDays(now, now.getHours() < 6 ? -1 : 0);
    const length = daily.cycle.length;
    const index = Math.round((day - new Date(daily.cycleStart + 'T00:00:00')) / 864e5);
    return daily.cycle[((index % length) + length) % length];
  }
  const place = v =>
    /^\d+$/.test(v) ? esc(v) + '<i>號房</i>' : v === '森林' ? '靈橡松林' : v === '遺跡' ? '溫泉山遺跡' : esc(v);

  // 目前這一段之後，下一次開始的指定天氣
  function nextOf(now, kinds) {
    const block = blockOf(now);
    const today = weatherOf(now);
    let skip = today && kinds.includes(today[block].kind) ? today[block].kind : null;
    for (let step = 1; step <= 366 * 4; step++) {
      const index = block + step, offset = Math.floor(index / 4), i = index % 4;
      const date = addDays(now, offset);
      const blocks = weatherOf(date);
      if (!blocks) continue;
      const kind = blocks[i].kind;
      if (skip) {
        if (kind === skip) continue;
        skip = null;
      }
      if (kinds.includes(kind)) {
        let j = i;
        while (j + 1 < 4 && blocks[j + 1].kind === kind) j++;
        return { offset, date, start: i, end: j + 1, kind };
      }
    }
    return null;
  }

  const specialText = list => list.map(s => '<span class="nb">' + slotText(s) + ' ' + (s.kind === 'rb' ? '有彩虹' : s.label) + '</span>').join('、');

  // 晴、雨、雪、彩虹看圖就懂；其他天氣在時段上寫名稱
  const rare = b => !['sun', 'rain', 'snow', 'rb'].includes(b.kind);

  function timeline(blocks, block, today) {
    if (!blocks) return '<p class="tcalm">今天的天氣日曆尚未更新（待更新），資源位置不受影響。</p>';
    const now = '<u class="nowtag">現在</u>';
    const cls = b => 'k-' + b.kind + (b.night ? ' night' : '');
    const segments = blocks.every(b => b.label === blocks[0].label)
      ? '<button type="button" class="wide cur ' + cls(blocks[block]) + '" data-block="' + block + '">' + now + '<span>' + blocks[block].icon + '</span><span>' + esc(blocks[0].label) + '</span><em>全天</em></button>'
      : blocks.map((b, i) => '<button type="button" class="' + cls(b) + (i === block ? ' cur' : '') + '" data-block="' + i + '" title="' + TIMES[i] + ' ' + esc(b.label) + '">' + (i === block ? now : '') + '<span>' + b.icon + '</span>' + (rare(b) ? '<span class="sn"><b>' + esc(b.label) + '</b><em>' + TIMES[i] + '</em></span>' : '<em>' + TIMES[i] + '</em>') + '</button>').join('');
    const line = '<p class="ttoday' + (today.length ? ' has' : '') + '">' + (today.length ? '✨ 今日 ' + specialText(today) : '☀️ 今日沒有特殊天氣時段') + '</p>';
    return '<div class="tbar"><div class="tsegs">' + segments + '</div>' + line + '</div>';
  }

  function weekSection(now) {
    const pending = week.filter(x => !x.blocks).length;
    if (pending === week.length)
      return '<div class="tfch"><b>未來七天</b><span>7 天待更新</span></div><p class="tcalm">未來七天的天氣日曆尚未更新（待更新）。</p>';
    const kinds = [...new Set(week.flatMap(x => x.slots.map(s => s.kind)))];
    const legend = '<div class="tlegend">' + kinds.map(k => '<span class="k-' + k + '">' + ICON[k] + ' ' + NAME[k] + '</span>').join('') + '</div>';
    const days = week.map((x, i) => {
      const own = [...new Set(x.slots.map(s => s.kind))];
      const mix = own.length > 1;
      const cls = !own.length ? '' : mix ? ' rb mix-' + (own.find(k => k !== 'rb') || 'snow') : ' ' + own[0];
      return '<button type="button" class="c2d' + cls + '" data-day="' + i + '"><span>' + (i === 0 ? '明' : weekday(x.date)) + '</span><u>' + x.date.getDate() + '</u>'
        + x.slots.map(s => '<i class="k-' + s.kind + '"><s>' + s.icon + '</s>' + slotText(s) + '</i>').join('') + (x.blocks ? '' : '<em>待更新</em>') + '</button>';
    }).join('');
    const card = (cls, label, r) => '<div class="c2c ' + cls + '">' + (r
      ? '<div class="bd"><small>' + (r.date.getMonth() + 1) + '月</small>' + r.date.getDate() + '</div><div class="tx"><b>' + label + '</b>' + weekday(r.date) + ' · ' + slotText(r) + ' 點</div><div class="wn">' + relative(r.offset) + '</div>'
      : '<div class="tx"><b>' + label + '</b>一年內沒有</div>') + '</div>';
    const wet = nextOf(now, ['rain', 'snow']), rainbow = nextOf(now, ['rb']), rain = wet?.kind === 'rain';
    return '<div class="c2wrap"><div><div class="tfch"><b>未來七天</b>' + legend + '</div><div class="c2days">' + days + '</div></div>'
      + '<div class="c2stack">' + card(rain ? 'rain' : 'snow', rain ? '下次下雨' : '下次下雪', wet) + card('rb', '下次彩虹', rainbow) + '</div></div>';
  }

  function renderReport() {
    const box = $('#dBody');
    if (!daily) {
      box.innerHTML = '<p class="tcalm">' + (failed ? '日報資料讀取失敗，請重新整理。' : '日報資料載入中…') + '</p>';
      return;
    }
    const now = new Date(), block = blockOf(now), blocks = weatherOf(now), resource = resourceOf(now);
    drawn = stampOf(now);
    week = Array.from({ length: 7 }, (_, i) => {
      const date = addDays(now, i + 1), b = weatherOf(date);
      return { date, blocks: b, slots: b ? specialSlots(b) : [] };
    });
    const today = blocks ? specialSlots(blocks) : [];
    if (UI.report) {
      box.innerHTML = UI.report({
        now, block, blocks, today, resource, week, weekday, slotText, relative, place,
        collapsed: $('#daily').classList.contains('collapsed'),
        next: [nextOf(now, ['rain', 'snow']), nextOf(now, ['rb'])],
      });
      return;
    }
    const first = week.findIndex(x => x.slots.length);
    // 收合：每一格都是小字在上、內容在下
    const cell = (cls, label, value) => '<span class="' + cls + '"><small>' + label + '</small><b>' + value + '</b></span>';
    const coming = first < 0 ? '' : cell('go', first === 0 ? '明天' : first + 1 + ' 天後', [...new Set(week[first].slots.map(s => s.kind))].map(k => NAME[k]).join('、'));
    const current = blocks ? blocks[block].icon + ' ' + esc(blocks[block].label) : '待更新';
    const collapsed = $('#daily').classList.contains('collapsed');
    const toggle = '<button type="button" class="tcol" aria-label="' + (collapsed ? '展開日報' : '收合日報') + '">' + (collapsed ? '▾' : '▴') + '</button>';
    const summary = '<button type="button" class="tsum" aria-label="展開日報"><span class="dt">' + now.getDate() + ' 日 週' + weekday(now) + '</span>'
      + cell('it oak', '溜溜橡木', place(resource[0])) + cell('it flu', '無瑕螢石', place(resource[1])) + cell('wxs', '當前天氣', current)
      + (blocks ? cell('sp' + (today.length ? ' has' : ''), '今日', today.length ? specialText(today) : '沒有特殊天氣') : '') + coming + '</button>';
    const plate = (cls, label, value) => '<div class="tplate ' + cls + '"><div><small>' + label + '</small><b>' + place(value) + '</b></div></div>';

    box.innerHTML = toggle + '<div class="tkt">' + summary
      + '<div class="tstub"><small>' + (now.getMonth() + 1) + ' 月 · 日報</small><b>' + now.getDate() + '</b><em>週' + weekday(now) + '</em><p>06:00 刷新</p></div>'
      + '<div class="tmain"><div class="tres">' + plate('oak', '溜溜橡木', resource[0]) + plate('flu', '無瑕螢石', resource[1]) + '</div>'
      + timeline(blocks, block, today) + weekSection(now) + '</div></div>';
  }

  /* ---------- 進行中活動 ---------- */

  // 活動的「哪一天」以台灣時間 06:00 換日，各地玩家看到的剩餘天數相同；回傳第幾天
  const gameDay = d => Math.floor((d.getTime() + 2 * 36e5) / 864e5);
  const fullDate = day => {
    const d = new Date(day * 864e5);
    return d.getUTCFullYear() + ' 年 ' + (d.getUTCMonth() + 1) + ' 月 ' + d.getUTCDate() + ' 日';
  };

  function renderActivities() {
    const now = new Date(), today = gameDay(now);
    const all = Object.entries(Store.schedules())
      .map(([name, a]) => ({ name, type: a.activityType, start: new Date(a.startsAt), end: new Date(a.endsAt) }))
      .filter(e => !isNaN(e.start) && !isNaN(e.end));
    let list = all.filter(e => e.start <= now && now < e.end).sort((a, b) => a.end - b.end);
    let coming = false;
    if (!list.length) {
      // 沒有進行中活動時，60 天內即將開始的潮流季或慶典
      const soon = all.filter(e => ['潮流季', '慶典'].includes(e.type) && e.start > now && e.start - now <= 60 * 864e5).sort((a, b) => a.start - b.start)[0];
      if (soon) {
        list = [soon];
        coming = true;
      }
    }
    const items = list.map(e => {
      const day = gameDay(coming ? e.start : e.end);
      const left = day - today;
      const rows = List.eventRows(e.name).filter(row => !row.fixed), todo = rows.filter(row => !Store.isDone(row)).length;
      const note = !rows.length ? '' : todo ? '<small class="todo">限定 ' + todo + ' 項未完成</small>' : '<small class="todo ok">限定已完成 ✓</small>';
      const when = coming ? left + ' 天後開始' : left <= 0 ? '今天結束' : '剩 ' + left + ' 天';
      return '<button type="button" class="it" data-ev="' + esc(e.name) + '" title="' + esc(e.type) + '・' + (coming ? '活動 ' + fullDate(day) + ' 開始' : '活動至 ' + fullDate(day)) + '"><b>' + esc(e.name) + '</b><em>' + when + '</em>' + note + '<i class="evgo">查看 →</i></button>';
    }).join('');
    $('#actBar').innerHTML = items;
    $('#actBar').hidden = !items;
    $('#actBar').insertAdjacentHTML('afterbegin', items ? '<span class="lh">' + (coming ? '即將開始' : '進行中') + '</span>' : '');
  }

  function render() {
    renderReport();
    renderActivities();
  }

  const applied = (i, b) => '已套用 ' + TIMES[i] + ' 時 · ' + ({ 下雪: '下雪（雨天）', 極光: '極光（晴天）' }[b.label] || b.label) + ' 到圖鑑篩選';

  // 圖鑑的「現在」按鈕：帶入現在的時段與天氣；沒有天氣資料、或天氣不影響篩選時只帶時段
  function applyNow() {
    const i = blockOf(new Date()), b = weatherOf(new Date())?.[i], weather = b && FILTER_WEATHER[b.kind];
    Store.setFilter('fish', weather ? { time: Store.TIME_KEYS[i], weather } : { time: Store.TIME_KEYS[i] });
    toast(weather ? applied(i, b) : '已更新為現在時段 ' + TIMES[i]);
  }

  // 點時段：套用到圖鑑的時段與天氣
  function applyBlock(i) {
    const blocks = weatherOf(new Date());
    if (!blocks) return;
    const b = blocks[i], weather = FILTER_WEATHER[b.kind];
    if (!weather) {
      toast(b.label + '不影響圖鑑篩選，維持目前條件');
      return;
    }
    // 園藝、烹飪沒有時段與天氣，切到釣魚才看得到套用結果
    if (!Store.HABITAT.includes(List.category())) List.show('fish');
    Store.setFilter('fish', { time: Store.TIME_KEYS[i], weather });
    UI.go('tracker');
    toast(applied(i, b));
    ($('#live') || $('#filter-panel')).scrollIntoView({ behavior: 'smooth', block: 'center' }); // 後者是原版的篩選區
  }

  function init() {
    try {
      $('#daily').classList.toggle('collapsed', localStorage.getItem(Store.KEY + '.daily') === '1');
    } catch (err) {
      // 讀不到就維持展開
    }
    $('#dBody').addEventListener('click', e => {
      if (e.target.closest('.tcol') || e.target.closest('.tsum')) {
        const collapsed = $('#daily').classList.toggle('collapsed');
        try {
          localStorage.setItem(Store.KEY + '.daily', collapsed ? '1' : '');
        } catch (err) {
          // 記不住也能照常收合
        }
        if (!UI.fold?.(collapsed)) UI.keepFocus(renderReport); // 原版只切換樣式
        return;
      }
      let t;
      if ((t = e.target.closest('[data-block]'))) applyBlock(+t.dataset.block);
      else if ((t = e.target.closest('[data-day]'))) {
        const x = week[+t.dataset.day], label = x.date.getMonth() + 1 + '/' + x.date.getDate();
        toast(!x.blocks ? label + ' 天氣日曆待更新' : label + '　' + (x.slots.length ? x.slots.map(s => s.label + ' ' + slotText(s)).join('、') : '全天無特殊天氣'));
      }
    });
    $('#actBar').addEventListener('click', e => {
      const t = e.target.closest('[data-ev]');
      if (t) Expiring.open(t.dataset.ev);
    });
    // 分頁放著跨過時段或換日時重畫
    const refresh = () => {
      if (drawn && drawn !== stampOf(new Date())) render();
    };
    setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', () => document.hidden || refresh());
    fetch('data/daily.json', { cache: 'no-cache' })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then(json => { daily = json; renderReport(); })
      .catch(error => { console.warn('日報資料讀取失敗', error); failed = true; renderReport(); });
  }

  return { init, render, applyNow };
})();
