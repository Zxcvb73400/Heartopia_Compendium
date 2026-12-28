/* =====================================================================
 * shell.js ── 共用小工具、導覽、首頁總進度、全圖鑑搜尋、備份、啟動
 * ===================================================================== */
const UI = (() => {
  'use strict';

  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const ENTITY = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ENTITY[c]);
  const fmt = v => (v == null || isNaN(v) ? '—' : (Math.round(v * 10) / 10).toLocaleString('zh-TW'));

  let timer;
  function toast(message, duration = 2400) {
    const box = $('#toast');
    box.textContent = message;
    box.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(() => box.classList.remove('show'), duration);
  }

  // 首頁的兌換碼入口（js/ui/redeem.js 帶入文字）
  const codeNote = (line, action) =>
    '<button type="button" class="mini" data-go="redeem"><b>🎁 兌換碼</b><span>' + line + '</span><small class="go">' + action + '</small></button>';

  const topbarHeight = () => $('.topbar').offsetHeight;

  // 畫面名稱 → 存起來的名稱（和原版共用；tracker 存目前分類）
  const SAVED = { home: 'home', calc: 'calculator', ach: 'achievements', pets: 'pets', redeem: 'redeem' };

  function go(view) {
    const saved = view === 'tracker' ? List.category() : SAVED[view];
    if (saved) Store.rememberView(saved);
    if (!['event', 'expiring'].includes(view)) history.replaceState(null, '', view === 'home' ? location.pathname + location.search : '#' + view);
    $('#totalStrip').hidden = !['tracker', 'ach', 'pets'].includes(view);
    $$('.view').forEach(el => el.classList.toggle('on', el.id === 'v-' + view));
    $$('.main-nav [data-go], .bottom-nav [data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === view));
    scrollTo({ top: 0 });
  }

  // 重畫會換掉按鈕本身，焦點跟著消失；畫完放回同一個位置，用鍵盤操作才不會回到頁首
  function keepFocus(draw) {
    const path = [];
    let el = document.activeElement;
    for (; el && !el.id && el.parentElement; el = el.parentElement) path.unshift([...el.parentElement.children].indexOf(el));
    draw();
    if (!path.length || !el?.id) return;
    const target = path.reduce((node, i) => node?.children[i], document.getElementById(el.id));
    if (target && target !== document.activeElement) target.focus({ preventScroll: true });
  }

  return { $, $$, esc, fmt, toast, topbarHeight, go, keepFocus, codeNote, SAVED };
})();

