/* =====================================================================
 * classic.js ── 讓原版（classic.html＋js/app.js）使用共用的日報與兌換碼
 * daily.js、redeem.js 需要 UI／Store／List 三個物件；其他外觀各有完整的檔案，
 * 原版只在這裡接上用得到的部分，實際動作由 app.js 用 Classic.connect() 提供。
 * ===================================================================== */
const Classic = (() => {
  'use strict';
  let app = null;
  return { connect: api => (app = api), app: () => app };
})();

const UI = (() => {
  'use strict';
  const ENTITY = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ENTITY[c]);

  // 重畫會換掉按鈕本身，畫完把焦點放回同一個位置（同 js/ui/shell.js）
  function keepFocus(draw) {
    const path = [];
    let el = document.activeElement;
    for (; el && !el.id && el.parentElement; el = el.parentElement) path.unshift([...el.parentElement.children].indexOf(el));
    draw();
    if (!path.length || !el?.id) return;
    const target = path.reduce((node, i) => node?.children[i], document.getElementById(el.id));
    if (target && target !== document.activeElement) target.focus({ preventScroll: true });
  }

  /* 首頁日報：撕頁日曆。只排版，天氣與資源的計算在 daily.js（參數和手帳的 Journal.report 相同） */
  const TIMES = ['0–6', '6–12', '12–18', '18–24'];
  const SHORT = { 下雨: '雨', 下雪: '雪' };
  const short = label => esc(SHORT[label] || label);

  function report({ now, block, blocks, today: special, resource, week, next, weekday, slotText, relative, place, collapsed }) {
    const month = now.getMonth() + 1, day = now.getDate(), weekName = '週' + weekday(now), names = ['溜溜橡木', '無瑕螢石'];
    const wx = (kind, text) => '<span class="wx-' + kind + '">' + text + '</span>';
    const spots = '<div class="cal-spots">' + names.map((n, i) => '<div>' + n + '<u></u><b>' + place(resource[i]) + '</b></div>').join('') + '</div>';
    const slot = (i, text, cls = '') => '<button type="button" class="wx-' + blocks[i].kind + cls + '" data-block="' + i + '" aria-label="' + TIMES[i] + ' 時 ' + esc(blocks[i].label) + (i === block ? '（現在）' : '') + '，套用到圖鑑">' + text + '</button>';

    // 收合後：日期、現在的天氣、今天之後的特殊天氣、兩個資源位置，都是小字在上、內容在下
    const line = '<div class="cal-line"><div class="cal-when"><b>' + day + '</b><span>' + month + ' 月<br>' + weekName + '</span></div>'
      + '<div class="cal-sky">' + (blocks ? wx(blocks[block].kind, '<small>現在</small>' + short(blocks[block].label)) : '<span><small>現在</small>待更新</span>')
      + special.filter(x => x.start > block).map(x => wx(x.kind, '<small>' + slotText(x) + '</small>' + short(x.label))).join('') + '</div>'
      + '<div class="cal-spot">' + names.map((n, i) => '<span><small>' + n + '</small><b>' + place(resource[i]) + '</b></span>').join('') + '</div></div>';

    const today = !blocks ? '<p>今天的天氣日曆尚未更新（待更新）</p>'
      : blocks.every(b => b.label === blocks[0].label) ? '<div class="cal-slots one">' + slot(block, '<span>整天' + short(blocks[0].label) + '</span>') + '</div>'
        : '<div class="cal-slots">' + blocks.map((b, i) => slot(i, '<small>' + TIMES[i] + '</small><span>' + short(b.label) + '</span>', i === block ? ' cur' : '')).join('') + '</div>';
    const days = week.map((x, i) => '<button type="button" class="' + (x.slots.length ? 'has' : '') + '" data-day="' + i + '"><b>' + x.date.getDate() + '</b><small>' + (i ? '週' + weekday(x.date) : '明天') + '</small>'
      + (x.blocks ? x.slots.map(s => '<span class="wx-' + s.kind + '"><i>' + short(s.label) + '</i> ' + slotText(s) + '</span>').join('') : '<span>待更新</span>') + '</button>').join('');
    // 七天內沒有的特殊天氣，補上下一次
    const known = new Set(week.flatMap(x => x.slots.map(s => s.kind)));
    const later = next.filter(r => r && r.offset > 7 && !known.has(r.kind))
      .map(r => '<span>下次' + { rain: '下雨', snow: '下雪', rb: '彩虹' }[r.kind] + ' ' + (r.date.getMonth() + 1) + '/' + r.date.getDate() + ' ' + slotText(r) + '・' + relative(r.offset) + '</span>').join('');
    return '<div class="cal' + (collapsed ? ' cal-shut' : '') + '"><i class="cal-ring"></i><i class="cal-ring"></i><div class="cal-bar"></div><div class="cal-holes"></div>'
      + '<div class="cal-paper"><div class="cal-slip">' + line + '</div><div class="cal-full"><div class="cal-page"><div class="cal-month"><b>' + now.getFullYear() + ' 年 ' + month + ' 月</b><small>06:00 刷新</small></div>'
        + '<div class="cal-date"><b class="cal-day">' + day + '</b><em>' + weekName + '</em></div><div class="cal-today"><small>今天</small>' + today + '</div>' + spots + '</div>'
        + '<div class="cal-week">' + days + '</div>' + (later ? '<div class="cal-later">' + later + '</div>' : '') + '</div></div>'
      + '<button type="button" class="tcol" aria-expanded="' + !collapsed + '" aria-label="' + foldLabel(collapsed) + '" title="' + foldLabel(collapsed) + '"><i></i></button></div>';
  }
  const foldLabel = collapsed => (collapsed ? '展開日報' : '收合日報');

  /* 收合與展開只切換樣式，不重畫；日曆還沒畫出來時回傳 false。
   * 動作只有一個：紙張的高度。舊內容先淡掉、新內容再淡入，不會兩份同時在畫面上移動。 */
  function fold(collapsed) {
    const cal = document.querySelector('#dBody .cal');
    if (!cal) return false;
    const paper = cal.querySelector('.cal-paper'), button = cal.querySelector('.tcol');
    const from = paper.offsetHeight; // 連按時從目前的高度接著動
    paper.getAnimations({ subtree: true }).forEach(a => a.cancel());
    cal.classList.toggle('cal-shut', collapsed);
    button.setAttribute('aria-expanded', !collapsed);
    button.setAttribute('aria-label', foldLabel(collapsed));
    button.title = foldLabel(collapsed);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    const slip = cal.querySelector('.cal-slip'), full = cal.querySelector('.cal-full');
    const [enter, leave] = collapsed ? [slip, full] : [full, slip];
    paper.animate([{ height: from + 'px' }, { height: paper.offsetHeight + 'px' }], { duration: 240, easing: 'cubic-bezier(.3,0,.1,1)' });
    leave.animate([{ opacity: 1, visibility: 'visible' }, { opacity: 0, visibility: 'visible' }], { duration: 70 });
    enter.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, delay: 60, fill: 'backwards' });
    return true;
  }

  return {
    $: s => document.querySelector(s),
    // 原版的頂部不固定；手機版固定在上方的是「分類」選單
    topbarHeight: () => {
      const menu = document.querySelector('.sidebar');
      return menu.offsetWidth > innerWidth * 0.9 ? menu.offsetHeight : 0;
    },
    esc,
    keepFocus,
    report,
    fold,
    toast: message => Classic.app().toast(message),
    go: view => Classic.app().go(view),
    codeNote: (line, action) => Classic.app().codeNote(line, action),
  };
})();

const Store = {
  KEY: 'heartopia-five-star-atlas.v1',
  HABITAT: ['fish', 'bugs', 'birds'],
  TIME_KEYS: ['0-6時', '6-12時', '12-18時', '18-24時'],
  schedules: () => Classic.app().schedules(),
  skipEvents: () => Classic.app().skipEvents(),
  setSkipEvents: names => Classic.app().setSkipEvents(names),
  isDone: row => Classic.app().isDone(row),
  setFilter: (category, patch) => Classic.app().setFilter(category, patch),
};

const List = {
  eventRows: name => Classic.app().eventRows(name),
  eventSections: (name, todoOnly) => Classic.app().eventSections(name, todoOnly),
  category: () => Classic.app().category(),
  show: category => Classic.app().show(category),
  openEvent: name => Classic.app().openEvent(name),
};
