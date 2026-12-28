/* =====================================================================
 * journal.js ── 手帳：首頁收集紀錄、日報時間軸、便利貼
 * 只負責排版；進度、天氣、活動的計算都在 shell.js、daily.js。
 * ===================================================================== */
const Journal = (() => {
  'use strict';

  const { esc } = UI;
  // 重畫過的貼紙：改圖時把號碼加一，使用者才不會看到快取的舊圖
  const REV = { 'wx-aurora': 5, 'st-plants': 2 };
  const img = (name, cls = '', alt = '') => '<img class="' + cls + '" src="img/' + name + '.svg' + (REV[name] ? '?v=' + REV[name] : '') + '" alt="' + alt + '">';
  // 進度 → 星星表情：微笑、貓嘴、吐舌眨眼、閃亮大眼、瞇眼笑
  const FACE = [1, 5, 3, 2, 4];
  const star = percent => 'st-star' + FACE[Math.min(4, Math.floor(percent / 20))];
  const NAME = { snow: '下雪', rain: '下雨', rb: '彩虹' };
  const WEATHER = { sun: 'wx-sun', rain: 'wx-rain', snow: 'wx-snow', rb: 'wx-rb', petal: 'wx-petal', heat: 'wx-heat', aurora: 'wx-aurora' };
  const weatherSticker = b => (b.night ? 'wx-moon' : WEATHER[b.kind] || (b.label === '月虹' ? 'wx-mb' : b.label === '流星雨' ? 'wx-meteor' : ''));
  // 沒有貼紙的新天氣用問號，避免看成晴朗的夜晚
  const weatherImg = (b, cls = '') => (weatherSticker(b) ? img(weatherSticker(b), cls) : '<span class="' + cls + ' wxq" aria-hidden="true">❔</span>');
  // 晴、雨、雪、彩虹看圖就懂；其他天氣在圖下面寫名稱
  const rare = b => !b.night && !['sun', 'rain', 'snow', 'rb'].includes(b.kind);
  const tone = b => 'w-' + (b.night ? 'moon' : b.kind);

  /* ---------- 五星收集紀錄 ---------- */

  function dots(percent) {
    return Array.from({ length: 10 }, (_, i) => {
      const rest = percent - i * 10;
      return '<i' + (rest >= 10 ? ' class="f"' : rest >= 5 ? ' class="h"' : '') + '></i>';
    }).join('');
  }

  // list：[{ key, name, done, total }]
  function record(list, done, total) {
    const percent = total ? (done / total) * 100 : 0;
    return '<div class="rh"><div><h1><span class="hl">五星收集紀錄</span></h1><p><b>' + done + '</b> / ' + total + ' 項達成，<button type="button" class="past-btn" data-past></button></p></div>'
      + '<div class="sum">' + img(star(percent)) + '<span><b>' + Number(percent.toFixed(1)) + '</b><i>%</i></span></div></div>'
      + '<div class="row6">' + list.map(c => {
        const p = c.total ? (c.done / c.total) * 100 : 0;
        return '<button type="button" class="s6 c-' + c.key + '" data-cat="' + c.key + '">' + img('st-' + c.key, 'pic')
          + '<span class="lab">' + c.name + '</span><span class="dots" aria-hidden="true">' + dots(p) + '</span><span class="cnt"><b>' + c.done + '</b> / ' + c.total + '</span>' + '<span class="cnt">' + Math.round(p) + '%' + '</span>' + '</button>';
      }).join('') + '</div>';
  }

  /* ---------- 日報 ---------- */

  const slotTag = (s, slotText) => '<span class="w w-' + s.kind + '" title="' + esc(s.label || '') + '">' + img(WEATHER[s.kind], '', esc(s.label || NAME[s.kind])) + slotText(s) + '</span>';

  function rainbowNote(slots, block) {
    const rb = slots.filter(s => s.kind === 'rb');
    const now = rb.find(s => s.start <= block && block < s.end);
    if (now) return '<span class="rbn">彩虹出現中・到 ' + now.end * 6 + ' 時</span>';
    const next = rb.find(s => s.start > block);
    return next ? '<span class="rbn">今天有彩虹・' + next.start * 6 + ' 時開始</span>' : '';
  }

  function report({ now, block, blocks, today, resource, week, next, weekday, slotText, relative, place, collapsed }) {
    const active = blocks && blocks[block].kind === 'rb';
    const head = '<div class="b-h"><h2><span class="hl"><i>' + (now.getMonth() + 1) + '</i> 月 <i>' + now.getDate() + '</i> 日・星期' + weekday(now) + '</span></h2>'
      + (blocks ? rainbowNote(collapsed ? today.filter(s => s.start <= block) : today, block) : '') + '<small>06:00 刷新</small>'
      + '<button type="button" class="d-tog" data-daily aria-expanded="' + !collapsed + '" aria-label="' + (collapsed ? '展開日報' : '收合日報') + '">' + (collapsed ? '▾' : '▴') + '</button></div>';
    const line = blocks
      ? '<div class="line">' + blocks.map((b, i) =>
        '<button type="button" class="leg ' + tone(b) + '" data-block="' + i + '" title="' + i * 6 + '–' + (i + 1) * 6 + ' 時 ' + esc(b.label) + '，點一下套用到圖鑑" aria-label="' + i * 6 + '–' + (i + 1) * 6 + ' 時 ' + esc(b.label) + (i === block ? '（現在）' : '') + '，套用到圖鑑">' + weatherImg(b, 'wxs') + (rare(b) ? '<span class="wn">' + esc(b.label) + '</span>' : '')
        + '<em>' + i * 6 + ' 時</em>' + (i === 3 ? '<em class="end">24 時</em>' : '') + (i === block ? '<span class="tag">現在</span>' : '') + '</button>').join('') + '</div>'
      : '<p class="tcalm">今天的天氣日曆尚未更新（待更新），資源位置不受影響。</p>';
    const spot = (cls, sticker, label, value) => '<div class="' + cls + '">' + img(sticker) + '<span><small>' + label + '</small><b>' + place(value) + '</b></span></div>';
    const plates = '<div class="pl">' + spot('oak', 'st-oak', '溜溜橡木', resource[0]) + spot('flu', 'st-fluorite', '無瑕螢石', resource[1]);
    const card = body => '<section class="paper tape day' + (active ? ' glow' : '') + '" aria-label="日報">' + head + body + '</section>';
    // 收合：只留日期、兩個資源位置、當前天氣，和今天接下來的雨、雪、彩虹
    if (collapsed) {
      const sky = (b, when) => '<div class="cur">' + (b ? weatherImg(b) : '') + '<span><small>' + when + '</small><b>' + (b ? esc(b.label) : '待更新') + '</b></span></div>';
      return card(plates + sky(blocks && blocks[block], '當前天氣') + today.filter(s => s.start > block).map(s => sky(s, slotText(s))).join('') + '</div>');
    }
    const date = d => d.getMonth() + 1 + '/' + d.getDate() + '（' + weekday(d) + '）';
    const special = week.filter(x => x.slots.length);
    const known = new Set(special.flatMap(x => x.slots.map(s => s.kind)));
    const rows = special.map(x => '<div><span>' + date(x.date) + '</span>' + x.slots.map(s => slotTag(s, slotText)).join('') + '</div>').join('');
    // 七天內沒有的特殊天氣，補上下一次
    const later = next.filter(r => r && !known.has(r.kind) && r.offset > 7)
      .map(r => '<div class="far"><span>' + date(r.date) + '</span>' + slotTag(r, slotText) + '<small>' + relative(r.offset) + '</small></div>').join('');
    const waiting = week.every(x => !x.blocks);
    const coming = '<div class="nx"><p>接下來七天的特殊天氣</p>'
      + (waiting ? '<p class="tcalm">天氣日曆尚未更新（待更新）。</p>' : '<div class="nxl' + (special.length > 3 ? ' two' : '') + '">' + (rows || '<p class="tcalm">這七天都沒有。</p>') + later + '</div>') + '</div>';
    return card(line + '<div class="b-ft">' + plates + '</div>' + coming + '</div>');
  }

  /* ---------- 便利貼 ---------- */

  const note = (attrs, top, title, bottom) =>
    '<button type="button" class="note" ' + attrs + '><small>' + top + '</small><b>' + title + '</b><em>' + bottom + '</em></button>';

  // 沒有滿版的底，捲動後上緣才淡出
  const stuck = () => document.documentElement.toggleAttribute('data-stuck', scrollY > 4);
  addEventListener('scroll', stuck, { passive: true });
  stuck();

  return { img, record, report, note };
})();
