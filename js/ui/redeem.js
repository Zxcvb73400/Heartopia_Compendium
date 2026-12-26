/* =====================================================================
 * redeem.js ── 兌換碼頁與首頁入口（三個外觀共用）
 * 資料在 data/redeem-codes.json，每筆：
 *   { "code": "代碼", "reward": ["獎勵 ×數量"], "expiresAt": "YYYY-MM-DDTHH:mm:ss+08:00" }
 * 到期看 expiresAt，一律用台灣時間顯示；沒有 expiresAt 才看舊欄位 expires（UTC 日期），都沒寫＝長期有效。
 * 「已領取」只存在本機，不包含在匯出備份裡。
 * ===================================================================== */
const Redeem = (() => {
  'use strict';

  const { $, esc, toast, keepFocus } = UI;
  // 首頁入口長相各外觀不同，由 UI.codeNote 排版
  const entry = UI.codeNote;
  const KEY = Store.KEY + '.redeemClaimed';
  let codes = [];
  let filter = 'all';
  const readClaimed = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch (e) {
      return [];
    }
  };
  let claimed = readClaimed();
  let unsaved = false; // 本機無法儲存時，只留在這個分頁

  const has = code => claimed.includes(code);
  const toggle = code => {
    const on = !has(code);
    // 先讀最新紀錄再改這一組，才不會蓋掉其他分頁剛標記的
    const latest = (unsaved ? claimed : readClaimed()).filter(c => c !== code);
    claimed = on ? [...latest, code] : latest;
    try {
      localStorage.setItem(KEY, JSON.stringify(claimed));
      unsaved = false;
    } catch (e) {
      unsaved = true;
      toast('本機無法儲存');
    }
  };
  const expiry = c => (c.expiresAt ? new Date(c.expiresAt) : c.expires ? new Date(c.expires + 'T23:59:00Z') : null);
  // 玩家在任何時區都顯示台灣時間
  const taipei = d => d.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) + ' 台灣時間';
  const active = c => !expiry(c) || expiry(c) >= new Date();
  // 剩餘時間的文字與標記：台灣日期已到到期當天＝今日到期，不到 24 小時＝最後一天，五天內加標記
  function remain(exp) {
    if (taipei(exp).slice(0, 10) === taipei(new Date()).slice(0, 10)) return ['今日到期', 'soon today'];
    const left = Math.ceil((exp - Date.now()) / 86400000);
    return left <= 1 ? ['最後一天', 'soon last'] : ['剩餘 ' + left + ' 天', left <= 5 ? 'soon' : ''];
  }
  const status = c => (!expiry(c) ? '' : active(c) ? remain(expiry(c))[0] : '過期');
  let drawn = '';
  let ready = false;
  let failed = false;
  const FAILED = '兌換碼讀取失敗，請重新整理。';

  function card(c) {
    const ok = active(c), done = has(c.code), exp = expiry(c);
    const [text, mark] = exp && ok ? remain(exp) : [];
    const tick = ok
      ? '<button type="button" class="tick' + (done ? ' on' : '') + '" data-cl="' + esc(c.code) + '" aria-pressed="' + done + '" aria-label="' + (done ? '取消已領取' : '標記已領取') + '：' + esc(c.code) + '">✓</button>'
      : '<span class="tick off">⌛</span>';
    const when = !exp ? '長期有效'
      : ok ? '<span class="' + mark + '">' + text + '</span><span class="dot"> · </span><span class="at">' + taipei(exp) + '</span>'
        : '已於 <span class="at">' + taipei(exp) + '</span> 過期';
    return '<div class="card code' + (done ? ' claimed' : '') + '">' + tick
      + '<div class="main"><code>' + esc(c.code) + '</code><div class="rw">' + ([].concat(c.reward || []).map(r => '<span class="nb">' + esc(r) + '</span>').join('、') || '未標示') + '</div><div class="ex">' + when + '</div></div>'
      + (ok ? '<button type="button" class="btn' + (done ? '' : ' pri') + '" data-cp="' + esc(c.code) + '">複製</button>' : '') + '</div>';
  }

  function render() {
    renderPage();
    renderNote();
    Expiring.render();
  }

  function renderPage() {
    if (failed) {
      $('#codeActive').innerHTML = '<div class="card stub">' + FAILED + '</div>';
      $('#expBox').hidden = true;
      for (const id of ['#cProg', '#segCode', '#codeSub']) $(id).textContent = '';
      return;
    }
    drawn = codes.map(status).join();
    const act = codes.filter(active), old = codes.filter(c => !active(c));
    const done = act.filter(c => has(c.code)).length, todo = act.length - done;
    // 快到期的在前，長期有效的在後；已領取的排到最後
    const shown = act.filter(c => filter === 'all' || has(c.code) === (filter === 'done'))
      .sort((a, b) => has(a.code) - has(b.code) || (expiry(a) ? +expiry(a) : 9e15) - (expiry(b) ? +expiry(b) : 9e15));
    $('#codeActive').innerHTML = shown.map(card).join('')
      || '<div class="card stub">' + (!act.length ? '目前沒有兌換碼。' : filter === 'todo' ? '全部領完了' : '沒有符合的兌換碼。') + '</div>';
    $('#codeExp').innerHTML = old.map(card).join('');
    $('#expBox').hidden = !old.length;
    $('#expSum').textContent = '已過期代碼（' + old.length + '）';
    $('#cProg').textContent = '已領取 ' + done + ' / ' + act.length;
    $('#cBar').style.width = (act.length ? (done / act.length) * 100 : 0) + '%';
    $('#segCode').innerHTML = [['all', '全部'], ['todo', '未領取 ' + todo], ['done', '已領取 ' + done]]
      .map(([k, t]) => '<button type="button" class="' + (filter === k ? 'on' : '') + '" data-cf="' + k + '">' + t + '</button>').join('');
    $('#codeSub').textContent = todo + ' 組未領取 · 共 ' + act.length + ' 組有效';
  }

  function renderNote() {
    if (!ready) return;
    const act = codes.filter(active), todo = act.filter(c => !has(c.code)).length;
    // 原版的首頁卡片會整批重畫，還沒畫出來時先略過
    if ($('#codeNote')) $('#codeNote').innerHTML = entry(failed ? '讀取失敗' : todo ? todo + ' 組還沒領' : act.length ? '都領完了' : '目前沒有', todo ? '去領取 →' : '查看 →');
  }

  // 給即將到期頁：有期限且還沒過期的，同一時間到期的放一起
  function expiring() {
    const groups = new Map();
    codes.filter(c => expiry(c) && active(c)).forEach(c => {
      const key = +expiry(c);
      groups.set(key, [...(groups.get(key) || []), c]);
    });
    return [...groups].map(([time, list]) => {
      const end = new Date(time);
      return { name: '兌換碼', type: list.length + ' 組', end, left: remain(end)[0].replace('剩餘', '剩'), near: end - Date.now() <= 7 * 864e5, codes: list };
    });
  }
  const cards = (list, todoOnly) => list.filter(c => !todoOnly || !has(c.code)).sort((a, b) => has(a.code) - has(b.code)).map(card).join('');

  // 兌換碼頁與即將到期頁共用
  async function onClick(e) {
    const f = e.target.closest('[data-cf]');
    if (f) {
      filter = f.dataset.cf;
      keepFocus(render);
      return;
    }
    const t = e.target.closest('[data-cl]');
    if (t) {
      toggle(t.dataset.cl);
      keepFocus(render);
      return;
    }
    const c = e.target.closest('[data-cp]');
    if (!c) return;
    try {
      await navigator.clipboard.writeText(c.dataset.cp);
      toast('已複製 ' + c.dataset.cp);
    } catch (err) {
      toast('請手動複製');
    }
  }
  $('#v-redeem').addEventListener('click', onClick);
  $('#v-expiring').addEventListener('click', onClick);

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      const response = await fetch('data/redeem-codes.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      codes = (await response.json()).codes;
      if (!Array.isArray(codes)) throw new Error('格式錯誤');
    } catch (e) {
      console.warn('兌換碼讀取失敗', e);
      codes = [];
      failed = true;
    }
    ready = true;
    render();
    // 頁面開著時，剩餘時間或到期狀態變了才重畫
    const refresh = () => codes.map(status).join() !== drawn && keepFocus(render);
    setInterval(refresh, 60000);
    // 其他分頁改了「已領取」：跟著更新（key 是 null 代表整個清空）
    window.addEventListener('storage', e => {
      if (e.key !== KEY && e.key !== null) return;
      claimed = readClaimed();
      keepFocus(render);
    });
    document.addEventListener('visibilitychange', () => document.hidden || refresh());
  });

  return { renderNote, expiring, cards, failed: () => failed, FAILED };
})();
