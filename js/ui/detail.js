/* =====================================================================
 * detail.js ── 列表的地點文字與展開區補充資料（規則與文字同原版 app.js）
 * ===================================================================== */
const Detail = (() => {
  'use strict';

  const { esc } = UI;
  const STARS = [1, 2, 3, 4, 5];
  const WHISTLE = /\d{1,2}(?:[:：]\d{2})?\s*(?:點|時)?\s*(?:～|~|－|-|–|—|至|到)\s*\d{1,2}(?:[:：]\d{2})?\s*(?:點|時)?/;

  const money = v => (Number.isFinite(v) ? v.toLocaleString('zh-TW', { maximumFractionDigits: 2 }) : '待確認');
  const line = parts => '<div class="nl-line">' + parts.join('') + '</div>';
  const pair = (label, value) => '<span><small>' + label + '</small>' + value + '</span>';
  const title = text => '<span><small>' + text + '</small></span>';
  const starMark = n => '<i class="st">★</i>' + n;
  const muted = text => '<span class="nl-s">' + text + '</span>';

  /* ---------- 地點 ---------- */

  // 「X事件（事件）」顯示時只寫「X事件」；資料與篩選仍用原本的名稱
  const placeLabel = text => String(text).replace(/事件（事件）/g, '事件');
  const withNote = (item, value) => (item.locationNotes?.[value] ? value + '（' + item.locationNotes[value] + '）' : value);
  const eventStage = item =>
    item.eventStage || String(item.importNote || item.raw?.['特殊事件'] || '').match(/(第一|第二|第三|額外)階段/)?.[0] || '';

  // 鳥類：一般地點再併入五星拍攝的事件地點
  function birdPlaces(item) {
    const locations = [...(item.locations || [])];
    for (const raw of item.fiveStar?.locations || []) {
      for (let place of String(raw).split(/[／/]/).map(v => v.trim()).filter(Boolean)) {
        if (!place.includes('事件')) continue;
        const phase = place.match(/[－-](第一|第二|第三|額外)階段$/)?.[1];
        place = place.replace(/[－-](?:第一|第二|第三|額外)階段$/, '');
        const stage = phase ? phase + '階段' : item.fiveStar?.eventStage || '';
        const roots = new Set(JournalCore.locationRegions(place, 'birds'));
        const existing = locations.findIndex(
          v => v.includes('事件') && JournalCore.locationRegions(v, 'birds').some(root => roots.has(root)),
        );
        const formatted = stage ? place + ' - ' + stage : place;
        if (existing >= 0) {
          if (stage && !roots.has('百鳥歸巢（事件）')) locations[existing] = formatted;
        } else locations.push(formatted);
      }
    }
    return [...new Set(locations.map(v => withNote(item, v)))];
  }

  // 顯示用的地點：含地點細節與活動階段；沒有地點回傳空字串
  function places(item) {
    let list;
    if (item.category === 'birds') list = birdPlaces(item);
    else {
      const stage = ['fish', 'bugs'].includes(item.category) ? eventStage(item) : '';
      list = (item.locations || []).map(value => {
        if (!stage || !value.includes('事件')) return withNote(item, value);
        const base = value.replace(/\s*[－-]\s*(?:第一|第二|第三|額外)階段$/, '');
        const note = item.locationNotes?.[value];
        return (note ? base + '（' + note + '）' : base) + ' - ' + stage;
      });
    }
    return placeLabel(list.flatMap(v => v.split(/[／/]/)).map(v => v.trim()).filter(Boolean).join('、'));
  }

  /* ---------- 活動代幣、掉落物 ---------- */

  function tokens(item) {
    const schedule = Store.schedules()[item.eventName] || item.eventSchedule || {};
    const type = String(schedule.activityType || '').trim();
    if (type === '聯動') return '';
    const raw = item.raw || {};
    const has = v => v !== undefined && v !== null && v !== '';
    if (!STARS.some(s => [raw[s + '星活動代幣'], raw[s + '星慶典幣'], raw[s + '星潮流幣']].some(has))) return '';
    const configured = String(schedule.tokenName || '').trim();
    const label = configured && configured !== '待補' ? configured : type === '潮流季' ? '潮流幣' : '慶典幣';
    const amount = s => {
      const key = [s + '星活動代幣', s + '星' + label, s + '星慶典幣', s + '星潮流幣']
        .find(name => Object.prototype.hasOwnProperty.call(raw, name));
      const value = key ? raw[key] : undefined;
      if (value === 'N/A') return 'N/A';
      return has(value) && String(value).trim() !== '' && Number.isFinite(Number(value)) ? money(Number(value)) : '待補';
    };
    return line([title(esc(label)), ...STARS.map(s => pair(starMark(s), amount(s)))]);
  }

  const drops = item => (item.drops ? line([pair('掉落物', esc([].concat(item.drops).join('、')))]) : '');

  /* ---------- 料理 ---------- */

  let materials = null;
  function material(name) {
    if (!materials) {
      materials = new Map();
      for (const m of Store.data().materials) {
        materials.set(m.name, m);
        for (const alias of m.aliases || []) materials.set(alias, m);
      }
    }
    return materials.get(name);
  }
  // 子料理以系列裡 1 星售價最低的那道為準
  function subSource(name) {
    const m = material(name);
    if (!m?.subDish) return null;
    const dishes = Store.items('dishes');
    const first = d => d.economics?.stars?.[0]?.price ?? Infinity;
    return (m.options || [m.name]).map(n => dishes.find(d => d.name === n)).filter(Boolean).sort((a, b) => first(a) - first(b))[0] || null;
  }

  function subDishes(item) {
    const names = Object.keys(item.ingredients || {}).filter(name => material(name)?.subDish === true);
    if (!names.length) return '';
    const rows = names.map(name => {
      const source = subSource(name);
      if (!source) return '';
      const parts = Object.entries(source.ingredients || {}).map(([n, q]) => {
        const m = material(n);
        return n + (m?.subDish ? '（子料理售價）' : '') + ' ' + money(m?.cost) + (q > 1 ? '×' + q : '');
      });
      const label = name === source.name ? name : name + ' → ' + source.name + '（系列最低售價）';
      return '<li><b>' + esc(label) + '</b>：1 星售價 ' + money(source.economics?.stars?.[0]?.price) + '｜材料成本 ' + money(source.economics?.cost)
        + (parts.length ? '（' + esc(parts.join('＋')) + '）' : '') + '</li>';
    }).join('');
    return '<p class="nl-s">※ 子料理（' + esc(names.join('、')) + '）以 1 星售價計入成本；「任意」子料理以該系列最低 1 星售價計算。</p>'
      + (rows ? '<details class="nl-sub-detail"><summary>子料理材料明細（參考，不計入成本）</summary><ul>' + rows + '</ul></details>' : '');
  }

  // 各星級成本、售價、利潤，加上子料理與單價說明
  function economics(item) {
    const e = item.economics;
    if (!e) return line([muted('成本待確認')]);
    // 「詭異的」料理沒有配方，成本和利潤都不會有，只留說明
    if (JournalCore.excludesProfit(item)) return e.costNote ? line([muted(esc(e.costNote))]) : '';
    const rows = (e.stars || []).map(s => {
      const loss = Number.isFinite(s.profit) && s.profit < 0;
      const profit = (Number.isFinite(s.profit) && s.profit > 0 ? '+' : '') + money(s.profit);
      return '<tr><th scope="row">' + starMark(s.star) + '</th><td>' + money(e.cost) + '</td><td>' + money(s.price) + '</td><td class="' + (loss ? 'neg' : '') + '">' + profit + '</td></tr>';
    }).join('');
    return '<table class="nl-tbl"><thead><tr><th scope="col">星級</th><th scope="col">成本</th><th scope="col">售價</th><th scope="col">利潤</th></tr></thead><tbody>' + rows + '</tbody></table>'
      + subDishes(item)
      + (e.costNote ? line([muted(esc(e.costNote))]) : '')
      + (e.missing?.length ? line([muted('缺少單價：' + esc(e.missing.join('、')))]) : '');
  }

  /* ---------- 鳥類 ---------- */

  function bird(item) {
    const five = item.fiveStar || {}, parts = [], distance = item.raw?.['完美距離'];
    if (distance && distance !== 'N/A') parts.push(pair('完美距離', esc(distance)));
    const note = String(five.note || '').trim();
    if (note && !/未(另)?註明/.test(note)) parts.push(pair(WHISTLE.test(note) ? '鳥哨' : '備註', esc(note)));
    if (five.remark) parts.push(pair('備註', esc(five.remark)));
    if (five.weather && five.name && five.name !== item.name) parts.push(pair('圖表名稱', esc(five.name)));
    const past = (item.locations || []).filter(x => /^事件-(冬令採錄|特殊積木鳥|紳士鴿)$/.test(x));
    if (past.length) parts.push(pair('過往事件', esc(past.map(x => x.slice(3)).join('／'))));
    return parts.length ? line(parts) : '';
  }

  return { places, placeLabel, tokens, drops, economics, bird };
})();
