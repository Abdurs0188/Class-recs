(() => {
  const wraps = new WeakMap();
  let openMenu = null;
  let openWrap = null;
  let openSelect = null;

  function closeCurrent() {
    if (openMenu) {
      openMenu.hidden = true;
      openMenu.remove();
    }
    if (openWrap) {
      const btn = openWrap.querySelector('.glass-select-btn');
      if (btn) btn.setAttribute('aria-expanded', 'false');
      openWrap.classList.remove('is-open');
    }
    openMenu = null;
    openWrap = null;
    openSelect = null;
  }

  function positionSlider(menu, targetOpt, animate = true) {
    const slider = menu.querySelector('.glass-select-slider');
    if (!slider || !targetOpt) return;
    if (!animate) slider.style.transition = 'none';
    slider.style.height = `${targetOpt.offsetHeight}px`;
    slider.style.transform = `translateY(${targetOpt.offsetTop - 5}px)`;
    slider.style.opacity = '1';
    if (!animate) {
      slider.getBoundingClientRect();
      slider.style.transition = '';
    }
  }

  function positionMenu(btn, menu) {
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const minW = Math.max(rect.width, 160);
    const maxW = Math.min(340, vw - 24);
    const width = Math.min(maxW, Math.max(minW, rect.width));

    menu.style.width = `${Math.round(width)}px`;
    const menuH = Math.min(260, menu.scrollHeight || 200);
    const spaceBelow = vh - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const openUp = spaceBelow < menuH && spaceAbove > spaceBelow;

    const left = Math.max(12, Math.min(vw - width - 12, rect.left));
    const top = openUp
      ? Math.max(12, rect.top - menuH - 6)
      : Math.min(vh - menuH - 12, rect.bottom + 6);

    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
  }

  function syncButton(select) {
    const wrap = wraps.get(select);
    if (!wrap) return;
    const label = wrap.querySelector('.glass-select-label');
    const opt = select.options[select.selectedIndex];
    if (label) label.textContent = opt ? opt.textContent : '';
  }

  function openFor(select) {
    const wrap = wraps.get(select);
    if (!wrap) return;
    const btn = wrap.querySelector('.glass-select-btn');
    if (openSelect === select) {
      closeCurrent();
      return;
    }
    closeCurrent();

    const menu = document.createElement('div');
    menu.className = 'glass-select-menu';
    menu.setAttribute('role', 'listbox');

    const slider = document.createElement('div');
    slider.className = 'glass-select-slider';
    slider.setAttribute('aria-hidden', 'true');
    menu.appendChild(slider);

    let activeOptBtn = null;
    Array.from(select.options).forEach((opt, idx) => {
      const item = document.createElement('button');
      item.type = 'button';
      const isSelected = idx === select.selectedIndex;
      item.className = 'glass-select-option' + (isSelected ? ' active' : '');
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      item.dataset.value = opt.value;
      item.innerHTML = `<span class="glass-select-opt-text"></span>${isSelected ? '<span class="glass-select-check">✓</span>' : ''}`;
      item.querySelector('.glass-select-opt-text').textContent = opt.textContent;

      item.addEventListener('mouseenter', () => positionSlider(menu, item, true));
      item.addEventListener('focus', () => positionSlider(menu, item, true));
      item.addEventListener('click', e => {
        e.stopPropagation();
        select.value = opt.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        syncButton(select);
        closeCurrent();
      });

      if (isSelected) activeOptBtn = item;
      menu.appendChild(item);
    });

    menu.addEventListener('mouseleave', () => {
      if (activeOptBtn) positionSlider(menu, activeOptBtn, true);
    });

    document.body.appendChild(menu);
    btn.setAttribute('aria-expanded', 'true');
    wrap.classList.add('is-open');
    positionMenu(btn, menu);

    openMenu = menu;
    openWrap = wrap;
    openSelect = select;

    requestAnimationFrame(() => {
      const target = activeOptBtn || menu.querySelector('.glass-select-option');
      if (target) positionSlider(menu, target, false);
    });
  }

  function enhance(select) {
    if (!select || wraps.has(select) || select.classList.contains('term-select-native')) return;

    const wrap = document.createElement('div');
    wrap.className = 'glass-select-wrap';
    if (select.classList.contains('setting-select')) wrap.classList.add('is-setting-select');

    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    select.classList.add('glass-select-native');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'glass-select-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '<span class="glass-select-label"></span><span class="glass-select-chevron" aria-hidden="true">⌄</span>';
    wrap.appendChild(btn);

    wraps.set(select, wrap);
    syncButton(select);

    btn.addEventListener('click', e => {
      e.stopPropagation();
      openFor(select);
    });

    select.addEventListener('change', () => syncButton(select));

    const mo = new MutationObserver(() => syncButton(select));
    mo.observe(select, { childList: true, subtree: true, characterData: true, attributes: true });
  }

  // keep button label synced if code sets select.value programmatically
  const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  if (desc && desc.set) {
    Object.defineProperty(HTMLSelectElement.prototype, 'value', {
      get() { return desc.get.call(this); },
      set(v) {
        desc.set.call(this, v);
        syncButton(this);
      }
    });
  }

  document.addEventListener('click', e => {
    if (openMenu && !openMenu.contains(e.target) && !openWrap?.contains(e.target)) {
      closeCurrent();
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && openMenu) closeCurrent();
  });
  window.addEventListener('resize', () => {
    if (openMenu && openWrap) {
      const btn = openWrap.querySelector('.glass-select-btn');
      if (btn) positionMenu(btn, openMenu);
    }
  }, { passive: true });

  document.querySelectorAll('select').forEach(enhance);
})();
