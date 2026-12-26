/* 原版（classic.html）上的「切換外觀」：在頂部 🎨 面板最上面加入外觀選項。只記外觀偏好，不碰任何進度資料。
 * 面板的開關由 js/app.js 處理。 */
(function () {
  'use strict';
  var KEY = 'heartopia-five-star-atlas.v1.ui';

  var PAGE = { cloud: './', a: 'journal.html' }; // 圓框就是首頁 index.html

  // 和其他外觀的選單同樣的選項、同樣的文字
  function option(ui, name, current) {
    return '<button type="button" class="ui-option" data-ui="' + ui + '" aria-pressed="' + current + '">'
      + '<b>' + name + '</b></button>';
  }

  document.addEventListener('DOMContentLoaded', function () {
    var menu = document.getElementById('theme-menu');
    var toggle = document.getElementById('theme-toggle');
    if (!menu || !toggle) return;
    toggle.title = '切換外觀';
    toggle.setAttribute('aria-label', '切換外觀');
    menu.setAttribute('aria-label', '外觀與配色');
    var box = document.createElement('div');
    box.className = 'ui-options';
    box.innerHTML = '<p class="theme-menu-title">外觀</p>'
      + option('orig', '原版', true)
      + option('cloud', '圓框', false)
      + option('a', '手帳', false);
    menu.insertBefore(box, menu.firstChild);

    box.addEventListener('click', function (e) {
      var choice = e.target.closest('[data-ui]');
      if (!choice) return;
      try {
        localStorage.setItem(KEY, choice.getAttribute('data-ui'));
      } catch (err) {
        // 記不住偏好時仍可切換
      }
      // 換外觀不算換頁：用 replace，按「上一頁」才不會在兩版之間跳來跳去
      var page = PAGE[choice.getAttribute('data-ui')];
      if (page) location.replace(page);
      else toggle.click();
    });
  });
})();
