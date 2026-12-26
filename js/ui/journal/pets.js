/* =====================================================================
 * pets.js ── 寵物食譜紀錄（規則同原版，資料存在同一份進度裡）
 * ===================================================================== */
const Pets = (() => {
  'use strict';

  const { $, esc, toast } = UI;
  const TYPE = { cat: '貓', dog: '狗' };
  const CHOICES = [['none', Journal.img('pi-d1'), '未吃過'], ['like', Journal.img('pi-d2'), '喜歡'], ['dislike', Journal.img('pi-d3'), '不喜歡']];
  const FILTERS = [['all', '全部'], ['todo', '未吃過'], ['liked', '喜歡'], ['disliked', '不喜歡']];
  const face = pet => Journal.img(pet.type === 'dog' ? 'st-dog' : 'st-pets', 'stk', TYPE[pet.type]);
  let foods = [];
  let selected = null;
  let filter = 'all';
  let query = '';
  let typing = false; // 打備註時不重畫，輸入法才不會被打斷

  const current = () => Store.pets().find(p => p.id === selected) || Store.pets()[0] || null;
  const foodsFor = pet => foods.filter(f => !f.for || f.for === pet.type);
  const statusOf = (pet, f) => (!pet.eaten[f.id] ? 'none' : pet.liked[f.id] ? 'like' : 'dislike');
  const shown = pet => {
    const q = query.trim().toLowerCase();
    return foodsFor(pet).filter(f => {
      const status = statusOf(pet, f);
      return (!q || f.name.toLowerCase().includes(q) || (pet.notes[f.id] || '').toLowerCase().includes(q))
        && (filter === 'all' || (filter === 'todo' && status === 'none') || (filter === 'liked' && status === 'like') || (filter === 'disliked' && status === 'dislike'));
    });
  };

  function foodCard(pet, f) {
    const status = statusOf(pet, f), note = pet.notes[f.id] || '';
    const row = f.link ? Store.findRow(f.link) : null;
    const name = row
      ? '<button type="button" class="food-link" data-link="' + esc(f.link) + '" title="到' + List.CATS[row.cat] + '頁查看' + esc(f.name) + '">' + esc(f.name) + ' ↗</button>'
      : esc(f.name);
    const where = row?.cat === 'fish' && row.item.locations?.length ? '<small>' + esc(row.item.locations.join('、')) + '</small>' : '';
    const buttons = CHOICES.map(([k, icon, label]) =>
      '<button type="button" class="' + k + (status === k ? ' on' : '') + '" data-state="' + k + '" aria-label="' + esc(f.name) + '：' + label + '" aria-pressed="' + (status === k) + '">' + icon + '<span>' + label + '</span></button>').join('');
    return '<li class="card food" data-food="' + esc(f.id) + '"><div class="nm"><b>' + name + '</b>' + where + (f.note ? '<small>' + esc(f.note) + '</small>' : '') + '</div>'
      + '<div class="tri">' + buttons + '</div>'
      // 備註欄每張卡都留著，卡片高度才會一致
      + '<input class="food-note" type="text" maxlength="' + JournalCore.MAX_PET_NOTE + '" placeholder="備註" aria-label="' + esc(f.name) + '備註" value="' + esc(note) + '"></li>';
  }

  function results(pet) {
    const list = shown(pet), all = foodsFor(pet);
    const section = group => {
      const total = all.filter(f => f.group === group);
      return (group ? '<h3 class="food-h"><span class="hl">' + esc(group) + '</span><em>' + total.filter(f => pet.eaten[f.id]).length + ' / ' + total.length + '</em></h3>' : '')
        + '<ul class="food-grid">' + list.filter(f => f.group === group).map(f => foodCard(pet, f)).join('') + '</ul>';
    };
    const targets = filter === 'todo' ? list.length : 0;
    return (targets ? '<div class="pet-batch"><span>批量設定目前列出的未吃過食物</span><button type="button" class="btn" data-batch>全部設為不喜歡（' + targets + ' 樣）</button></div>' : '')
      + (list.length ? [...new Set(list.map(f => f.group))].map(section).join('') : '<div class="card stub">這個條件下沒有食物。</div>');
  }

  function render() {
    if (typing) return;
    const pet = current();
    selected = pet?.id ?? null;
    // 記住目前看的寵物，重新開啟時回到同一隻（同原版）
    try {
      if (selected) localStorage.setItem(Store.KEY + '.pet', selected);
    } catch (err) {
      // 記不住也不影響紀錄
    }
    $('#petPick').innerHTML = Store.pets().map(p =>
      '<button type="button" class="' + (p.id === selected ? 'on' : '') + '" aria-pressed="' + (p.id === selected) + '" data-pet="' + esc(p.id) + '">' + face(p) + esc(p.name) + '</button>').join('')
      + (pet ? '<button type="button" data-new>＋ 新增</button>' : '');
    if (!pet) {
      $('#petForm').hidden = false;
      $('#petDetail').innerHTML = '<div class="card stub">還沒有寵物。輸入名字並選擇貓或狗，按「新增寵物」開始記錄。</div>';
      return;
    }
    const all = foodsFor(pet);
    const eaten = all.filter(f => pet.eaten[f.id]).length, liked = all.filter(f => pet.liked[f.id]).length;
    $('#petDetail').innerHTML = '<div class="card pet-head"><span class="pet-type">' + TYPE[pet.type] + '</span>'
      + '<input id="petRename" type="text" maxlength="20" value="' + esc(pet.name) + '" aria-label="寵物名稱（可直接修改）" title="點一下即可修改名稱">'
      + '<span class="pet-stats">吃過 <b>' + eaten + '</b> / ' + all.length + '　' + Journal.img('pi-d2', 'stk', '喜歡') + ' <b>' + liked + '</b>　' + Journal.img('pi-d3', 'stk', '不喜歡') + ' <b>' + (eaten - liked) + '</b></span>'
      + '<span class="pet-acts"><button type="button" class="btn" data-rename>改名</button><button type="button" class="btn" data-delete>刪除</button></span>'
      + '<div class="bar"><i style="width:' + (all.length ? Math.round((eaten / all.length) * 100) : 0) + '%"></i></div></div>'
      + (all.length
        ? '<div class="filters"><div class="search"><input id="petSearch" type="search" placeholder="搜尋食物…" aria-label="搜尋食物" value="' + esc(query) + '"></div><div class="seg">'
          + FILTERS.map(([k, label]) => '<button type="button" class="' + (filter === k ? 'on' : '') + '" aria-pressed="' + (filter === k) + '" data-filter="' + k + '">' + label + '</button>').join('') + '</div></div>'
          + '<div id="petResults">' + results(pet) + '</div>'
        : '<div class="card stub">食物清單待補，資料更新後即可記錄吃過、喜歡與不喜歡的食物。</div>');
  }

  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => b.toString(16).padStart(2, '0')).join('');

  function addPet(e) {
    e.preventDefault();
    const pets = Store.pets();
    let name = $('#petName').value.trim().slice(0, 20);
    if (!name) {
      const used = new Set(pets.map(p => p.name));
      let n = 1;
      while (used.has('未命名' + n)) n++;
      name = '未命名' + n;
    }
    if (pets.length >= JournalCore.MAX_PETS) {
      toast('最多可記錄 ' + JournalCore.MAX_PETS + ' 隻寵物。');
      return;
    }
    const pet = { id: newId(), name, type: $('#petType').value === 'dog' ? 'dog' : 'cat', eaten: {}, liked: {}, notes: {} };
    selected = pet.id;
    filter = 'all';
    query = '';
    $('#petName').value = '';
    Store.setPets([...pets, pet]);
    // 表單慢慢收起、新寵物的貼紙貼上來、內容再淡入，看得出剛新增了哪一隻
    foldForm(false);
    move($('#petPick').querySelector('.on'), [
      { opacity: 0, transform: 'translateY(-14px) rotate(-9deg) scale(1.35)' },
      { opacity: 1, transform: 'translateY(0) rotate(3deg) scale(.96)', offset: 0.7 },
      { opacity: 1, transform: 'none' },
    ], 620, 260);
    move($('#petDetail'), [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], 700, 80);
    toast('已新增「' + name + '」，可以開始記錄了。', 4000);
  }

  /* ---------- 動態 ---------- */
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const move = (el, frames, duration, delay = 0) =>
    el && !calm.matches ? el.animate(frames, { duration, delay, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'both' }) : null;

  // 新增表單的展開與收起
  function foldForm(open) {
    const form = $('#petForm');
    form.getAnimations().forEach(a => a.cancel());
    form.hidden = false;
    const css = getComputedStyle(form);
    const full = { height: form.offsetHeight + 'px', paddingTop: css.paddingTop, paddingBottom: css.paddingBottom, marginBottom: css.marginBottom, opacity: 1, overflow: 'hidden' };
    const none = { height: '0px', paddingTop: '0px', paddingBottom: '0px', marginBottom: '0px', opacity: 0, overflow: 'hidden' };
    const run = move(form, open ? [none, full] : [full, none], open ? 260 : 420);
    if (!run) form.hidden = !open;
    else run.onfinish = () => {
      form.hidden = !open;
      run.cancel();
    };
  }

  function onClick(e) {
    const t = s => e.target.closest(s);
    let el;
    if ((el = t('[data-pet]'))) {
      selected = el.dataset.pet;
      render();
      return;
    }
    if (t('[data-new]')) {
      const open = $('#petForm').hidden;
      foldForm(open);
      if (open) $('#petName').focus();
      return;
    }
    const pet = current();
    if (!pet) return;
    if ((el = t('[data-filter]'))) {
      filter = el.dataset.filter;
      render();
    } else if ((el = t('[data-link]'))) {
      const row = Store.findRow(el.dataset.link);
      if (row) List.jump(row);
    } else if ((el = t('[data-state]'))) {
      const id = t('.food').dataset.food, next = el.dataset.state;
      if (next === 'none') delete pet.eaten[id];
      else pet.eaten[id] = true;
      if (next === 'like') pet.liked[id] = true;
      else delete pet.liked[id];
      Store.save();
    } else if (t('[data-rename]')) {
      $('#petRename').focus();
      $('#petRename').select();
    } else if (t('[data-batch]')) {
      const targets = shown(pet);
      if (!confirm('確定把目前列出的 ' + targets.length + ' 樣食物都設為「不喜歡」嗎？之後可以逐一改回。')) return;
      for (const f of targets) {
        pet.eaten[f.id] = true;
        delete pet.liked[f.id];
      }
      Store.save();
      toast('已把 ' + targets.length + ' 樣食物設為「不喜歡」。');
    } else if (t('[data-delete]')) {
      if (!confirm('確定要刪除「' + pet.name + '」和牠的所有飲食紀錄嗎？刪除後無法復原。')) return;
      selected = null;
      Store.setPets(Store.pets().filter(p => p.id !== pet.id));
      toast('已刪除「' + pet.name + '」。');
    }
  }

  function init() {
    foods = Store.data().petFoods.filter(f => f && f.id && f.name);
    try {
      selected = localStorage.getItem(Store.KEY + '.pet');
    } catch (e) {
      selected = null;
    }
    const view = $('#v-pets');
    view.addEventListener('click', onClick);
    $('#petForm').addEventListener('submit', addPet);
    view.addEventListener('input', e => {
      const pet = current();
      if (!pet) return;
      if (e.target.classList.contains('food-note')) {
        const id = e.target.closest('.food').dataset.food;
        const text = e.target.value.slice(0, JournalCore.MAX_PET_NOTE);
        if (text.trim()) pet.notes[id] = text;
        else delete pet.notes[id];
        typing = true;
        Store.save();
        typing = false;
      } else if (e.target.id === 'petSearch') {
        query = e.target.value;
        $('#petResults').innerHTML = results(pet);
      }
    });
    view.addEventListener('change', e => {
      const pet = current();
      if (!pet || e.target.id !== 'petRename') return;
      const name = e.target.value.trim().slice(0, 20);
      if (!name || name === pet.name) {
        e.target.value = pet.name;
        return;
      }
      pet.name = name;
      // 不整頁重畫，改完名直接點下一個欄位時焦點才不會跑掉
      typing = true;
      Store.save();
      typing = false;
      e.target.value = name;
      view.querySelector('[data-pet="' + pet.id + '"]').innerHTML = face(pet) + esc(name);
      toast('已改名為「' + name + '」。');
    });
    view.addEventListener('keydown', e => {
      if (e.target.id !== 'petRename' || e.isComposing) return;
      if (e.key === 'Escape') e.target.value = current().name; // 放棄修改
      if (e.key === 'Enter' || e.key === 'Escape') e.target.blur();
    });
  }

  return { init, render };
})();
