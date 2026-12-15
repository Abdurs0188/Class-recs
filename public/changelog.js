(() => {
  const seenKey = 'mahad-changelog-seen-v1';
  const latestVersion = '2.4';
  const entries = [
    {
      version: 'v2.4',
      date: 'Dec 2026',
      title: 'Spotlight Tour, Slide Downloads & Glass Polish',
      items: [
        'Added interactive Apple Liquid Glass onboarding tour (replayable in Settings).',
        'Added ⬇ Slides button to download class slides as PDF or standalone HTML.',
        'Sign In button now opens the eMahad Campus login popup directly.',
        'Upgraded all dropdowns, circular Settings pill, and Arabic AI Study Studio to full Liquid Glass.',
        'Enabled Study Stats & Streak by default.'
      ]
    },
    {
      version: 'v2.3',
      date: 'Dec 2026',
      title: 'Apple Liquid Glass Redesign & Feedback',
      items: [
        'Redesigned Dark Blue Glass & Light Frosted Glass themes with macOS-style backdrop.',
        'Added animated 2x2 subject pills, vertical sidebar slider, and light-blue cursor hue.',
        'Added always-visible footer Send Feedback button with no-login submission.'
      ]
    },
    {
      version: 'v2.2',
      date: 'Nov 2026',
      title: 'Arabic AI Study Studio & Bilingual Transcriber',
      items: [
        'Added free Arabic AI Tutor, Sarf Verb Conjugator, Nahw & I\'rab reference, and Flashcards.',
        'Added bilingual English + Arabic class transcriber and weekly eMahad auto-sync.'
      ]
    }
  ];

  function ensureModal() {
    let modal = document.getElementById('changelogModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'changelogModal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'changelogTitle');
    modal.hidden = true;
    modal.innerHTML = `
      <div class="modal-card compact glass-card changelog-modal-card">
        <div class="modal-header">
          <h2 id="changelogTitle">📜 What's New</h2>
          <button type="button" class="icon-button" data-close-modal="changelogModal" aria-label="Close">✕</button>
        </div>
        <div class="modal-body changelog-list">
          ${entries.map((e, i) => `
            <article class="changelog-entry${i === 0 ? ' is-latest' : ''}">
              <div class="changelog-entry-head">
                <span class="changelog-ver">${e.version}</span>
                <span class="changelog-date">${e.date}</span>
              </div>
              <h3 class="changelog-entry-title">${e.title}</h3>
              <ul class="changelog-items">
                ${e.items.map(it => `<li>${it}</li>`).join('')}
              </ul>
            </article>
          `).join('')}
        </div>
        <div class="modal-footer">
          <button type="button" class="nav-button primary" data-close-modal="changelogModal">Got it</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.querySelectorAll('[data-close-modal="changelogModal"]').forEach(b => {
      b.addEventListener('click', () => { modal.hidden = true; });
    });
    modal.addEventListener('click', e => {
      if (e.target === modal) modal.hidden = true;
    });
    return modal;
  }

  function markSeen() {
    try { localStorage.setItem(seenKey, latestVersion); } catch (_) {}
    document.querySelectorAll('.changelog-dot').forEach(d => { d.hidden = true; });
    document.getElementById('updateBannerToast')?.remove();
  }

  function openChangelog() {
    const settingsModal = document.getElementById('settingsModal');
    if (settingsModal) settingsModal.hidden = true;
    const modal = ensureModal();
    modal.hidden = false;
    markSeen();
  }

  function showUpdateBanner() {
    if (document.getElementById('updateBannerToast')) return;
    const banner = document.createElement('div');
    banner.id = 'updateBannerToast';
    banner.className = 'update-banner-toast';
    banner.innerHTML = `
      <span>✨ <strong>New update (${entries[0].version})</strong>: ${entries[0].title}</span>
      <button type="button" class="update-banner-btn" id="updateBannerViewBtn">What's New</button>
      <button type="button" class="update-banner-close" aria-label="Dismiss">✕</button>
    `;
    document.body.appendChild(banner);
    banner.querySelector('#updateBannerViewBtn').addEventListener('click', openChangelog);
    banner.querySelector('.update-banner-close').addEventListener('click', markSeen);
  }

  document.getElementById('openChangelogBtn')?.addEventListener('click', openChangelog);
  window.MAHAD_CHANGELOG = { open: openChangelog, version: latestVersion };

  let seen = null;
  try { seen = localStorage.getItem(seenKey); } catch (_) {}
  if (seen !== latestVersion) {
    document.querySelectorAll('.changelog-dot').forEach(d => { d.hidden = false; });
    // wait so we don't overlap the initial onboarding tour on very first visit
    const tourDone = (() => { try { return localStorage.getItem('mahad-onboarding-tour-v1') === 'done'; } catch (_) { return false; } })();
    setTimeout(showUpdateBanner, tourDone ? 900 : 3500);
  }
})();
