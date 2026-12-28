/* =====================================================================
 * past-events.js ── 選擇哪些過往活動計入總數（三個外觀共用）
 * 首頁的 [data-past] 按鈕開啟視窗，逐一勾選活動；勾了就存，進度馬上重算。
 * 取消勾選的活動不計入進度與總數，也不出現在圖鑑清單、搜尋與篩選（JournalCore.isCounted）；活動頁與五星勾選不變。
 * ===================================================================== */
const PastEvents = (() => {
  'use strict';

  const { esc } = UI;
  let dialog = null;

  const day = (text, withYear) =>
    new Date(text).toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei', year: withYear ? 'numeric' : undefined, month: 'numeric', day: 'numeric' });

  // 已結束、而且有可勾選項目的活動，新的在前
  const events = () =>
    Object.entries(Store.schedules())
      .map(([name, a]) => ({ name, type: a.activityType, start: a.startsAt, end: a.endsAt, rows: List.eventRows(name).filter(row => !row.fixed && row.item.kind === '過往活動') }))
      .filter(e => e.rows.length)
      .sort((a, b) => Date.parse(b.start) - Date.parse(a.start));

  function line(e) {
    // 開始與結束相同：資料裡代填的日期，不是實際檔期，不顯示
    const dates = e.start && e.end && e.start !== e.end ? ' · ' + day(e.start, true) + '–' + day(e.end) : '';
    return '<li><label><input type="checkbox" value="' + esc(e.name) + '"><span><b>' + esc(e.name) + '</b><small>' + esc(e.type || '') + dates + '</small></span>'
      + '<em>' + e.rows.filter(Store.isDone).length + ' / ' + e.rows.length + '</em></label></li>';
  }

  function build() {
    dialog = document.createElement('dialog');
    dialog.id = 'pastDlg';
    dialog.setAttribute('aria-labelledby', 'pastTitle');
    dialog.innerHTML = '<div class="past-h"><h3 id="pastTitle">計入總數的過往活動</h3><button type="button" class="past-x" data-act="close" aria-label="關閉">×</button></div>'
      + '<p>取消勾選的活動不計入總進度，也不列在圖鑑裡；五星紀錄會保留。</p><ul></ul>'
      + '<div class="past-f"><span aria-live="polite"></span><button type="button" data-act="all">全選</button><button type="button" data-act="none">全部取消</button></div>';
    document.body.append(dialog);
    dialog.addEventListener('change', () => save([...dialog.querySelectorAll('input:not(:checked)')].map(i => i.value)));
    dialog.addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'close') dialog.close();
      else if (act) save(act === 'none' ? [...dialog.querySelectorAll('input')].map(i => i.value) : []);
    });
  }

  // 不在視窗裡的活動（例如正在復刻）保留原本的設定
  function save(names) {
    const shown = new Set([...dialog.querySelectorAll('input')].map(i => i.value));
    Store.setSkipEvents([...Store.skipEvents().filter(n => !shown.has(n)), ...names]);
  }

  function open() {
    if (!dialog) build();
    dialog.querySelector('ul').innerHTML = events().map(line).join('');
    dialog.showModal();
    dialog.querySelector('ul').scrollTop = 0;
    render();
  }

  // 按鈕上的數字與視窗的勾選狀態；勾選時不重畫清單，焦點才不會跑掉
  function render() {
    const list = events(), skip = Store.skipEvents();
    const on = list.filter(e => !skip.includes(e.name));
    document.querySelectorAll('[data-past]').forEach(b => {
      b.hidden = !list.length;
      b.textContent = '過往活動計入 ' + on.length + ' / ' + list.length;
      b.setAttribute('aria-haspopup', 'dialog');
    });
    if (!dialog?.open) return;
    dialog.querySelectorAll('input').forEach(i => (i.checked = !skip.includes(i.value)));
    dialog.querySelector('.past-f span').innerHTML = '<i>已選 ' + on.length + ' 個活動，</i><i>共 ' + on.reduce((n, e) => n + e.rows.length, 0) + ' 項</i>';
  }

  document.addEventListener('click', e => e.target.closest('[data-past]') && open());

  return { render };
})();
