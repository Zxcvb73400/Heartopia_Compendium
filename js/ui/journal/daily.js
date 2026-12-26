/* =====================================================================
 * daily.js ── 日報（資源位置、今日天氣、未來七天）與進行中活動列
 * ===================================================================== */
const Daily = (() => {
  'use strict';

  const { $, esc, toast } = UI;
  const TIMES = ['0–6', '6–12', '12–18', '18–24'];
  // 資料裡的天氣名稱 → [類別, 顯示名稱]；圖示由 journal.js 依類別挑貼紙
  const WEATHER = {
    晴朗: ['sun', '晴'], 晴天: ['sun', '晴'], 雨天: ['rain', '下雨'], 下雪: ['snow', '下雪'],
    彩虹: ['rb', '彩虹'], 月虹: ['oth', '月虹'], 流星雨: ['oth', '流星雨'], 極光: ['aurora', '極光'],
    花瓣雨: ['petal', '花瓣雨'], 酷暑: ['heat', '酷暑'],
  };
  const SPECIAL = ['rain', 'snow', 'rb'];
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
      const [kind, label] = WEATHER[name] || ['oth', name];
      const night = kind === 'sun' && (i === 0 || i === 3);
      return { kind, label, night };
    });
  }

  function specialSlots(blocks) {
    const out = [];
    blocks.forEach((b, i) => {
      if (!SPECIAL.includes(b.kind)) return;
      const last = out[out.length - 1];
      if (last && last.kind === b.kind && last.end === i) last.end = i + 1;
      else out.push({ kind: b.kind, label: b.label, start: i, end: i + 1 });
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
    box.innerHTML = Journal.report({
      now, block, blocks, resource, week, weekday, slotText, relative, place,
      collapsed: $('#daily').classList.contains('collapsed'),
      today: blocks ? specialSlots(blocks) : [],
      next: [nextOf(now, ['rain', 'snow']), nextOf(now, ['rb'])],
    });
  }

  /* ---------- 進行中活動 ---------- */

  // 活動的「哪一天」以台灣時間 06:00 換日，各地玩家看到的剩餘天數相同；回傳第幾天
  const gameDay = d => Math.floor((d.getTime() + 2 * 36e5) / 864e5);
  const fullDate = day => {
    const d = new Date(day * 864e5);
    return d.getUTCFullYear() + ' 年 ' + (d.getUTCMonth() + 1) + ' 月 ' + d.getUTCDate() + ' 日';
  };

  // 活動紙條的樣式：第一次出現時隨機決定並記住，之後不變；同時出現的紙色、膠帶都不重複
  const LOOK_KEY = Store.KEY + '.notes', LOOKS = { paper: 6, tape: 6, cut: 3, pose: 4 };
  // 每種紙色可以配的膠帶；同色系或看起來不搭的不列（號碼對應 journal.css 的 p、t）
  const MATCH = [[1, 2, 3, 4], [0, 3, 4, 5], [0, 1, 3, 4], [0, 1, 2, 5], [0, 1, 2, 5], [1, 3, 4]];
  let looks = {};
  try {
    looks = JSON.parse(localStorage.getItem(LOOK_KEY)) || {};
  } catch { /* 讀不到就重新決定 */ }
  const validLook = l => l && Object.keys(LOOKS).every(k => Number.isInteger(l[k]) && l[k] >= 0 && l[k] < LOOKS[k]) && MATCH[l.paper].includes(l.tape);
  function assignLooks(names) {
    const kept = {};
    for (const n of names) if (validLook(looks[n])) kept[n] = looks[n];
    const any = list => list[Math.floor(Math.random() * list.length)];
    // 撕邊和貼法：從目前用得最少的裡面隨機挑
    const pick = k => {
      const all = Array.from({ length: LOOKS[k] }, (_, i) => i), used = i => Object.values(kept).filter(l => l[k] === i).length;
      const least = Math.min(...all.map(used));
      return any(all.filter(i => used(i) === least));
    };
    // 剩下的紙色都還配得到沒用過的膠帶，才不會排到最後只剩不搭的
    const solvable = (papers, tapes) => !papers.length || MATCH[papers[0]].some(t => tapes.includes(t) && solvable(papers.slice(1), tapes.filter(x => x !== t)));
    const pair = () => {
      const free = k => Array.from({ length: LOOKS[k] }, (_, i) => i).filter(i => !Object.values(kept).some(l => l[k] === i));
      const papers = free('paper'), tapes = free('tape');
      const all = papers.flatMap(p => MATCH[p].filter(t => tapes.includes(t)).map(t => [p, t]));
      const good = all.filter(([p, t]) => solvable(papers.filter(x => x !== p), tapes.filter(x => x !== t)));
      return any(good.length ? good : all.length ? all : MATCH.flatMap((list, p) => list.map(t => [p, t])));
    };
    for (const n of names) {
      if (kept[n]) continue;
      const [paper, tape] = pair();
      kept[n] = { paper, tape, cut: pick('cut'), pose: pick('pose') };
    }
    if (JSON.stringify(kept) === JSON.stringify(looks)) return;
    looks = kept;
    try {
      localStorage.setItem(LOOK_KEY, JSON.stringify(looks));
    } catch { /* 不能存檔時，這次開啟期間仍維持同樣的樣式 */ }
  }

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
    assignLooks(list.map(e => e.name));
    const items = list.map(e => {
      const day = gameDay(coming ? e.start : e.end);
      const left = day - today;
      const rows = List.eventRows(e.name).filter(row => !row.fixed), todo = rows.filter(row => !Store.isDone(row)).length;
      const note = !rows.length ? '查看 →' : todo ? '限定 ' + todo + ' 項未完成 →' : '限定已完成 ✓';
      const when = coming ? left + ' 天後開始' : left <= 0 ? '今天結束' : '剩 ' + left + ' 天';
      const look = looks[e.name], urgent = !coming && left <= 5;
      return Journal.note('data-look="p' + look.paper + ' t' + look.tape + ' c' + look.cut + ' s' + look.pose + '" data-ev="' + esc(e.name) + '" title="' + esc(e.type) + '・' + (coming ? '活動 ' + fullDate(day) + ' 開始' : '活動至 ' + fullDate(day)) + '"',
        (coming ? '即將開始' : '進行中') + '・' + (urgent ? '<strong>' + when + '</strong>' : when), esc(e.name), note);
    }).join('');
    $('#actBar').innerHTML = items;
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
    $('#live').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // 收合或展開時只有日報的下緣在動：高度滑過去，內容同時淡入
  function slide(from) {
    const day = $('.day'), to = day.offsetHeight;
    if (from === to || !day.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const clipPath = 'inset(-24px -24px 0 -24px)'; // 上方留給膠帶
    day.animate([{ height: from + 'px', clipPath }, { height: to + 'px', clipPath }], { duration: 260, easing: 'cubic-bezier(.3,.7,.3,1)' });
    [...day.children].slice(1).forEach(x => x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' }));
  }

  function init() {
    try {
      $('#daily').classList.toggle('collapsed', localStorage.getItem(Store.KEY + '.daily') === '1');
    } catch (err) {
      // 讀不到就維持展開
    }
    $('#dBody').addEventListener('click', e => {
      if (e.target.closest('.b-h')) { // 日期那一整條都能按
        const from = $('.day').offsetHeight, collapsed = $('#daily').classList.toggle('collapsed');
        try {
          localStorage.setItem(Store.KEY + '.daily', collapsed ? '1' : '');
        } catch (err) {
          // 記不住也能照常收合
        }
        UI.keepFocus(renderReport);
        slide(from);
        return;
      }
      const t = e.target.closest('[data-block]');
      if (t) applyBlock(+t.dataset.block);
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