document.addEventListener('DOMContentLoaded', async () => {
  'use strict';

  const { $, $$, esc, toast, go } = UI;

  function renderDashboard() {
    let done = 0, total = 0;
    $('#miniGrid').innerHTML = Object.keys(List.CATS).map(c => {
      const [a, b] = Store.progress(c);
      done += a;
      total += b;
      return '<button type="button" class="mini" data-cat="' + c + '"><b>' + List.ICON[c] + ' ' + List.CATS[c] + '</b><span>' + a + '<small> / ' + b + '</small></span><div class="bar"><i style="width:' + (b ? (a / b) * 100 : 0) + '%"></i></div></button>';
    }).join('');
    const percent = total ? (done / total) * 100 : 0;
    $('#totPct').textContent = Number(percent.toFixed(1)) + '%';
    $('#totTxt').textContent = done + ' / ' + total + ' 項五星達成';
    $('#totBar').style.width = percent + '%';
    $('#totalStrip').innerHTML = '<span>全圖鑑五星總進度</span><span><b>' + done + '</b> / ' + total + '</span><span class="bar"><i style="width:' + percent + '%"></i></span><b>' + Number(percent.toFixed(1)) + '%</b>';
    // 成就、寵物、計算機的入口：各自計算，不列入總進度
    const achievements = Store.data().achievementGroups.flatMap(g => g.items || []).filter(i => i && i.id && i.name);
    const entry = (go, title, value, unit, note) => '<button type="button" class="mini" data-go="' + go + '"><b>' + title + '</b><span>' + value + '<small>' + unit + '</small></span><small>' + note + '</small></button>';
    $('#entryCards').innerHTML =
      entry('ach', '🏆 成就', achievements.filter(i => Store.achievements()[i.id]).length, ' / ' + achievements.length, '不計入總進度')
      + entry('pets', '<em class="paw">🐾</em> 寵物', Store.pets().length, ' 隻', '飲食紀錄')
      + entry('calc', '🧮 料理計算機', '試算', '', '料理材料與利潤');
  }

  function renderAll() {
    renderDashboard();
    List.render();
    Daily.render();
    Achievements.render();
    Pets.render();
    PastEvents.render();
    Site.renderStatus();
    $('#backupDot').hidden = Store.changes() < 10;
  }

  /* ---------- 全圖鑑搜尋 ---------- */
  function initSearch() {
    const box = $('#gsearch'), input = $('#gq'), results = $('#gres'), button = $('#gbtn');
    let found = [];
    const close = () => {
      results.hidden = true;
      box.classList.remove('open');
      button.setAttribute('aria-expanded', 'false');
    };
    const pick = row => {
      const word = input.value.trim();
      input.value = '';
      input.blur();
      close();
      List.jump(row, word);
    };
    // 全部列出，依分類分組；同組內同名、開頭相同的排前面
    const show = () => {
      const q = input.value.trim();
      found = [];
      results.hidden = !q;
      results.innerHTML = Object.keys(List.CATS).map(c => {
        const hits = q
          ? Store.shown(c)
              .filter(row => row.name.includes(q))
              .sort((a, b) => (b.name === q) - (a.name === q) || b.name.startsWith(q) - a.name.startsWith(q))
          : [];
        if (!hits.length) return '';
        return '<h4>' + List.ICON[c] + ' ' + List.CATS[c] + '<small>' + hits.length + '</small></h4>'
          + hits.map(row => '<button type="button" data-i="' + (found.push(row) - 1) + '"><b>' + esc(row.name) + '</b>' + (Store.isDone(row) ? '<em>已五星</em>' : '') + '</button>').join('');
      }).join('') || '<p>找不到符合的名稱</p>';
      results.scrollTop = 0;
    };
    input.addEventListener('input', show);
    input.addEventListener('focus', show);
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        input.value = '';
        close();
      } else if (e.key === 'Enter' && !e.isComposing) {
        show();
        const best = found.find(row => row.name === input.value.trim()) || found[0];
        if (best) pick(best);
      }
    });
    results.addEventListener('click', e => {
      const b = e.target.closest('[data-i]');
      if (b) pick(found[+b.dataset.i]);
    });
    button.addEventListener('click', () => {
      if (box.classList.toggle('open')) {
        button.setAttribute('aria-expanded', 'true');
        input.focus();
      } else close();
    });
    document.addEventListener('click', e => {
      if (!e.target.closest('#gsearch') && !e.target.closest('#gbtn')) close();
    });
  }

  /* ---------- 匯出／匯入 ---------- */
  function initBackup() {
    const file = $('#file'), dialog = $('#importDlg');
    let pending = null;

    $('#backupBtn').addEventListener('click', () => {
      const backup = Store.exportBackup();
      const url = URL.createObjectURL(new Blob([backup.text], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = backup.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      $('#backupTip').hidden = true;
      Site.renderStatus();
      toast('已送出備份下載，請保留 JSON 檔案。');
    });
    $('#importBtn').addEventListener('click', () => {
      file.value = '';
      file.click();
    });
    file.addEventListener('change', async () => {
      const chosen = file.files[0];
      if (!chosen) return;
      try {
        if (chosen.size > 2 * 1024 * 1024) throw new Error('檔案過大，請選擇圖鑑匯出的進度備份。');
        const info = Store.readImport(await chosen.text());
        pending = info.pending;
        $('#importSummary').textContent =
          '目前已勾選 ' + info.current + ' 筆，備份含 ' + info.incoming + ' 筆。' +
          '備份另含 ' + info.achievements + ' 項成就、' + info.pets + ' 隻寵物紀錄。' +
          (info.skipped ? '另有 ' + info.skipped + ' 項無法對應目前圖鑑，將略過。' : '');
        dialog.showModal();
      } catch (e) {
        pending = null;
        toast(e instanceof SyntaxError ? '檔案不是有效的 JSON 備份。' : e.message);
      }
    });
    dialog.addEventListener('click', e => {
      const b = e.target.closest('[data-imp]');
      if (!b) return;
      if (pending && b.dataset.imp !== 'cancel')
        toast(Store.restore(pending, b.dataset.imp === 'merge') ? '進度已還原並保存。' : '進度已還原，但未能寫入瀏覽器，請匯出備份。');
      pending = null;
      dialog.close();
    });
  }

  /* ---------- 啟動 ---------- */
  const setTopbar = () => document.documentElement.style.setProperty('--tbh', UI.topbarHeight() + 'px');
  addEventListener('resize', setTopbar);
  addEventListener('load', setTopbar);
  setTopbar();

  for (const id of ['#helpBtn', '#guideHelp']) $(id).addEventListener('click', () => $('#helpDlg').showModal());
  $('#calcHelpBtn').addEventListener('click', () => $('#calcHelpDlg').showModal());
  $$('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

  if (!(await Store.load(toast))) return;

  // 導覽、點站名回首頁、首頁分類卡
  document.addEventListener('click', e => {
    const nav = e.target.closest('[data-go]');
    if (nav) {
      go(nav.dataset.go);
      return;
    }
    const card = e.target.closest('.mini[data-cat]');
    if (card) {
      go('tracker');
      List.show(card.dataset.cat);
      $('#catPills').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });

  List.init();
  Daily.init();
  Calc.init();
  Achievements.init();
  Pets.init();
  Site.init();
  initSearch();
  initBackup();
  // 回到上次瀏覽的頁面與分類；網址有 #頁面 時以網址為準
  const last = Store.lastView();
  const category = List.CATS[last] ? last : List.CATS[Store.active()] ? Store.active() : 'fish';
  List.start(category);
  Store.onChange(() => UI.keepFocus(renderAll));
  renderAll();
  const hash = location.hash.slice(1);
  const fromSaved = List.CATS[last] ? 'tracker' : Object.keys(UI.SAVED).find(view => UI.SAVED[view] === last);
  const first = ['tracker', 'calc', 'ach', 'pets', 'redeem', 'about', 'source'].includes(hash) ? hash : fromSaved;
  if (first && first !== 'home') go(first);

  if (Store.changes() >= 10) {
    $('#backupTip').textContent = '已累積 ' + Store.changes() + ' 筆變更，記得匯出備份';
    $('#backupTip').hidden = false;
    setTimeout(() => ($('#backupTip').hidden = true), 4500);
  }

  // 無痕視窗等不能儲存的情況，一開站就先說
  try {
    localStorage.setItem(Store.KEY + '.test', '1');
    localStorage.removeItem(Store.KEY + '.test');
  } catch (e) {
    toast('此瀏覽器無法儲存進度，請使用一般視窗，並匯出備份。', 6000);
  }
});
