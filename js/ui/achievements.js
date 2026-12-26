/* =====================================================================
 * achievements.js ── 成就（大滿貫稱號勾選，不計入圖鑑總進度）
 * ===================================================================== */
const Achievements = (() => {
  'use strict';

  const { $, esc, toast } = UI;
  const COLLAPSE = () => Store.KEY + '.achievements-collapsed'; // 和原版共用
  const collapsed = new Set();
  let groups = [];

  const done = items => items.filter(i => Store.achievements()[i.id]).length;
  const complete = g => g.items.length > 0 && done(g.items) === g.items.length;

  function card(g) {
    const n = done(g.items), total = g.items.length, open = !collapsed.has(g.key);
    const info = (g.title ? '<p><small>獲得稱號</small><b>' + esc(g.title) + '</b></p>' : '') + (g.unlock ? '<p><small>解鎖條件</small>' + esc(g.unlock) + '</p>' : '');
    const body = total
      ? '<div class="ach-batch"><button type="button" data-batch="all"' + (n === total ? ' disabled' : '') + '>全部完成</button><button type="button" data-batch="none"' + (n ? '' : ' disabled') + '>全部取消</button></div>'
        + '<ul>' + g.items.map(i => {
          const on = !!Store.achievements()[i.id];
          return '<li><label class="' + (on ? 'on' : '') + '"><input type="checkbox" data-id="' + esc(i.id) + '"' + (on ? ' checked' : '') + '><span><b>' + esc(i.name) + '</b>' + (i.desc ? '<small>' + esc(i.desc) + '</small>' : '') + '</span></label></li>';
        }).join('') + '</ul>'
      : '<p class="tcalm">成就名稱與描述待補，資料更新後即可勾選。</p>';
    return '<section class="card ach" data-key="' + esc(g.key) + '">'
      + '<button type="button" class="ach-head" aria-expanded="' + open + '"><b>' + esc(g.name) + '</b>' + (complete(g) ? '<em>已達成</em>' : '') + '<span>' + (total ? n + ' / ' + total : '待補') + '</span><i>' + (open ? '▴' : '▾') + '</i></button>'
      + '<div class="bar"><i style="width:' + (total ? Math.round((n / total) * 100) : 0) + '%"></i></div>'
      + (open ? info + body + (g.note ? '<p class="ach-note">' + esc(g.note) + '</p>' : '') : '') + '</section>';
  }

  function render() {
    const all = groups.flatMap(g => g.items), n = done(all);
    const pct = all.length ? Math.round((n / all.length) * 100) : 0;
    const slams = groups.filter(g => g.items.length);
    $('#achCount').textContent = all.length
      ? '大滿貫 ' + slams.filter(complete).length + ' / ' + slams.length + ' · 稱號 ' + n + ' / ' + all.length + '（' + pct + '%）· 不計入圖鑑總進度'
      : '成就資料待補';
    $('#achBar').style.width = pct + '%';
    // 已達成的大滿貫排到最後
    const ordered = [...groups.filter(g => !complete(g)), ...groups.filter(complete)];
    $('#achGroups').innerHTML = ordered.map(card).join('');
  }

  const groupOf = el => groups.find(g => g.key === el.closest('.ach').dataset.key);

  function init() {
    groups = Store.data().achievementGroups.map(g => ({ ...g, key: String(g.key || ''), items: (g.items || []).filter(i => i && i.id && i.name) }));
    try {
      const saved = JSON.parse(localStorage.getItem(COLLAPSE()) || '[]');
      if (Array.isArray(saved)) saved.forEach(k => collapsed.add(k));
    } catch (e) {
      // 讀不到就全部展開
    }
    $('#achGroups').addEventListener('change', e => {
      if (e.target.dataset.id) Store.setAchievements([e.target.dataset.id], e.target.checked);
    });
    $('#achGroups').addEventListener('click', e => {
      const batch = e.target.closest('[data-batch]');
      if (batch) {
        const g = groupOf(batch), on = batch.dataset.batch === 'all';
        if (!on && !confirm('確定取消「' + g.name + '」的全部 ' + g.items.length + ' 項勾選嗎？')) return;
        Store.setAchievements(g.items.map(i => i.id), on);
        toast(on ? '「' + g.name + '」已全部完成。' : '已取消「' + g.name + '」的勾選。');
        return;
      }
      const head = e.target.closest('.ach-head');
      if (!head) return;
      const key = groupOf(head).key;
      collapsed.has(key) ? collapsed.delete(key) : collapsed.add(key);
      try {
        localStorage.setItem(COLLAPSE(), JSON.stringify([...collapsed]));
      } catch (e2) {
        // 記不住展開狀態不影響勾選
      }
      UI.keepFocus(render);
    });
  }

  return { init, render };
})();
