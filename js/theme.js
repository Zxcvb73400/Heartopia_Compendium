/* 配色切換（v1.3.1）＋夜間模式（v1.3.2）
 * 在 <head> 最先載入：頁面畫出來之前就套用上次選的配色與明暗，避免先閃一下預設綠色或白底。
 * 選擇存在 localStorage（只記在這個瀏覽器，不進備份檔）。
 * 顏色值寫在 css/themes.css；按鈕與面板在 classic.html 的 #theme-toggle、#theme-menu，
 * 面板的開關（點按鈕打開、點外面或按 Esc 關閉）在 js/app.js，這裡只處理「配色滑桿」與「夜間模式」開關。
 * 配色用滑桿選色相，存成 hue-0～hue-359；整組顏色由 themes.css 的 data-theme="custom" 從 --h 算出。
 * 滑桿之前的色塊配色（THEMES）不再提供選擇，但選過的人在動滑桿前維持原本的配色。
 * 夜間模式：沒動過開關時跟隨系統（auto）；動過就記成 light 或 dark。夜間時在 <html> 加上 data-mode="dark"。 */
(function () {
  'use strict';
  var KEY = 'heartopia-five-star-atlas.v1.theme';
  var MODE_KEY = 'heartopia-five-star-atlas.v1.mode';
  var DEFAULT = 'forest'; // 森林綠：css/style.css 的 :root，不加 data-theme
  // 舊色塊配色 → 滑桿位置（該配色主色的色相；純黑、純白沒有色相，放在預設位置）
  var THEMES = { forest: 163, tea: 117, honey: 83, maple: 54, cocoa: 32, sakura: 2, milk: 3, mauve: 343, lavender: 290, bay: 268, black: 163, white: 163 };
  var MODES = ['auto', 'light', 'dark'];
  var root = document.documentElement;
  var systemDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function load(key, list, fallback) {
    try {
      var saved = localStorage.getItem(key);
      return list.indexOf(saved) >= 0 ? saved : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function save(key, value, fallback) {
    try {
      if (value === fallback) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch (err) {
      /* 無痕模式等無法儲存時，只套用這次 */
    }
  }

  // hue-210 → 210；不是滑桿配色就回傳 null
  function hueOf(name) {
    var match = /^hue-(\d{1,3})$/.exec(name);
    return match && +match[1] < 360 ? +match[1] : null;
  }

  function read() {
    try {
      var saved = localStorage.getItem(KEY);
      return hueOf(saved) !== null || THEMES.hasOwnProperty(saved) ? saved : DEFAULT;
    } catch (e) {
      return DEFAULT;
    }
  }

  function readMode() {
    return load(MODE_KEY, MODES, 'auto');
  }

  function apply(name) {
    var hue = hueOf(name);
    if (name === DEFAULT) root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', hue === null ? name : 'custom');
    // 主色和某些標籤同色系時，標籤換色避免混淆（見 themes.css 的 data-tone）
    var tone = hue === null ? '' : hue >= 95 && hue < 145 ? 'olive' : hue >= 225 && hue < 278 ? 'blue' : hue >= 278 && hue < 350 ? 'purple' : '';
    if (tone) root.setAttribute('data-tone', tone);
    else root.removeAttribute('data-tone');
    if (hue === null) root.style.removeProperty('--h');
    else root.style.setProperty('--h', hue);
  }

  function applyMode(mode) {
    var dark = mode === 'dark' || (mode === 'auto' && !!systemDark && systemDark.matches);
    if (dark) root.setAttribute('data-mode', 'dark');
    else root.removeAttribute('data-mode');
  }

  // 手機瀏覽器網址列的顏色：淺色跟著主色，夜間用頁面底色
  function syncMetaColor() {
    var meta = document.querySelector('meta[name="theme-color"]');
    var token = root.getAttribute('data-mode') === 'dark' ? '--bg' : '--green';
    var color = getComputedStyle(root).getPropertyValue(token).trim();
    if (meta && color) meta.setAttribute('content', color);
  }

  // 滑桿停在目前配色的位置
  function syncHue(name) {
    var range = document.getElementById('theme-hue');
    if (range) range.value = hueOf(name) === null ? THEMES[name] : hueOf(name);
  }

  // 夜間模式開關：顯示目前實際是不是夜間
  function syncDarkSwitch() {
    var input = document.getElementById('theme-dark');
    if (input) input.checked = root.getAttribute('data-mode') === 'dark';
  }

  apply(read());
  applyMode(readMode());

  // 「自動」時，系統切換深淺色就跟著換
  if (systemDark) {
    var onSystemChange = function () {
      if (readMode() !== 'auto') return;
      applyMode('auto');
      syncMetaColor();
      syncDarkSwitch();
    };
    if (systemDark.addEventListener) systemDark.addEventListener('change', onSystemChange);
    else if (systemDark.addListener) systemDark.addListener(onSystemChange);
  }

  document.addEventListener('DOMContentLoaded', function () {
    syncMetaColor();
    syncHue(read());
    syncDarkSwitch();
    var dark = document.getElementById('theme-dark');
    if (dark) {
      dark.addEventListener('change', function () {
        var mode = dark.checked ? 'dark' : 'light';
        applyMode(mode);
        save(MODE_KEY, mode, 'auto');
        syncMetaColor();
      });
    }
    var choose = function (name) {
      apply(name);
      save(KEY, name, DEFAULT);
      syncMetaColor();
    };
    var range = document.getElementById('theme-hue');
    var reset = document.getElementById('theme-reset');
    if (!range || !reset) return;
    range.addEventListener('input', function () {
      choose('hue-' + range.value);
    });
    reset.addEventListener('click', function () {
      choose(DEFAULT);
      syncHue(DEFAULT);
    });
  });
})();
