/* =====================================================================
 * calc.js ── 料理成本計算機
 *
 * 規則同原版：最多 6 道、每份用量 0～4、同名材料單價全域連動、
 * 未知單價預設 0、清空單價視為 0；試算只保留在本次開啟頁面。
 * ===================================================================== */
const Calc = (() => {
  'use strict';

  // 手帳外觀（js/ui/journal/journal.js）用自己的圖示
  const SKIN = typeof Journal === 'object'
    ? { trophy: Journal.img('st-ach', 'stk') }
    : { trophy: '🏆' };

  const { $, esc, toast } = UI;
  const MAX = 6;
  const STARS = [1, 2, 3, 4, 5];
  const dishes = []; // 已加入的料理
  const prices = new Map(); // 材料名稱 → 單價
  const quantities = new Map(); // 料理id|材料 → 用量
  const extras = new Map(); // 料理id → 另外加入的材料
  let materials = new Map();
  let customCount = 0;

  const money = v => (v === 'X' ? 'X' : Number.isFinite(v) ? Math.round(v).toLocaleString('zh-TW') : '待補');
  const unitPrice = name => (prices.has(name) ? prices.get(name) : materials.get(name)?.cost ?? 0);
  const clamp = v => Math.max(0, Math.min(4, Math.floor(Number(v) || 0)));
  const quantity = (dish, name, base) => clamp(quantities.get(dish.id + '|' + name) ?? base);

  function stats(dish) {
    let total = 0, complete = true;
    const list = [
      ...Object.entries(dish.ingredients || {}).map(([name, qty]) => ({ name, qty, custom: false })),
      ...(extras.get(dish.id) || []).map(row => ({ ...row, custom: true })),
    ].map(row => {
      const material = materials.get(row.name);
      const qty = quantity(dish, row.name, row.qty);
      const price = unitPrice(row.name);
      const valid = Number.isFinite(Number(price));
      if (valid) total += qty * Number(price);
      else complete = false;
      return {
        ...row,
        qty,
        price: valid ? price : '',
        subtotal: valid ? qty * Number(price) : NaN,
        limited: material?.limited === true || Store.limited(row.name),
        subDish: material?.subDish === true,
      };
    });
    return { rows: list, total, complete };
  }

  const sale = (dish, star) => dish.economics?.stars?.find(s => s.star === star)?.price ?? NaN;
  function profit(dish, star, info) {
    if (dish.custom || JournalCore.excludesProfit(dish)) return 'X';
    const price = Number(sale(dish, star) === '' ? NaN : sale(dish, star));
    return info.complete ? price - info.total : NaN;
  }

  // 每張料理卡直接列出 1～5 星利潤
  const gains = (dish, info) =>
    '<div class="nl-line dish-sales dish-gain"><span><small>利潤</small></span>' + STARS.map(n => {
      const v = profit(dish, n, info);
      return '<span class="' + (v < 0 ? 'neg' : '') + '"><small><i class="st">★</i>' + n + '</small>' + money(v) + '</span>';
    }).join('') + '</div>';

  function card(dish, index) {
    const letter = String.fromCharCode(65 + index);
    const info = stats(dish);
    const rows = info.rows.map(r =>
      '<div class="ing"><span class="ing-name">' + esc(r.name)
      + (r.limited ? '<small class="nl-note">限時材料</small>' : '')
      + (r.subDish ? '<small>子料理・以1星售價計</small>' : '') + '</span>'
      + '<label><small>用量</small><input type="number" min="0" max="4" step="1" data-field="qty" aria-label="' + esc(r.name) + ' 用量" data-name="' + esc(r.name) + '" value="' + r.qty + '"></label>'
      + '<label><small>單價</small><input type="number" min="0" step="1" data-field="price" aria-label="' + esc(r.name) + ' 單價" data-name="' + esc(r.name) + '" value="' + esc(r.price) + '" placeholder="待補"></label>'
      + '<b>' + money(r.subtotal) + '</b>'
      + (r.custom ? '<button type="button" class="ing-x" data-remove-material="' + esc(r.name) + '" aria-label="移除' + esc(r.name) + '">×</button>' : '<span></span>') + '</div>').join('');
    const sales = dish.custom ? '' : '<div class="nl-line dish-sales"><span><small>售價</small></span>' + STARS.map(n => '<span><small><i class="st">★</i>' + n + '</small>' + money(Number(sale(dish, n))) + '</span>').join('') + '</div>' + gains(dish, info);
    const title = dish.custom
      ? '<label class="dish-nm">' + letter + '・<input data-rename type="text" maxlength="20" value="' + esc(dish.name) + '" aria-label="自訂料理名稱"></label>'
      : '<b>' + letter + '・' + esc(dish.name) + '</b>';
    // 自訂料理的材料：用量和單價可以一次填好
    const more = dish.custom
      ? '<label><small>用量</small><input name="qty" type="number" min="1" max="4" step="1" value="1"></label><label><small>單價</small><input name="price" type="number" min="0" step="1" value="0"></label>'
      : '';
    return '<section class="card dish" data-dish="' + esc(dish.id) + '">'
      + '<div class="dish-top">' + title + '<button type="button" data-remove-dish aria-label="移除' + esc(dish.name) + '">×</button></div>'
      + (rows || '<p class="tcalm">請輸入材料名稱，按「加入」新增材料。</p>')
      + '<form class="ing-add' + (dish.custom ? ' full' : '') + '" autocomplete="off"><input name="material" list="materialList" placeholder="輸入材料名稱" aria-label="材料名稱">' + more + '<button type="submit" class="btn">加入</button></form>'
      + '<div class="dish-cost"><span>單份成本</span><b>' + (info.complete ? money(info.total) : '待補') + '</b></div>' + sales + '</section>';
  }

  function compare() {
    if (!dishes.length) return '<h3>成本與利潤比較</h3><p class="tcalm">先加入料理。</p>';
    const data = dishes.map(dish => {
      const info = stats(dish);
      return { dish, info, gain: STARS.map(n => profit(dish, n, info)) };
    });
    let best = null;
    for (const d of data)
      d.gain.forEach((v, i) => {
        if (Number.isFinite(v) && (!best || v > best.value)) best = { value: v, dish: d.dish, star: i + 1 };
      });
    const body = data.map(d =>
      '<tr><th>' + esc(d.dish.name) + '</th><td>' + (d.info.complete ? money(d.info.total) : '待補') + '</td>'
      + d.gain.map((v, i) => '<td class="' + (best && best.dish === d.dish && best.star === i + 1 ? 'best' : v < 0 ? 'neg' : '') + '">' + money(v) + '</td>').join('') + '</tr>').join('');
    return '<h3>成本與利潤比較</h3><p>單位：金幣／份</p><div class="table-scroll"><table><thead><tr><th>料理</th><th>成本</th>' + STARS.map(n => '<th><i class="st">★</i>' + n + '</th>').join('') + '</tr></thead><tbody>' + body + '</tbody></table></div>'
      + (best ? '<div class="best-note">' + SKIN.trophy + ' 最高利潤：' + esc(best.dish.name) + ' ★' + best.star + '（' + money(best.value) + '）</div>' : '');
  }

  function render() {
    $('#dishList').innerHTML = dishes.map(card).join('');
    $('#calcCompare').innerHTML = compare();
    const full = dishes.length >= MAX;
    $('#calcSearch').disabled = full;
    $('#calcSearch').placeholder = full ? '已達 6 道上限' : '搜尋料理或自訂料理';
  }

  // 改用量／單價時只換數字、不重畫輸入欄，正在點的下一格才不會消失
  function refresh() {
    document.querySelectorAll('#dishList .dish').forEach((el, i) => {
      const info = stats(dishes[i]);
      el.querySelectorAll('.ing').forEach((line, k) => {
        const r = info.rows[k];
        const [qty, price] = line.querySelectorAll('input');
        qty.value = r.qty;
        price.value = r.price;
        line.querySelector(':scope > b').textContent = money(r.subtotal);
      });
      el.querySelector('.dish-cost b').textContent = info.complete ? money(info.total) : '待補';
      const gain = el.querySelector('.dish-gain');
      if (gain) gain.outerHTML = gains(dishes[i], info);
    });
    $('#calcCompare').innerHTML = compare();
  }

  function push(dish) {
    if (dishes.length >= MAX) {
      toast('已達 6 道上限');
      return false;
    }
    dishes.push(dish);
    render();
    return true;
  }

  function add(id) {
    const item = Store.items('dishes').find(i => i.id === id);
    if (!item) return;
    if (dishes.some(d => d.id === id)) {
      toast('「' + item.name + '」已經在比較表中');
      return;
    }
    push(item);
  }

  function initPicker() {
    const input = $('#calcSearch'), results = $('#calcResults');
    const close = () => (results.hidden = true);
    const show = () => {
      const q = input.value.trim();
      const found = Store.items('dishes')
        .filter(i => !q || i.name.includes(q))
        .sort((a, b) => JournalCore.compareItems(a, b, { sort: 'number' }));
      results.innerHTML = '<button type="button" data-custom>＋ ' + (q ? '使用「' + esc(q) + '」建立料理' : '自訂料理') + '</button>'
        + (found.map(i => '<button type="button" data-id="' + esc(i.id) + '"><b>' + esc(i.name) + '</b></button>').join('') || '<p>找不到相關料理</p>');
      results.hidden = false;
    };
    input.addEventListener('input', show);
    input.addEventListener('focus', show);
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape') close();
    });
    results.addEventListener('click', e => {
      const custom = e.target.closest('[data-custom]');
      const option = e.target.closest('[data-id]');
      if (custom) {
        const name = input.value.trim() || '自訂料理';
        push({ id: 'custom-' + ++customCount, name, category: 'dishes', ingredients: {}, economics: { stars: [] }, custom: true });
      } else if (option) add(option.dataset.id);
      else return;
      input.value = '';
      close();
    });
    document.addEventListener('click', e => {
      if (!e.target.closest('.calc-search')) close();
    });
  }

  function init() {
    const data = Store.data();
    materials = new Map();
    for (const m of data.materials) {
      materials.set(m.name, m);
      for (const alias of m.aliases || []) materials.set(alias, m);
    }
    document.body.insertAdjacentHTML('beforeend', '<datalist id="materialList">' + data.materials.map(m => '<option value="' + esc(m.name) + '">').join('') + '</datalist>');
    initPicker();

    const list = $('#dishList');
    const dishOf = el => dishes.find(d => d.id === el.closest('.dish').dataset.dish);
    list.addEventListener('change', e => {
      const { field, name } = e.target.dataset;
      if ('rename' in e.target.dataset) {
        const dish = dishOf(e.target);
        dish.name = e.target.value.trim() || dish.name;
        e.target.value = dish.name;
        $('#calcCompare').innerHTML = compare();
        return;
      }
      if (field === 'price') prices.set(name, e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0));
      else if (field === 'qty') quantities.set(dishOf(e.target).id + '|' + name, clamp(e.target.value));
      else return;
      refresh();
    });
    list.addEventListener('click', e => {
      if (e.target.closest('[data-remove-dish]')) {
        dishes.splice(dishes.indexOf(dishOf(e.target)), 1);
        render();
        return;
      }
      const remove = e.target.closest('[data-remove-material]');
      if (remove) {
        const dish = dishOf(remove);
        extras.set(dish.id, (extras.get(dish.id) || []).filter(r => r.name !== remove.dataset.removeMaterial));
        render();
      }
    });
    // 選好材料就帶入目前的單價
    list.addEventListener('input', e => {
      const price = e.target.form?.elements.price;
      if (e.target.name !== 'material' || !price) return;
      price.dataset.of = e.target.value.trim();
      price.value = unitPrice(price.dataset.of);
    });
    list.addEventListener('submit', e => {
      e.preventDefault();
      const dish = dishOf(e.target), name = e.target.elements.material.value.trim();
      if (!name) return;
      if (stats(dish).rows.some(r => r.name === name)) {
        toast('「' + name + '」已經在這道料理裡');
        return;
      }
      const { qty, price } = e.target.elements;
      // 單價欄還沒對應到這個材料時，不要用欄位裡的舊數字蓋掉
      if (price && price.dataset.of === name) prices.set(name, Math.max(0, Number(price.value) || 0));
      extras.set(dish.id, [...(extras.get(dish.id) || []), { name, qty: qty ? Math.max(1, clamp(qty.value)) : 1 }]);
      render();
      // 接著可以繼續輸入下一種材料
      list.querySelectorAll('.dish')[dishes.indexOf(dish)].querySelector('[name=material]').focus();
    });
    render();
  }

  return { init, add };
})();
