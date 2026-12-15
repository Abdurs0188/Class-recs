(() => {
  const storageKey = 'mahad-onboarding-tour-v1';

  const mainSteps = [
    {
      selector: '[data-tour="sign-in"]',
      title: 'Sign In Required',
      copy: 'Videos not loading? You have to sign in to Emahad first.'
    },
    {
      selector: '[data-tour="subjects"]',
      title: 'Choose a Subject',
      copy: 'Select your subject here.',
      needsSidebar: true
    },
    {
      selector: '[data-tour="recording-complete"]',
      title: 'Track Your Progress',
      copy: 'Click to mark as completed.',
      needsSidebar: true
    },
    {
      selector: '[data-tour="download-slides"]',
      title: 'Lesson Slides',
      copy: 'Download the presentation slides for this lesson right here.'
    },
    {
      selector: '[data-tour="feedback"]',
      title: 'Share Feedback',
      copy: 'Have a suggestion or spotted an issue? Use the feedback button anytime.'
    },
    {
      selector: '[data-tour="settings"]',
      title: 'Customize Your Experience',
      copy: 'Open Settings to enable many cool features.',
      branch: true
    }
  ];

  const featureSteps = [
    {
      selector: '[data-setting="arabic-ai"]',
      closest: '.setting-row',
      title: 'Arabic AI Study Studio',
      copy: 'Opens the Arabic AI Tutor, Sarf Verb Conjugator, Nahw & I\'rab Reference, and Flashcards drawer.'
    },
    {
      selector: '[data-setting="timer"]',
      closest: '.setting-row',
      title: 'Study Focus Timer',
      copy: 'Shows a 25 / 15 / 5 minute Pomodoro focus timer right in the top bar.'
    },
    {
      selector: '[data-setting="stats"]',
      closest: '.setting-row',
      title: 'Study Stats & Streak',
      copy: 'Displays your daily study streak badge and full analytics & backup dashboard.'
    },
    {
      selector: '[data-setting="filters"]',
      closest: '.setting-row',
      title: 'Advanced Filters & Queues',
      copy: 'Unlocks filter chips, topic grouping, custom study playlists, and sort controls.'
    },
    {
      selector: '[data-setting="sync"]',
      closest: '.setting-row',
      title: 'Sync Status Badge',
      copy: 'Shows when the recording library was last synced with eMahad.'
    },
    {
      selector: '[data-setting="transcript"]',
      closest: '.setting-row',
      title: 'Class Transcriber',
      copy: 'Enables the bilingual English + Arabic class transcriber panel below the video.'
    },
    {
      selector: '[data-setting="feedback"]',
      closest: '.setting-row',
      title: 'Feedback & Shortcuts',
      copy: 'Adds quick Feedback and Keyboard Shortcuts (?) buttons to the top bar.'
    },
    {
      selector: '#settingSlideFormat',
      closest: '.setting-row',
      title: 'Default Slides Download',
      copy: 'Choose whether clicking Slides asks each time, saves as PDF, or downloads an HTML deck.'
    }
  ];

  let active = false;
  let mode = 'main'; // 'main' | 'features'
  let index = 0;
  let ui = null;
  let rafId = 0;

  function isMobile() {
    return window.matchMedia && window.matchMedia('(max-width: 960px)').matches;
  }

  function setSidebarOpen(open) {
    const shell = document.getElementById('appShell');
    if (!shell || !isMobile()) return;
    shell.classList.toggle('sidebar-open', !!open);
  }

  function setSettingsOpen(open) {
    const modal = document.getElementById('settingsModal');
    if (modal) modal.hidden = !open;
  }

  function getSteps() {
    return mode === 'features' ? featureSteps : mainSteps;
  }

  function resolveTarget(step) {
    if (!step) return null;
    const el = document.querySelector(step.selector);
    if (!el) return null;
    return step.closest ? (el.closest(step.closest) || el) : el;
  }

  function isVisible(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function ensureUI() {
    if (ui) return ui;
    const root = document.createElement('div');
    root.className = 'tour-root';
    root.hidden = true;
    root.innerHTML = `
      <div class="tour-backdrop" aria-hidden="true"></div>
      <div class="tour-spotlight" aria-hidden="true"></div>
      <div class="tour-tooltip" role="dialog" aria-modal="true" aria-labelledby="tourTitle">
        <div class="tour-arrow" aria-hidden="true"></div>
        <div class="tour-head">
          <span class="tour-step-badge" id="tourStepBadge">Step 1 of 6</span>
          <button type="button" class="tour-skip-btn" id="tourSkipBtn">Skip</button>
        </div>
        <h3 class="tour-title" id="tourTitle"></h3>
        <p class="tour-copy" id="tourCopy"></p>
        <div class="tour-dots" id="tourDots" aria-hidden="true"></div>
        <div class="tour-actions" id="tourActions"></div>
      </div>
    `;
    document.body.appendChild(root);

    const backdrop = root.querySelector('.tour-backdrop');
    const spotlight = root.querySelector('.tour-spotlight');
    const tooltip = root.querySelector('.tour-tooltip');
    const arrow = root.querySelector('.tour-arrow');
    const badge = root.querySelector('#tourStepBadge');
    const title = root.querySelector('#tourTitle');
    const copy = root.querySelector('#tourCopy');
    const dots = root.querySelector('#tourDots');
    const actions = root.querySelector('#tourActions');
    const skipBtn = root.querySelector('#tourSkipBtn');

    skipBtn.addEventListener('click', () => finish(true));
    ui = { root, backdrop, spotlight, tooltip, arrow, badge, title, copy, dots, actions };
    return ui;
  }

  function getTargetRadius(el, w, h, pad) {
    const maxR = Math.round(Math.min(w, h) / 2);
    try {
      const raw = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
      if (raw > 0) return Math.min(maxR, Math.round(raw + pad));
    } catch (_) {}
    return Math.min(18, maxR);
  }

  function updateCutout(rect, el) {
    const pad = 6;
    const x = Math.max(4, rect.left - pad);
    const y = Math.max(4, rect.top - pad);
    const w = Math.min(window.innerWidth - x - 4, rect.width + pad * 2);
    const h = Math.min(window.innerHeight - y - 4, rect.height + pad * 2);
    const r = getTargetRadius(el, w, h, pad);

    ui.spotlight.style.left = `${x}px`;
    ui.spotlight.style.top = `${y}px`;
    ui.spotlight.style.width = `${w}px`;
    ui.spotlight.style.height = `${h}px`;
    ui.spotlight.style.borderRadius = `${r}px`;

    // rounded cutout path keeps the spotlight target sharp while blurring surroundings
    const x2 = x + w;
    const y2 = y + h;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    ui.backdrop.style.clipPath = `path(evenodd, "M0 0 H${vw} V${vh} H0 Z M${x + r} ${y} H${x2 - r} A${r} ${r} 0 0 1 ${x2} ${y + r} V${y2 - r} A${r} ${r} 0 0 1 ${x2 - r} ${y2} H${x + r} A${r} ${r} 0 0 1 ${x} ${y2 - r} V${y + r} A${r} ${r} 0 0 1 ${x + r} ${y} Z")`;

    return { left: x, top: y, width: w, height: h, right: x2, bottom: y2 };
  }

  function positionTooltip(targetRect) {
    const tt = ui.tooltip;
    const arrow = ui.arrow;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 14;
    const margin = 12;

    tt.style.maxWidth = `${Math.min(340, vw - margin * 2)}px`;
    const ttRect = tt.getBoundingClientRect();

    const spaceBelow = vh - targetRect.bottom - margin;
    const spaceAbove = targetRect.top - margin;
    const spaceRight = vw - targetRect.right - margin;
    const spaceLeft = targetRect.left - margin;

    let side = 'bottom';
    if (spaceBelow >= ttRect.height + gap) side = 'bottom';
    else if (spaceAbove >= ttRect.height + gap) side = 'top';
    else if (spaceRight >= ttRect.width + gap && vw > 640) side = 'right';
    else if (spaceLeft >= ttRect.width + gap && vw > 640) side = 'left';
    else side = spaceBelow >= spaceAbove ? 'bottom' : 'top';

    let left = 0;
    let top = 0;
    const targetCx = targetRect.left + targetRect.width / 2;
    const targetCy = targetRect.top + targetRect.height / 2;

    if (side === 'bottom') {
      top = Math.min(vh - ttRect.height - margin, targetRect.bottom + gap);
      left = Math.max(margin, Math.min(vw - ttRect.width - margin, targetCx - ttRect.width / 2));
    } else if (side === 'top') {
      top = Math.max(margin, targetRect.top - ttRect.height - gap);
      left = Math.max(margin, Math.min(vw - ttRect.width - margin, targetCx - ttRect.width / 2));
    } else if (side === 'right') {
      left = Math.min(vw - ttRect.width - margin, targetRect.right + gap);
      top = Math.max(margin, Math.min(vh - ttRect.height - margin, targetCy - ttRect.height / 2));
    } else {
      left = Math.max(margin, targetRect.left - ttRect.width - gap);
      top = Math.max(margin, Math.min(vh - ttRect.height - margin, targetCy - ttRect.height / 2));
    }

    tt.style.left = `${Math.round(left)}px`;
    tt.style.top = `${Math.round(top)}px`;
    tt.dataset.side = side;

    if (side === 'bottom' || side === 'top') {
      const arrowX = Math.max(20, Math.min(ttRect.width - 20, targetCx - left));
      arrow.style.left = `${Math.round(arrowX)}px`;
      arrow.style.top = '';
    } else {
      const arrowY = Math.max(20, Math.min(ttRect.height - 20, targetCy - top));
      arrow.style.top = `${Math.round(arrowY)}px`;
      arrow.style.left = '';
    }
  }

  function renderStep() {
    if (!active) return;
    const steps = getSteps();
    if (index < 0) index = 0;
    if (index >= steps.length) {
      finish(true);
      return;
    }

    const step = steps[index];
    if (mode === 'main') {
      setSettingsOpen(false);
      setSidebarOpen(!!step.needsSidebar);
    } else {
      setSettingsOpen(true);
    }

    // wait a tick if mobile sidebar or settings modal just opened
    requestAnimationFrame(() => {
      const target = resolveTarget(step);
      if (!target || !isVisible(target)) {
        // gracefully skip missing dynamic targets (e.g. empty recording list)
        if (index < steps.length - 1) {
          index++;
          renderStep();
        } else {
          finish(true);
        }
        return;
      }

      target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });

      setTimeout(() => {
        if (!active) return;
        const rect = target.getBoundingClientRect();
        const cutRect = updateCutout(rect, target);

        ui.badge.textContent = mode === 'features'
          ? `Feature ${index + 1} of ${steps.length}`
          : `Step ${index + 1} of ${steps.length}`;
        ui.title.textContent = step.title;
        ui.copy.textContent = step.copy;

        ui.dots.innerHTML = steps.map((_, i) =>
          `<span class="tour-dot${i === index ? ' active' : ''}"></span>`
        ).join('');

        ui.actions.innerHTML = '';
        if (step.branch) {
          const backBtn = document.createElement('button');
          backBtn.type = 'button';
          backBtn.className = 'tour-btn subtle';
          backBtn.textContent = 'Back';
          backBtn.addEventListener('click', prev);

          const selfBtn = document.createElement('button');
          selfBtn.type = 'button';
          selfBtn.className = 'tour-btn subtle';
          selfBtn.textContent = "I'll figure it out myself";
          selfBtn.addEventListener('click', () => finish(true));

          const explainBtn = document.createElement('button');
          explainBtn.type = 'button';
          explainBtn.className = 'tour-btn primary';
          explainBtn.textContent = 'Explain each feature';
          explainBtn.addEventListener('click', () => {
            mode = 'features';
            index = 0;
            renderStep();
          });

          ui.actions.append(backBtn, selfBtn, explainBtn);
        } else {
          if (index > 0 || mode === 'features') {
            const backBtn = document.createElement('button');
            backBtn.type = 'button';
            backBtn.className = 'tour-btn subtle';
            backBtn.textContent = 'Back';
            backBtn.addEventListener('click', prev);
            ui.actions.appendChild(backBtn);
          }

          const nextBtn = document.createElement('button');
          nextBtn.type = 'button';
          nextBtn.className = 'tour-btn primary';
          const isLastFeature = mode === 'features' && index === steps.length - 1;
          nextBtn.textContent = isLastFeature ? 'Finish' : 'Next';
          nextBtn.addEventListener('click', next);
          ui.actions.appendChild(nextBtn);
        }

        positionTooltip(cutRect);
        ui.root.classList.add('is-open');
      }, 180);
    });
  }

  function reposition() {
    if (!active || !ui) return;
    const step = getSteps()[index];
    const target = resolveTarget(step);
    if (!target || !isVisible(target)) return;
    const cutRect = updateCutout(target.getBoundingClientRect(), target);
    positionTooltip(cutRect);
  }

  function scheduleReposition() {
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(reposition);
  }

  function next() {
    const steps = getSteps();
    if (index < steps.length - 1) {
      index++;
      renderStep();
    } else {
      finish(true);
    }
  }

  function prev() {
    if (mode === 'features' && index === 0) {
      mode = 'main';
      index = mainSteps.length - 1;
      setSettingsOpen(false);
      renderStep();
      return;
    }
    if (index > 0) {
      index--;
      renderStep();
    }
  }

  function finish(saveSeen) {
    active = false;
    setSettingsOpen(false);
    setSidebarOpen(false);
    if (ui) {
      ui.root.classList.remove('is-open');
      setTimeout(() => {
        if (!active && ui) ui.root.hidden = true;
      }, 240);
    }
    if (saveSeen) {
      try { localStorage.setItem(storageKey, 'done'); } catch (_) {}
    }
  }

  function start() {
    ensureUI();
    mode = 'main';
    index = 0;
    active = true;
    ui.root.hidden = false;
    setSettingsOpen(false);
    renderStep();
  }

  document.addEventListener('keydown', e => {
    if (!active) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      finish(true);
    } else if (e.key === 'ArrowRight') {
      const step = getSteps()[index];
      if (!step?.branch) {
        e.preventDefault();
        next();
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      prev();
    }
  });

  window.addEventListener('resize', scheduleReposition, { passive: true });
  window.addEventListener('scroll', scheduleReposition, { passive: true });

  document.getElementById('takeTourBtn')?.addEventListener('click', () => {
    setSettingsOpen(false);
    start();
  });

  window.MAHAD_TOUR = { start, finish };

  let seen = false;
  try { seen = localStorage.getItem(storageKey) === 'done'; } catch (_) {}
  if (!seen) {
    setTimeout(start, 600);
  }
})();
