/* =====================================================================
 * expiring.js ── 即將到期頁（三個外觀共用）
 * 從首頁的活動點進來：進行中活動的限定項目，和還沒過期的兌換碼，依到期先後排列。
 * 項目清單用各外觀自己的 List.eventSections()，勾選與詳情和活動頁相同。
 * ===================================================================== */
const Expiring = (() => {
  'use strict';

  const { $, esc } = UI;
  let todoOnly = false;
  let hit = ''; // 從首頁點進來的活動
  let back = 0; // 首頁當時的捲動位置
  let drawn = '';

  // 活動的「哪一天」以台灣時間 06:00 換日（和首頁的活動列相同）
  const gameDay = d => Math.floor((d.getTime() + 2 * 36e5) / 864e5);
  // 到期時間一律用台灣時間（和兌換碼卡片相同）；裝置不在台灣時區時才寫出來
  const at = d => d.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    + (d.getTimezoneOffset() === -480 ? '' : ' 台灣時間');
  const daysLeft = end => gameDay(end) - gameDay(new Date());
  const visible = () => $('#v-expiring').getClientRects().length > 0;

  const running = () => {
    const now = new Date();
    return Object.entries(Store.schedules())
      .map(([name, a]) => ({ name, type: a.activityType, start: new Date(a.startsAt), end: new Date(a.endsAt) }))
      .filter(e => e.start <= now && now < e.end);
  };

  function list() {
    const events = running().map(e => {
      const days = daysLeft(e.end);
      return { ...e, left: days <= 0 ? '今天結束' : '剩 ' + days + ' 天', near: days <= 7 };
    });
    return [...events, ...Redeem.expiring()].sort((a, b) => a.end - b.end);
  }
  const signature = all => all.map(e => e.name + e.left).join();

  function section(e) {
    let body;
    if (e.codes) {
      body = Redeem.cards(e.codes, todoOnly);
      if (!body) return ''; // 只看未完成時，領完的整張不列
      body = '<div class="codes">' + body + '</div>';
    } else {
      body = List.eventSections(e.name, todoOnly)
        || '<p class="xnone">' + (List.eventRows(e.name).some(row => !row.fixed) ? '限定已完成 ✓' : '這個活動沒有可勾選的限定項目') + '</p>';
    }
    return '<section class="xsec' + (e.name === hit ? ' hit' : '') + '"><header><b class="xleft' + (e.near ? ' near' : '') + '">' + e.left + '</b><h3>' + esc(e.name) + '</h3><small>' + esc(e.type) + '・至 ' + at(e.end) + '</small></header>' + body + '</section>';
  }

  function render() {
    if (!visible()) return;
    const all = list();
    drawn = signature(all);
    const failed = Redeem.failed() ? '<p class="xnone">' + Redeem.FAILED + '</p>' : '';
    $('#expiringList').innerHTML = all.map(section).join('') + failed || '<p class="xnone">目前沒有即將到期的項目</p>';
  }

  function setTodo(on) {
    todoOnly = on;
    for (const b of $('#expiringTodo').children) {
      const now = 'todo' in b.dataset === on;
      b.classList.toggle('on', now);
      b.setAttribute('aria-pressed', now);
    }
  }

  // 首頁的活動列：進行中的開這一頁並捲到那個活動；還沒開始的開單一活動頁
  function open(name) {
    if (!running().some(e => e.name === name)) {
      List.openEvent(name);
      return;
    }
    back = scrollY;
    hit = name;
    setTodo(false);
    UI.go('expiring');
    render();
    window.scrollTo(0, 0);
    const target = $('#expiringList .hit');
    if (target && target.previousElementSibling)
      window.scrollTo(0, target.getBoundingClientRect().top + scrollY - UI.topbarHeight() - 14);
  }

  $('#expiringBack').addEventListener('click', () => {
    const top = back;
    UI.go('home');
    window.scrollTo(0, top);
  });
  $('#expiringTodo').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    setTodo('todo' in b.dataset);
    render();
  });
  // 頁面開著時，剩餘天數變了或有活動結束才重畫
  const refresh = () => visible() && signature(list()) !== drawn && UI.keepFocus(render);
  setInterval(refresh, 60000);
  document.addEventListener('visibilitychange', () => document.hidden || refresh());

  return { open, render };
})();
