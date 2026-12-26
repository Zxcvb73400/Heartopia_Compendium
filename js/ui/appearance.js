/* =====================================================================
 * appearance.js ── 夜間模式、配色滑桿、切換外觀
 *
 * 在 <head> 載入：畫面出現前就套用夜間與配色。只記外觀偏好，不碰進度資料。
 * ===================================================================== */
(function () {
  'use strict';

  const BASE = 'heartopia-five-star-atlas.v1';
  const MODE = BASE + '.mode'; // 和原版共用
  const HUE = BASE + '.hue';
  const UI_KEY = BASE + '.ui';
  const PAGE = { orig: 'classic.html', cloud: './', a: 'journal.html' }; // 外觀 → 頁面；圓框就是首頁 index.html
  const root = document.documentElement;
  const system = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  const read = key => {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  };
  const write = (key, value) => {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch (e) {
      // 無法儲存時只套用這次
    }
  };

  // 打開首頁時，選過其他外觀的人直接進去（首頁的 <html> 有 data-landing）；沒選過的人看圓框
  const saved = read(UI_KEY);
  if (root.hasAttribute('data-landing') && (saved === 'orig' || saved === 'a')) {
    location.replace(PAGE[saved] + location.hash);
    return;
  }

  let mode = read(MODE) || 'auto';
  let hue = null;
  try {
    const saved = JSON.parse(read(HUE));
    if (saved && isFinite(saved.h) && isFinite(saved.k)) hue = saved;
  } catch (e) {
    // 壞掉的設定當作沒設過
  }

  const hsl = (h, s, l) => 'hsl(' + Math.round(((h % 360) + 360) % 360) + ' ' + Math.round(Math.min(s, 100)) + '% ' + l + '%)';

  // 自選色相：[CSS 變數, 色相偏移, 鮮豔度, 亮度]；天氣色塊固定不變
  const LIGHT = [['--accent', 0, 78, 66], ['--accent-soft', 0, 100, 94], ['--pop', 0, 60, 43], ['--bg', 0, 70, 97], ['--soft', 0, 70, 95], ['--soft2', 0, 50, 89], ['--line', 0, 45, 90], ['--text', 0, 24, 27], ['--muted', 0, 14, 55], ['--g1', 0, 100, 93], ['--g2', 150, 90, 94], ['--stubA', 0, 95, 87], ['--stubB', 28, 95, 91]];
  const DARK = [['--accent', 0, 85, 76], ['--accent-soft', 0, 30, 25], ['--pop', 0, 100, 84], ['--bg', 0, 22, 8], ['--surface', 0, 18, 18], ['--soft', 0, 17, 23], ['--soft2', 0, 16, 31], ['--line', 0, 16, 31], ['--g1', 0, 30, 16], ['--g2', -32, 24, 15], ['--stubA', 0, 30, 28], ['--stubB', 28, 28, 24]];

  // 黃、綠、青這類亮色相，同樣亮度下會看不清：日間主色壓到不比預設粉紅亮，
  // 文字色（--pop、--muted）壓到在淺色底上有 4.5:1 以上的對比
  const LIMIT = { '--accent': 0.4, '--pop': 0.14, '--muted': 0.14 };
  // 藍、紫色偏暗，日間主色提亮到上面的深色字也有 4.5:1 以上的對比
  const ACCENT_MIN = 0.245;
  function luminance(h, s, l) {
    const a = ((s / 100) * Math.min(l, 100 - l)) / 100;
    const channel = n => {
      const k = (n + h / 30) % 12;
      const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
  }

  function apply() {
    const dark = mode === 'dark' || (mode === 'auto' && !!system?.matches);
    root.toggleAttribute('data-dark', dark);
    for (const [name] of [...LIGHT, ...DARK]) root.style.removeProperty(name);
    if (hue)
      for (const [name, offset, s, l] of dark ? DARK : LIGHT) {
        const h = (((hue.h + offset) % 360) + 360) % 360, sat = Math.min(100, s * hue.k);
        let light = l;
        while (!dark && LIMIT[name] && light > 20 && luminance(h, sat, light) > LIMIT[name]) light--;
        while (!dark && name === '--accent' && luminance(h, sat, light) < ACCENT_MIN) light++;
        root.style.setProperty(name, hsl(h, sat, light));
      }
    // 手機瀏覽器網址列的顏色跟著頁面底色
    const color = getComputedStyle(root).getPropertyValue('--bg').trim();
    if (color) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
    sync();
  }

  function sync() {
    const darkButton = document.getElementById('darkBtn');
    if (darkButton) darkButton.setAttribute('aria-checked', String(root.hasAttribute('data-dark')));
    const range = document.getElementById('hue');
    if (range) range.value = hue ? hue.h : 352;
  }

  function setHue(value) {
    hue = value;
    write(HUE, value ? JSON.stringify(value) : null);
    apply();
  }

  apply();
  system?.addEventListener?.('change', apply);

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('darkBtn').addEventListener('click', () => {
      mode = root.hasAttribute('data-dark') ? 'light' : 'dark';
      write(MODE, mode);
      apply();
    });

    const button = document.getElementById('uiBtn');
    const menu = document.getElementById('uiMenu');
    document.getElementById('hue').addEventListener('input', e => setHue({ h: +e.target.value, k: 0.9 }));
    document.getElementById('hueReset').addEventListener('click', () => setHue(null));

    const close = () => {
      menu.hidden = true;
      button.setAttribute('aria-expanded', 'false');
    };
    button.addEventListener('click', () => {
      menu.hidden = !menu.hidden;
      button.setAttribute('aria-expanded', String(!menu.hidden));
    });
    document.addEventListener('click', e => {
      if (!e.target.closest('.uipick')) close();
    });
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || menu.hidden) return;
      close();
      button.focus();
    });
    menu.addEventListener('click', e => {
      const choice = e.target.closest('[data-ui]');
      if (!choice) return;
      // 只有自己點選項才記偏好；單純開過這個網址不會改變下次進哪一版
      write(UI_KEY, choice.dataset.ui);
      if (choice.classList.contains('cur')) close();
      // 換外觀不算換頁：用 replace，按「上一頁」才不會在兩版之間跳來跳去
      else location.replace(PAGE[choice.dataset.ui]);
    });
    sync();
  });
})();
