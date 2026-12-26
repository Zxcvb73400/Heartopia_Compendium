/* =====================================================================
 * site.js ── 首頁儲存狀態、更新紀錄、回報錯誤、最後更新
 * ===================================================================== */
const Site = (() => {
  'use strict';

  const { $, esc, toast, go } = UI;
  // 更新紀錄的文字先全部跳脫，只放行 <strong>
  const richText = s => esc(s).replace(/&lt;(\/?)strong&gt;/g, '<$1strong>');
  let page = 0;
  let updatedAt = null; // { y, mo, d, hh, mm }

  // 和資料來源、回報視窗同一種寫法：2026/12/21 02:59
  const stamp = date => date.toLocaleString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).replace(' ', '\u00a0');

  function renderStatus() {
    const meta = Store.backupMeta();
    const imported = !!meta.importedAt;
    const date = new Date(meta.importedAt || meta.exportedAt);
    const valid = Number.isFinite(date.getTime());
    const changed = Store.changes();
    const backup = (valid ? (imported ? '上次匯入備份：' : '上次送出備份下載：') + stamp(date) : '尚無匯入或匯出備份紀錄')
      + (changed >= 10 ? ' · 有 ' + changed + ' 項圖鑑的五星完成狀態不同，建議匯出備份。' : !imported && valid ? ' · 請確認下載檔案已保存。' : '');
    $('#saveStatus').textContent = Store.saveText() + ' · ' + backup;
    // 手帳外觀沒有這顆按鈕
    if ($('#continueBtn')) $('#continueBtn').textContent = '繼續收集 · ' + List.CATS[List.category()];
  }

  /* ---------- 更新紀錄：一次看一版 ---------- */

  function renderLog() {
    const log = Store.data().changelog;
    const entry = log[page], box = $('#releaseBatches');
    // 翻到比較短的版本時不縮短，頁面高度不變，按鈕才不會跑掉
    box.style.minHeight = box.offsetHeight + 'px';
    box.innerHTML = entry
      ? '<article><h3>v' + esc(entry.version) + ' · ' + esc(String(entry.date || '').replaceAll('-', '/')) + ' ' + esc(entry.label || '更新') + '</h3>'
        + (entry.summary ? '<p>' + richText(entry.summary.replaceAll(' · ', '\u00a0· ')) + '</p>' : '')
        + '<ul>' + (entry.items || []).map(item => '<li>' + (item.title ? '<strong>' + esc(item.title) + '</strong>：' : '') + richText(item.text) + '</li>').join('') + '</ul></article>'
      : '<p class="tcalm">目前沒有更新紀錄。</p>';
    $('#releasePage').textContent = log.length ? page + 1 + ' / ' + log.length : '';
    $('#releaseNewer').disabled = page <= 0;
    $('#releaseOlder').disabled = page >= log.length - 1;
  }

  /* ---------- 回報錯誤 ---------- */

  function releaseLabel() {
    const latest = Store.data().changelog[0];
    const version = latest ? 'v' + latest.version : '版本未知';
    const at = updatedAt;
    return at ? version + '（最後更新 ' + at.y + '/' + at.mo + '/' + at.d + ' ' + at.hh + ':' + at.mm + '）' : version;
  }

  // 不在圖鑑列表時填目前的頁面，也不帶篩選條件
  const PAGES = { home: '首頁', calc: '料理計算機', ach: '成就', pets: '寵物', redeem: '兌換碼', event: '活動', expiring: '即將到期', about: '關於本站', source: '資料來源與更新' };

  function openReport() {
    const page = PAGES[document.querySelector('.view.on').id.slice(2)];
    $('#reportText').value = '心動小鎮五星圖鑑 ' + releaseLabel() + '\n分類：' + (page || List.CATS[List.category()] + '\n' + List.summary())
      + '\n\n項目名稱：\n遇到的問題：\n預期資料：\n可核對的來源與日期：\n裝置與瀏覽器：';
    $('#reportDlg').showModal();
  }

  async function copyReport() {
    const field = $('#reportText');
    try {
      await navigator.clipboard.writeText(field.value);
    } catch (e) {
      // 不支援剪貼簿 API 時改用選取文字＋execCommand
      field.focus();
      field.select();
      if (!document.execCommand('copy')) {
        toast('無法自動複製，請手動選取文字後複製。');
        return;
      }
    }
    const button = $('#copyReport');
    button.textContent = '已複製 ✓';
    setTimeout(() => (button.textContent = '複製問題紀錄'), 2000);
  }

  // 上線日期由 tools/bump-version.js 寫在首頁 index.html，直接讀那一份
  async function loadUpdatedAt() {
    try {
      const response = await fetch('index.html', { cache: 'no-cache' });
      const m = (await response.text()).match(/name="atlas-updated-at" content="(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
      if (!m) return;
      updatedAt = { y: m[1], mo: m[2], d: m[3], hh: m[4], mm: m[5] };
      const time = $('#siteUpdated time');
      time.textContent = m[1] + '/' + m[2] + '/' + m[3] + ' ' + m[4] + ':' + m[5];
      time.setAttribute('datetime', m[1] + '-' + m[2] + '-' + m[3]);
      $('#siteUpdated').hidden = false;
    } catch (e) {
      // 讀不到就不顯示日期
    }
  }

  function init() {
    $('#continueBtn')?.addEventListener('click', () => {
      go('tracker');
      List.show(List.category());
    });
    $('#releaseNewer').addEventListener('click', () => {
      page--;
      renderLog();
    });
    $('#releaseOlder').addEventListener('click', () => {
      page++;
      renderLog();
    });
    $('#reportBtn').addEventListener('click', openReport);
    $('#copyReport').addEventListener('click', copyReport);
    addEventListener('resize', () => ($('#releaseBatches').style.minHeight = ''));
    renderLog();
    loadUpdatedAt();
  }

  return { init, renderStatus };
})();
