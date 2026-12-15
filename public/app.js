(() => {
  const data = window.MAHAD_LIBRARY;
  if (!data || !Array.isArray(data.videos)) {
    document.getElementById('lessonTitle').textContent = 'Video data could not be loaded';
    return;
  }

  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));

  const storeKeys = {
    completed: 'mahad-course-player-progress-v1',
    notes: 'mahad-notes-v1',
    bookmarks: 'mahad-bookmarks-v1',
    meta: 'mahad-meta-v1',
    customVideos: 'mahad-custom-videos-v1',
    playlists: 'mahad-playlists-v1',
    recent: 'mahad-recent-v1'
  };

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }
  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {}
  }

  let completed = readJSON(storeKeys.completed, {}) || {};
  let notes = readJSON(storeKeys.notes, {}) || {};
  let bookmarks = readJSON(storeKeys.bookmarks, {}) || {};
  let meta = readJSON(storeKeys.meta, { lastId: null, streak: 0, lastStudyDate: null, emahadSignedIn: false, theater: false }) || {};
  let customVideos = readJSON(storeKeys.customVideos, []) || [];
  let playlists = readJSON(storeKeys.playlists, [
    { id: 'pl-revision', name: 'Focus Queue / Revision', items: [] }
  ]);
  if (!Array.isArray(playlists) || !playlists.length) {
    playlists = [{ id: 'pl-revision', name: 'Focus Queue / Revision', items: [] }];
  }
  let recentIds = readJSON(storeKeys.recent, []) || [];

  let sortAsc = true;
  let activeFilter = 'all';
  let activeGroupMode = 'date'; // 'date' | 'topic' | 'playlists'
  let activePlaylistId = playlists[0].id;
  let searchTerm = '';
  let searchAllSubjects = false;
  let videos = [];
  let categories = [];
  let selectedId = null;
  let activeCategory = 'Lugha Class';
  let lessonStartedAt = Date.now();

  function rebuildCatalog() {
    const merged = [...data.videos, ...customVideos];
    merged.sort((a, b) => {
      const dateA = Date.parse(a.date || '') || 0;
      const dateB = Date.parse(b.date || '') || 0;
      const cmp = dateA - dateB || String(a.id).localeCompare(String(b.id), undefined, { numeric: true });
      return sortAsc ? cmp : -cmp;
    });
    videos = merged;
    const baseCats = Array.isArray(data.courses) && data.courses.length ? [...data.courses] : [];
    const extraCats = [...new Set(videos.map(v => v.category || 'Uncategorized').filter(c => !baseCats.includes(c)))];
    categories = [...baseCats, ...extraCats];
  }

  rebuildCatalog();
  const urlLessonParam = new URLSearchParams(window.location.search).get('lesson');
  selectedId = (urlLessonParam && videos.some(v => String(v.id) === String(urlLessonParam)))
    ? urlLessonParam
    : ((meta.lastId && videos.some(v => String(v.id) === String(meta.lastId)))
      ? meta.lastId
      : videos[0]?.id);
  activeCategory = (videos.find(v => String(v.id) === String(selectedId))?.category) || categories[0] || 'Uncategorized';

  function updateLastSyncedBadge() {
    let syncDateObj = null;
    if (data.lastSyncedAt) {
      const parsed = Date.parse(data.lastSyncedAt);
      if (!Number.isNaN(parsed)) syncDateObj = new Date(parsed);
    }
    if (!syncDateObj) {
      let latestMs = 0;
      for (const v of videos) {
        const ms = Date.parse(v.date || '');
        if (!Number.isNaN(ms) && ms > latestMs) latestMs = ms;
      }
      if (latestMs) syncDateObj = new Date(latestMs);
    }
    const label = syncDateObj
      ? `Last synced: ${syncDateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
      : 'Last synced: —';
    if ($('catalogRangeNote')) $('catalogRangeNote').textContent = label;
    if ($('topbarSyncText')) $('topbarSyncText').textContent = label;
  }
  updateLastSyncedBadge();

  const countCompleted = list => list.filter(v => completed[v.id]).length;

  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
  }

  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function touchStudyStreak() {
    const today = todayKey();
    if (meta.lastStudyDate === today) return;
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
    meta.streak = (meta.lastStudyDate === yKey) ? (meta.streak || 0) + 1 : 1;
    meta.lastStudyDate = today;
    writeJSON(storeKeys.meta, meta);
    updateProgress();
  }

  function updateProgress() {
    const done = countCompleted(videos);
    const total = videos.length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    $('overallPercent').textContent = pct + '%';
    $('overallBar').style.width = pct + '%';
    $('completedCount').textContent = `${done} of ${total} done`;
    $('videoCount').textContent = String(total);
    $('streakBadge').textContent = `🔥 ${meta.streak || 0}d`;
  }

  // topic classifier for "Topics" grouping mode
  function inferTopicModule(video) {
    const text = `${video.title || ''} ${video.description || ''}`;
    const lessonNum = text.match(/lesson\s*(\d+)/i);
    if (lessonNum) return `Lesson ${lessonNum[1]}`;
    if (/اَلدَّرْسُ/.test(video.title || '')) return 'Madinah Arabic Lessons';
    if (/exercise|drill|practice/i.test(text)) return 'Exercises & Practice';
    if (/revision|review|mid-?term|assessment|exam|quiz/i.test(text)) return 'Revision & Assessments';
    if (/jumlah|i'rab|huroof|masdar|voice|ma'loom|majhool/i.test(text)) return 'Core Grammar Modules';
    const d = Date.parse(video.date || '');
    if (!Number.isNaN(d)) {
      return new Date(d).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    }
    return 'General Sessions';
  }

  function getActivePlaylist() {
    return playlists.find(p => p.id === activePlaylistId) || playlists[0];
  }

  function matchesFilters(v) {
    if (activeGroupMode !== 'playlists' && !searchAllSubjects && (v.category || 'Uncategorized') !== activeCategory) {
      return false;
    }
    if (activeFilter === 'unwatched' && completed[v.id]) return false;
    if (activeFilter === 'completed' && !completed[v.id]) return false;
    if (activeFilter === 'bookmarked' && !bookmarks[v.id]) return false;
    if (activeFilter === 'notes' && !(notes[v.id] && notes[v.id].trim())) return false;
    if (activeFilter === 'recent' && !recentIds.includes(String(v.id))) return false;
    if (searchTerm) {
      const hay = `${v.title || ''} ${v.description || ''} ${v.date || ''} ${v.category || ''} ${notes[v.id] || ''}`.toLowerCase();
      if (!hay.includes(searchTerm)) return false;
    }
    return true;
  }

  function getVisibleList() {
    if (activeGroupMode === 'playlists') {
      const pl = getActivePlaylist();
      const ids = (pl?.items || []).map(String);
      const list = ids
        .map(id => videos.find(v => String(v.id) === id))
        .filter(Boolean)
        .filter(matchesFilters);
      return list;
    }
    let list = videos.filter(matchesFilters);
    if (activeFilter === 'recent') {
      list.sort((a, b) => recentIds.indexOf(String(a.id)) - recentIds.indexOf(String(b.id)));
    }
    return list;
  }

  let lastSubjectSlider = null;
  let lastListSlider = null;

  function positionSubjectSlider() {
    const tabs = $('subjectTabs');
    if (!tabs) return;
    const slider = tabs.querySelector('.subject-slider');
    const activeBtn = tabs.querySelector('.subject-tab.active');
    if (!slider || !activeBtn) {
      if (slider) slider.style.opacity = '0';
      return;
    }
    slider.style.opacity = '1';
    slider.style.width = `${activeBtn.offsetWidth}px`;
    slider.style.height = `${activeBtn.offsetHeight}px`;
    slider.style.transform = `translate3d(${activeBtn.offsetLeft}px, ${activeBtn.offsetTop}px, 0)`;
  }

  function positionListSlider(animate = true) {
    const host = $('courseList');
    if (!host) return;
    const slider = host.querySelector('.list-slider');
    const activeBtn = host.querySelector('.video-item.active');
    if (!slider || !activeBtn) {
      if (slider) slider.style.opacity = '0';
      return;
    }
    const nextTop = activeBtn.offsetTop;
    const nextHeight = activeBtn.offsetHeight;
    const sameContext = lastListSlider &&
      lastListSlider.category === activeCategory &&
      lastListSlider.groupMode === activeGroupMode;

    if (animate && sameContext && (lastListSlider.top !== nextTop || lastListSlider.height !== nextHeight)) {
      const distance = Math.abs(nextTop - lastListSlider.top);
      const durationMs = Math.min(620, Math.max(240, Math.round(220 + distance * 0.45)));
      slider.style.transition = 'none';
      slider.style.opacity = '1';
      slider.style.height = `${lastListSlider.height}px`;
      slider.style.transform = `translate3d(0, ${lastListSlider.top}px, 0)`;
      void slider.offsetHeight;
      slider.style.transition = `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1), height ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease`;
      requestAnimationFrame(() => {
        slider.style.height = `${nextHeight}px`;
        slider.style.transform = `translate3d(0, ${nextTop}px, 0)`;
      });
    } else {
      slider.style.transition = 'none';
      slider.style.opacity = '1';
      slider.style.height = `${nextHeight}px`;
      slider.style.transform = `translate3d(0, ${nextTop}px, 0)`;
      void slider.offsetHeight;
      slider.style.transition = '';
    }
    lastListSlider = { top: nextTop, height: nextHeight, category: activeCategory, groupMode: activeGroupMode };
  }

  function syncSidebarHeight() {
    const sidebar = $('sidebar');
    const notesPanel = document.querySelector('.notes-panel');
    const shell = $('appShell');
    if (!sidebar || !notesPanel) return;
    if (window.innerWidth <= 860 || shell?.classList.contains('theater')) {
      sidebar.style.height = '';
      return;
    }
    const sidebarTop = sidebar.getBoundingClientRect().top + window.scrollY;
    const notesBottom = notesPanel.getBoundingClientRect().bottom + window.scrollY;
    const target = Math.max(420, Math.round(notesBottom - sidebarTop));
    sidebar.style.height = `${target}px`;
  }

  window.addEventListener('resize', () => {
    positionSubjectSlider();
    positionListSlider(false);
    syncSidebarHeight();
  });

  function renderTabs() {
    const tabs = $('subjectTabs');
    const existingBtns = tabs.querySelectorAll('.subject-tab');
    if (existingBtns.length === categories.length && tabs.querySelector('.subject-slider')) {
      existingBtns.forEach((btn, idx) => {
        const category = categories[idx];
        const isActive = category === activeCategory && activeGroupMode !== 'playlists';
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', String(isActive));
      });
      requestAnimationFrame(positionSubjectSlider);
      return;
    }
    tabs.innerHTML = '<span class="subject-slider" aria-hidden="true"></span>';
    categories.forEach(category => {
      const list = videos.filter(v => (v.category || 'Uncategorized') === category);
      const done = countCompleted(list);
      const pct = list.length ? Math.round((done / list.length) * 100) : 0;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'subject-tab' + (category === activeCategory && activeGroupMode !== 'playlists' ? ' active' : '');
      button.setAttribute('aria-pressed', String(category === activeCategory));
      button.innerHTML = `
        <div class="subject-tab-top">
          <span class="subject-tab-name">${esc(category.replace(/\s+Class$/i, ''))}</span>
          <span class="subject-tab-count">${done}/${list.length}</span>
        </div>
        <div class="subject-mini-bar"><div class="subject-mini-fill" style="width:${pct}%"></div></div>
      `;
      button.title = `${category}: ${done} of ${list.length} completed (${pct}%)`;
      button.addEventListener('click', () => {
        activeCategory = category;
        if (activeGroupMode === 'playlists') setGroupMode('date');
        if (searchAllSubjects) {
          searchAllSubjects = false;
          $('searchAllSubjects').checked = false;
        }
        renderList();
        const firstVisible = getVisibleList()[0];
        if (firstVisible && String(firstVisible.id) !== String(selectedId)) {
          selectVideo(firstVisible.id);
        }
      });
      tabs.appendChild(button);
    });
    requestAnimationFrame(positionSubjectSlider);
  }

  function renderPlaylistBar() {
    const bar = $('playlistBar');
    bar.hidden = activeGroupMode !== 'playlists';
    const sel = $('playlistSelect');
    sel.innerHTML = playlists.map(p => `<option value="${esc(p.id)}" ${p.id === activePlaylistId ? 'selected' : ''}>${esc(p.name)} (${p.items.length})</option>`).join('');
  }

  function createVideoRow(video) {
    const btn = document.createElement('button');
    const isCompleted = !!completed[video.id];
    const isBookmarked = !!bookmarks[video.id];
    const hasNote = !!(notes[video.id] && notes[video.id].trim());
    const isRecent = recentIds.slice(0, 5).includes(String(video.id));
    btn.className = 'video-item' + (String(video.id) === String(selectedId) ? ' active' : '') + (isCompleted ? ' completed' : '');
    btn.type = 'button';
    btn.dataset.id = video.id;

    const dateLabel = video.date || video.title || 'Undated recording';
    const subText = (video.title && video.title !== video.category && video.title !== dateLabel)
      ? video.title
      : ((searchAllSubjects || activeGroupMode === 'playlists') ? video.category : (video.durationMinutes ? `${video.durationMinutes} min` : ''));

    const badges = [
      isRecent ? '<span class="badge-recent" title="Recently watched">●</span>' : '',
      isBookmarked ? '<span class="badge-star" title="Bookmarked">★</span>' : '',
      hasNote ? '<span class="badge-note" title="Has notes">✎</span>' : '',
      video.durationMinutes ? `<span>${video.durationMinutes}m</span>` : ''
    ].filter(Boolean).join('');

    btn.innerHTML = `
      <span class="item-state">${isCompleted ? '✓' : ''}</span>
      <span class="item-body">
        <span class="item-title">${esc(dateLabel)}</span>
        ${subText ? `<span class="item-sub">${esc(subText)}</span>` : ''}
      </span>
      <span class="item-badges">${badges}</span>
    `;
    const stateEl = btn.querySelector('.item-state');
    if (stateEl) {
      stateEl.setAttribute('data-tour', 'recording-complete');
      stateEl.setAttribute('aria-label', isCompleted ? 'Mark as unwatched' : 'Mark as completed');
      stateEl.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = !completed[video.id];
        if (next) {
          completed[video.id] = true;
          touchStudyStreak();
          showToast('Marked completed ✓');
        } else {
          delete completed[video.id];
        }
        writeJSON(storeKeys.completed, completed);
        if (String(selectedId) === String(video.id)) {
          $('completeCheckbox').checked = next;
        }
        renderList();
      });
    }
    btn.addEventListener('click', () => selectVideo(video.id));
    return btn;
  }

  function renderList() {
    const host = $('courseList');
    host.innerHTML = '<span class="list-slider" aria-hidden="true"></span>';
    const items = getVisibleList();
    renderPlaylistBar();

    $('listSectionTitle').textContent = activeGroupMode === 'playlists'
      ? (getActivePlaylist()?.name || 'QUEUE').toUpperCase()
      : (activeGroupMode === 'topic' ? 'BY TOPIC' : 'RECORDINGS');
    $('recordingsHint').textContent = `${items.length} shown`;

    if (!items.length) {
      host.innerHTML = activeGroupMode === 'playlists'
        ? '<div class="empty-list">This study queue is empty. Click <strong>+ Queue</strong> on any lesson to add recordings here.</div>'
        : '<div class="empty-list">No recordings match your current filter or search.</div>';
    } else if (activeGroupMode === 'topic') {
      const groups = new Map();
      items.forEach(v => {
        const g = inferTopicModule(v);
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g).push(v);
      });
      groups.forEach((groupItems, groupName) => {
        const hdr = document.createElement('div');
        hdr.className = 'group-header';
        hdr.innerHTML = `<span>${esc(groupName)}</span><span>${countCompleted(groupItems)}/${groupItems.length}</span>`;
        host.appendChild(hdr);
        groupItems.forEach(v => host.appendChild(createVideoRow(v)));
      });
    } else {
      items.forEach(v => host.appendChild(createVideoRow(v)));
    }

    renderTabs();
    updateProgress();
    positionListSlider(true);
    syncSidebarHeight();
  }

  function updateBookmarkUI(id) {
    const isSaved = !!bookmarks[id];
    const btn = $('bookmarkBtn');
    btn.classList.toggle('bookmarked', isSaved);
    btn.setAttribute('aria-pressed', String(isSaved));
    $('bookmarkIcon').textContent = isSaved ? '★' : '☆';
    $('bookmarkLabel').textContent = isSaved ? 'Saved' : 'Save';
  }

  function getNavList() {
    const visible = getVisibleList();
    if (visible.some(v => String(v.id) === String(selectedId))) return visible;
    return videos;
  }

  function selectVideo(id) {
    const video = videos.find(v => String(v.id) === String(id));
    if (!video) return;
    selectedId = video.id;
    lessonStartedAt = Date.now();
    if (activeGroupMode !== 'playlists') {
      activeCategory = video.category || 'Uncategorized';
    }

    // Track recently watched
    const wasRecent = recentIds.includes(String(video.id));
    recentIds = [String(video.id), ...recentIds.filter(x => x !== String(video.id))].slice(0, 20);
    writeJSON(storeKeys.recent, recentIds);

    meta.lastId = video.id;
    writeJSON(storeKeys.meta, meta);

    $('lessonTitle').textContent = video.title || 'Untitled video';
    document.title = `${video.title || video.category || 'Lesson'} — في سبيل الله`;
    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('lesson', String(video.id));
      window.history.replaceState({}, '', nextUrl.toString());
    } catch (_) {}
    $('lessonCategory').textContent = (video.category || 'Uncategorized').toUpperCase();
    $('crumbCategory').textContent = video.category || 'Uncategorized';
    const details = [video.date, video.durationMinutes ? `${video.durationMinutes} min` : null].filter(Boolean);
    $('lessonMeta').textContent = details.join('  •  ');
    $('lessonDescription').textContent = video.description || '';
    $('recentBadge').hidden = !wasRecent;
    $('playerFooterTitle').textContent = video.title || video.category || 'Selected lesson';
    $('externalLink').href = video.url;
    $('placeholderLink').href = video.url;

    const frame = $('videoFrame');
    frame.src = video.url;
    frame.style.display = 'block';
    $('playerPlaceholder').hidden = true;

    $('completeCheckbox').checked = !!completed[video.id];
    updateBookmarkUI(video.id);

    $('lessonNotesInput').value = notes[video.id] || '';
    $('notesStatus').textContent = notes[video.id] ? 'Saved on this device' : 'Auto-saved locally';

    const navList = getNavList();
    const index = navList.findIndex(v => String(v.id) === String(selectedId));
    $('lessonPosition').textContent = `Recording ${index + 1} of ${navList.length}`;
    $('prevBtn').disabled = index <= 0;
    $('nextBtn').disabled = index < 0 || index >= navList.length - 1;

    renderList();
    const active = document.querySelector('.video-item.active');
    if (active) active.scrollIntoView({ block: 'nearest' });
    closeMobileSidebar();

    window.dispatchEvent(new CustomEvent('mahad:lesson-change', { detail: { video, note: notes[video.id] || '' } }));
  }

  function markCompleted(value) {
    if (value) {
      completed[selectedId] = true;
      touchStudyStreak();
      showToast('Marked completed ✓');
    } else {
      delete completed[selectedId];
    }
    writeJSON(storeKeys.completed, completed);
    renderList();
    $('completeCheckbox').checked = !!completed[selectedId];
  }

  function toggleBookmark() {
    if (!selectedId) return;
    if (bookmarks[selectedId]) {
      delete bookmarks[selectedId];
      showToast('Removed from saved');
    } else {
      bookmarks[selectedId] = true;
      showToast('Saved to bookmarks ★');
    }
    writeJSON(storeKeys.bookmarks, bookmarks);
    updateBookmarkUI(selectedId);
    renderList();
  }

  function move(delta) {
    const navList = getNavList();
    const idx = navList.findIndex(v => String(v.id) === String(selectedId));
    const next = idx + delta;
    if (next >= 0 && next < navList.length) selectVideo(navList[next].id);
  }

  function setGroupMode(mode) {
    activeGroupMode = mode;
    document.querySelectorAll('[data-group]').forEach(b => {
      b.classList.toggle('active', b.dataset.group === mode);
    });
    renderList();
  }

  document.querySelectorAll('[data-group]').forEach(btn => {
    btn.addEventListener('click', () => setGroupMode(btn.dataset.group));
  });

  // custom playlists / study queues
  $('playlistSelect')?.addEventListener('change', e => {
    activePlaylistId = e.target.value;
    renderList();
  });

  $('newPlaylistBtn')?.addEventListener('click', () => {
    openPlaylistModal();
    setTimeout(() => $('newPlaylistNameInput')?.focus(), 60);
  });

  $('deletePlaylistBtn')?.addEventListener('click', () => {
    if (playlists.length <= 1) {
      showToast('Keep at least one study queue.');
      return;
    }
    playlists = playlists.filter(p => p.id !== activePlaylistId);
    activePlaylistId = playlists[0].id;
    writeJSON(storeKeys.playlists, playlists);
    renderList();
    showToast('Study queue deleted');
  });

  function openPlaylistModal() {
    const vid = videos.find(v => String(v.id) === String(selectedId));
    $('playlistTargetLesson').textContent = vid ? `Add "${vid.title}" (${vid.date || vid.category}) to queues:` : 'Manage your study queues:';
    const host = $('playlistCheckList');
    host.innerHTML = '';
    playlists.forEach(pl => {
      const checked = pl.items.map(String).includes(String(selectedId));
      const row = document.createElement('label');
      row.className = 'playlist-check-row';
      row.innerHTML = `
        <span class="playlist-check-left">
          <input type="checkbox" ${checked ? 'checked' : ''}>
          <span>${esc(pl.name)}</span>
        </span>
        <span style="font-size:10.5px;color:#9c93be">${pl.items.length} items</span>
      `;
      row.querySelector('input').addEventListener('change', e => {
        const sid = String(selectedId);
        if (e.target.checked) {
          if (!pl.items.map(String).includes(sid)) pl.items.push(sid);
          showToast(`Added to "${pl.name}"`);
        } else {
          pl.items = pl.items.filter(x => String(x) !== sid);
          showToast(`Removed from "${pl.name}"`);
        }
        writeJSON(storeKeys.playlists, playlists);
        renderList();
        openPlaylistModal();
      });
      host.appendChild(row);
    });
    openModal('playlistModal');
  }

  $('addToPlaylistBtn')?.addEventListener('click', openPlaylistModal);
  $('createPlaylistForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const name = $('newPlaylistNameInput').value.trim();
    if (!name) return;
    const newPl = { id: 'pl-' + Date.now(), name, items: selectedId ? [String(selectedId)] : [] };
    playlists.push(newPl);
    activePlaylistId = newPl.id;
    writeJSON(storeKeys.playlists, playlists);
    $('newPlaylistNameInput').value = '';
    renderList();
    openPlaylistModal();
    showToast(`Created queue "${name}"`);
  });

  // notes auto-save, timestamps, harakat bar, export
  let noteSaveTimer = null;
  $('lessonNotesInput').addEventListener('input', e => {
    const val = e.target.value;
    $('notesStatus').textContent = 'Saving…';
    clearTimeout(noteSaveTimer);
    noteSaveTimer = setTimeout(() => {
      if (val.trim()) notes[selectedId] = val;
      else delete notes[selectedId];
      writeJSON(storeKeys.notes, notes);
      $('notesStatus').textContent = 'Saved ✓';
      renderList();
    }, 350);
  });

  $('insertTimestampBtn')?.addEventListener('click', () => {
    const elapsedSec = Math.max(0, Math.floor((Date.now() - lessonStartedAt) / 1000));
    const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
    const ss = String(elapsedSec % 60).padStart(2, '0');
    const stamp = `[${mm}:${ss}] `;
    const ta = $('lessonNotesInput');
    const start = ta.selectionStart ?? ta.value.length;
    const prefix = start > 0 && ta.value[start - 1] !== '\n' ? '\n' : '';
    ta.value = ta.value.slice(0, start) + prefix + stamp + ta.value.slice(start);
    ta.focus();
    ta.selectionStart = ta.selectionEnd = start + prefix.length + stamp.length;
    ta.dispatchEvent(new Event('input'));
  });

  $('toggleArabicBarBtn').addEventListener('click', () => {
    $('harakatBar').hidden = !$('harakatBar').hidden;
  });

  $('harakatBar').addEventListener('click', e => {
    const btn = e.target.closest('.harakat-key');
    if (!btn) return;
    const ch = btn.dataset.char;
    const ta = $('lessonNotesInput');
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    ta.value = ta.value.slice(0, start) + ch + ta.value.slice(end);
    ta.focus();
    ta.selectionStart = ta.selectionEnd = start + ch.length;
    ta.dispatchEvent(new Event('input'));
  });

  $('exportNotesBtn').addEventListener('click', () => {
    const lines = ['# في سبيل الله — Study Notes', ''];
    videos.forEach(v => {
      if (notes[v.id] && notes[v.id].trim()) {
        lines.push(`## ${v.category} — ${v.title} (${v.date || ''})`);
        lines.push(notes[v.id].trim(), '');
      }
    });
    if (lines.length <= 2) {
      showToast('No notes written yet to export.');
      return;
    }
    downloadFile('mahad-notes.md', lines.join('\n'), 'text/markdown');
    showToast('Notes exported as mahad-notes.md');
  });

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  document.querySelectorAll('.filter-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      activeFilter = chip.dataset.filter;
      renderList();
    });
  });

  $('searchInput').addEventListener('input', e => {
    searchTerm = e.target.value.trim().toLowerCase();
    renderList();
  });

  $('searchAllSubjects').addEventListener('change', e => {
    searchAllSubjects = e.target.checked;
    renderList();
  });

  $('sortToggle').addEventListener('click', () => {
    sortAsc = !sortAsc;
    $('sortToggle').textContent = sortAsc ? '↑ Oldest' : '↓ Newest';
    rebuildCatalog();
    renderList();
  });

  $('jumpNextUnwatchedBtn').addEventListener('click', () => {
    const inSubject = videos.find(v => (v.category || 'Uncategorized') === activeCategory && !completed[v.id]);
    const anyUnwatched = inSubject || videos.find(v => !completed[v.id]);
    if (anyUnwatched) {
      selectVideo(anyUnwatched.id);
      showToast('Resuming next unwatched lesson');
    } else {
      showToast('All lessons completed! MashaAllah!');
    }
  });

  // Study Pomodoro Timer
  const timerModes = [25 * 60, 15 * 60, 5 * 60];
  let timerModeIdx = 0;
  let timerSeconds = timerModes[0];
  let timerRunning = false;
  let timerInterval = null;

  function renderTimer() {
    const m = String(Math.floor(timerSeconds / 60)).padStart(2, '0');
    const s = String(timerSeconds % 60).padStart(2, '0');
    $('timerDisplay').textContent = `${m}:${s}`;
    $('timerToggleBtn').textContent = timerRunning ? '⏸' : '▶';
    $('timerWidget').classList.toggle('running', timerRunning);
  }

  function playChime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.25);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.8);
    } catch (_) {}
  }

  $('timerToggleBtn').addEventListener('click', () => {
    timerRunning = !timerRunning;
    if (timerRunning) {
      touchStudyStreak();
      timerInterval = setInterval(() => {
        if (timerSeconds > 0) {
          timerSeconds--;
          renderTimer();
        } else {
          clearInterval(timerInterval);
          timerRunning = false;
          renderTimer();
          playChime();
          showToast('Focus session complete!');
        }
      }, 1000);
    } else {
      clearInterval(timerInterval);
    }
    renderTimer();
  });

  $('timerResetBtn').addEventListener('click', () => {
    clearInterval(timerInterval);
    timerRunning = false;
    timerModeIdx = (timerModeIdx + 1) % timerModes.length;
    timerSeconds = timerModes[timerModeIdx];
    renderTimer();
    showToast(`Timer set to ${timerSeconds / 60} min`);
  });
  renderTimer();

  // stats modal + json export/import
  function openModal(id) { $(id).hidden = false; }
  function closeModal(id) { $(id).hidden = true; }
  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.hidden = true; });
  });

  $('openDashboardBtn').addEventListener('click', () => {
    const done = countCompleted(videos);
    const totalMins = videos.reduce((acc, v) => acc + (completed[v.id] ? (Number(v.durationMinutes) || 35) : 0), 0);
    const hours = (totalMins / 60).toFixed(1);
    const notesCount = Object.keys(notes).filter(k => notes[k]?.trim()).length;
    const bookmarksCount = Object.keys(bookmarks).length;

    const subjectRows = categories.map(cat => {
      const list = videos.filter(v => (v.category || 'Uncategorized') === cat);
      const d = countCompleted(list);
      const p = list.length ? Math.round((d / list.length) * 100) : 0;
      return `
        <div class="subject-stat-row">
          <div class="subject-stat-top"><span>${esc(cat)}</span><strong>${d}/${list.length} (${p}%)</strong></div>
          <div class="progress-track"><div class="progress-fill" style="width:${p}%"></div></div>
        </div>
      `;
    }).join('');

    $('dashboardBody').innerHTML = `
      <div class="stat-grid">
        <div class="stat-box"><div class="stat-num">${done}/${videos.length}</div><div class="stat-label">Completed</div></div>
        <div class="stat-box"><div class="stat-num">${hours}h</div><div class="stat-label">Watched</div></div>
        <div class="stat-box"><div class="stat-num">🔥 ${meta.streak || 0}d</div><div class="stat-label">Streak</div></div>
      </div>
      <div style="margin-bottom:13px;font-size:11.5px;color:#b5add2">
        ★ ${bookmarksCount} saved &nbsp;•&nbsp; ✎ ${notesCount} notes &nbsp;•&nbsp; 📚 ${playlists.length} study queue(s)
      </div>
      ${subjectRows}
    `;
    openModal('dashboardModal');
  });

  $('exportBackupBtn').addEventListener('click', () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      completed,
      notes,
      bookmarks,
      meta,
      playlists,
      recentIds,
      customVideos,
      customFlashcards: readJSON('mahad-custom-flashcards-v1', []),
      masteredFlashcards: readJSON('mahad-mastered-flashcards-v1', {}),
      transcripts: readJSON('mahad-transcripts-v1', {})
    };
    downloadFile(`mahad-backup-${todayKey()}.json`, JSON.stringify(payload, null, 2), 'application/json');
    showToast('Full JSON backup downloaded');
  });

  $('importBackupInput').addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (parsed.completed) { completed = parsed.completed; writeJSON(storeKeys.completed, completed); }
        if (parsed.notes) { notes = parsed.notes; writeJSON(storeKeys.notes, notes); }
        if (parsed.bookmarks) { bookmarks = parsed.bookmarks; writeJSON(storeKeys.bookmarks, bookmarks); }
        if (parsed.meta) { meta = { ...meta, ...parsed.meta }; writeJSON(storeKeys.meta, meta); }
        if (Array.isArray(parsed.playlists) && parsed.playlists.length) { playlists = parsed.playlists; activePlaylistId = playlists[0].id; writeJSON(storeKeys.playlists, playlists); }
        if (Array.isArray(parsed.recentIds)) { recentIds = parsed.recentIds; writeJSON(storeKeys.recent, recentIds); }
        if (Array.isArray(parsed.customVideos)) { customVideos = parsed.customVideos; writeJSON(storeKeys.customVideos, customVideos); }
        if (Array.isArray(parsed.customFlashcards)) writeJSON('mahad-custom-flashcards-v1', parsed.customFlashcards);
        if (parsed.masteredFlashcards) writeJSON('mahad-mastered-flashcards-v1', parsed.masteredFlashcards);
        if (parsed.transcripts && typeof parsed.transcripts === 'object') {
          writeJSON('mahad-transcripts-v1', parsed.transcripts);
          window.MAHAD_TRANSCRIBER?.reloadFromStorage();
        }
        rebuildCatalog();
        selectVideo(selectedId || videos[0]?.id);
        closeModal('dashboardModal');
        showToast('Backup restored ✓');
      } catch (_) {
        showToast('Invalid backup JSON file');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  // add/import modal (github-only sync; button removed)
  $('openAddVideoBtn')?.addEventListener('click', () => openModal('addVideoModal'));
  $('addVideoForm').addEventListener('submit', e => {
    e.preventDefault();
    const newVid = {
      id: 'custom-' + Date.now(),
      title: $('newVideoTitle').value.trim(),
      description: $('newVideoDesc').value.trim(),
      date: $('newVideoDate').value.trim(),
      durationMinutes: Number($('newVideoDuration').value) || 40,
      url: $('newVideoUrl').value.trim(),
      category: $('newVideoCategory').value
    };
    customVideos.push(newVid);
    writeJSON(storeKeys.customVideos, customVideos);
    rebuildCatalog();
    selectVideo(newVid.id);
    e.target.reset();
    closeModal('addVideoModal');
    showToast('Recording added ✓');
  });

  function exportUpdatedCatalog() {
    const updated = { ...data, videos: [...data.videos, ...customVideos] };
    downloadFile('videos.js', 'window.MAHAD_LIBRARY = ' + JSON.stringify(updated) + ';\n', 'application/javascript');
    showToast('Updated videos.js downloaded');
  }
  $('exportCatalogBtn').addEventListener('click', exportUpdatedCatalog);
  $('exportCatalogBtn2')?.addEventListener('click', exportUpdatedCatalog);

  document.querySelectorAll('[data-add-tab]').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('[data-add-tab]').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const isSingle = tab.dataset.addTab === 'single';
      $('addVideoForm').hidden = !isSingle;
      $('smartImportPane').hidden = isSingle;
    });
  });

  const bnToCat = { '1890': 'Sarf Class', '1892': 'Nahw Class', '1893': 'Fiqh Class', '1894': 'Lugha Class' };
  function extractRecordingsFromRawHtml(rawHtml, forcedCategory) {
    const existingIds = new Set(videos.map(v => String(v.id)));
    const added = [];
    const urlRegex = /(?:https?:\/\/campus\.emahad\.org)?\/mod\/bigbluebuttonbn\/bbb_view\.php\?[^"'\s<>\\]+/gi;
    let m;
    while ((m = urlRegex.exec(rawHtml)) !== null) {
      const cleanUrl = m[0].replace(/&amp;/g, '&').replace(/\\\//g, '/');
      const fullUrl = cleanUrl.startsWith('http') ? cleanUrl : `https://campus.emahad.org${cleanUrl}`;
      const ridMatch = fullUrl.match(/[?&]rid=(\d+)/i);
      if (!ridMatch) continue;
      const rid = ridMatch[1];
      if (existingIds.has(rid)) continue;
      existingIds.add(rid);

      const bnMatch = fullUrl.match(/[?&]bn=(\d+)/i);
      const detectedCat = (forcedCategory && forcedCategory !== 'auto')
        ? forcedCategory
        : (bnMatch && bnToCat[bnMatch[1]]) || activeCategory || 'Lugha Class';
      const snippet = rawHtml.slice(Math.max(0, m.index - 1000), Math.min(rawHtml.length, m.index + 1000));
      const dateMatch = snippet.match(/\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),\s+[A-Z][a-z]+\s+\d{1,2},\s+\d{4}\b/);
      const durMatch = snippet.match(/(\d{1,3})\s*(?:min|minutes)/i);

      added.push({
        id: rid,
        title: detectedCat,
        description: '',
        date: dateMatch ? dateMatch[0] : 'New recording',
        durationMinutes: durMatch ? Number(durMatch[1]) : 40,
        url: fullUrl,
        category: detectedCat
      });
    }
    return added;
  }

  function applyImportedRecordings(newItems) {
    if (!newItems.length) {
      $('importResultMsg').textContent = 'No brand-new recordings found (all links were already in your library).';
      return;
    }
    customVideos.push(...newItems);
    writeJSON(storeKeys.customVideos, customVideos);
    rebuildCatalog();
    renderList();
    selectVideo(newItems[0].id);
    $('importResultMsg').textContent = `✓ Imported ${newItems.length} new recording(s)!`;
    showToast(`Imported ${newItems.length} new recording(s) ✓`);
  }

  $('importHtmlFile')?.addEventListener('change', async e => {
    const files = [...(e.target.files || [])];
    if (!files.length) return;
    let combined = '';
    for (const f of files) combined += '\n' + (await f.text());
    applyImportedRecordings(extractRecordingsFromRawHtml(combined, $('importCategory').value));
    e.target.value = '';
  });

  $('runSmartImportBtn')?.addEventListener('click', () => {
    const raw = $('importHtmlText').value;
    if (!raw.trim()) {
      $('importResultMsg').textContent = 'Paste eMahad HTML or choose a saved .html file first.';
      return;
    }
    applyImportedRecordings(extractRecordingsFromRawHtml(raw, $('importCategory').value));
    $('importHtmlText').value = '';
  });

  // emahad login popup (resets daily unless "never ask again" is checked)
  const loginNotice = $('loginNotice');
  const loginPopupStatus = $('loginPopupStatus');
  let loginPopupPoll = null;

  function finishLoginFlow(reloadFrame) {
    if ($('loginNeverAsk')?.checked) {
      meta.loginNeverAsk = true;
      writeJSON(storeKeys.meta, meta);
    } else if ($('loginDontShowToday')?.checked) {
      meta.loginDismissedDate = todayKey();
      writeJSON(storeKeys.meta, meta);
    }
    loginNotice.hidden = true;
    if (reloadFrame) {
      const frame = $('videoFrame');
      if (frame && frame.src) {
        const url = frame.src;
        frame.src = '';
        setTimeout(() => { frame.src = url; }, 80);
      }
      showToast('Signed in! Loading lesson video…');
    }
  }

  // sign-in modal stays closed on initial load; users can open it via the Sign In button

  $('openEmahadPopupBtn')?.addEventListener('click', () => {
    const w = 480, h = 660;
    const left = Math.max(0, Math.round((window.screen.width - w) / 2));
    const top = Math.max(0, Math.round((window.screen.height - h) / 2));
    const popup = window.open(
      'https://campus.emahad.org/login/index.php',
      'emahadLoginPopup',
      `width=${w},height=${h},left=${left},top=${top},menubar=no,toolbar=no,location=yes,status=no,resizable=yes,scrollbars=yes`
    );
    if (!popup || popup.closed) {
      loginPopupStatus.classList.add('waiting');
      loginPopupStatus.innerHTML =
        'Your browser blocked the popup window. Use the <strong>Open login in a new tab ↗</strong> link below, sign in, then click <strong>Continue to videos</strong>.';
      $('directEmahadLoginLink')?.focus();
      return;
    }
    popup.focus();
    loginPopupStatus.classList.add('waiting');
    loginPopupStatus.textContent = 'Sign in inside the popup window, then close it — your video will reload automatically.';
    clearInterval(loginPopupPoll);
    loginPopupPoll = setInterval(() => {
      if (popup.closed) {
        clearInterval(loginPopupPoll);
        loginPopupStatus.classList.remove('waiting');
        finishLoginFlow(true);
      }
    }, 500);
  });

  $('directEmahadLoginLink')?.addEventListener('click', () => {
    loginPopupStatus.classList.add('waiting');
    loginPopupStatus.textContent = 'Opened eMahad Campus in a new tab. Once signed in, return here and click "Continue to videos" below.';
  });

  $('loginContinue').addEventListener('click', () => { clearInterval(loginPopupPoll); finishLoginFlow(false); });
  $('showLoginNoticeBtn').addEventListener('click', () => {
    loginPopupStatus.classList.remove('waiting');
    loginPopupStatus.textContent = 'A popup window will appear for login. Once you sign in and close it, your video will load automatically.';
    loginNotice.hidden = false;
  });

  // light / dark theme toggle
  const themeKey = 'mahad-theme-v1';
  const themeToggleBtn = $('themeToggleBtn');
  const themeToggleIcon = $('themeToggleIcon');
  const themeToggleLabel = $('themeToggleLabel');
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');

  let themeCrossfadeTimer = null;

  function applyTheme(mode, persist = true, animate = false) {
    const isLight = mode === 'light';
    if (animate) {
      document.documentElement.classList.add('theme-transitioning');
      clearTimeout(themeCrossfadeTimer);
      themeCrossfadeTimer = setTimeout(() => {
        document.documentElement.classList.remove('theme-transitioning');
      }, 320);
    }
    if (isLight) {
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    if (themeToggleIcon) themeToggleIcon.textContent = isLight ? '🌙' : '☀';
    if (themeToggleLabel) themeToggleLabel.textContent = isLight ? 'Dark' : 'Light';
    if (themeColorMeta) themeColorMeta.setAttribute('content', isLight ? '#e8eef5' : '#070d1a');
    if (persist) {
      try { localStorage.setItem(themeKey, isLight ? 'light' : 'dark'); } catch (_) {}
    }
  }

  function getCurrentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  function toggleTheme() {
    const next = getCurrentTheme() === 'light' ? 'dark' : 'light';
    applyTheme(next, true, true);
    showToast(next === 'light' ? 'Switched to Light Mode' : 'Switched to Dark Mode');
  }

  applyTheme(getCurrentTheme(), false, false);
  themeToggleBtn?.addEventListener('click', toggleTheme);

  // cursor glow & glass card specular tracking
  (function initSpecularTracking() {
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduced && reduced.matches) return;

    const cursorHue = $('cursor-hue');
    if (cursorHue) {
      let globalRaf = 0;
      let gx = -999;
      let gy = -999;
      window.addEventListener('pointermove', e => {
        if (e.pointerType === 'touch') return;
        gx = e.clientX;
        gy = e.clientY;
        if (!globalRaf) {
          globalRaf = requestAnimationFrame(() => {
            cursorHue.style.transform = `translate3d(${gx.toFixed(1)}px, ${gy.toFixed(1)}px, 0)`;
            cursorHue.style.opacity = '1';
            globalRaf = 0;
          });
        }
      }, { passive: true });
      document.addEventListener('pointerleave', () => {
        cursorHue.style.opacity = '0';
      }, { passive: true });
    }

    document.querySelectorAll('.glass-card').forEach(surface => {
      let rafId = 0;
      let nextX = 0;
      let nextY = 0;
      surface.addEventListener('pointermove', e => {
        if (e.pointerType === 'touch') return;
        const rect = surface.getBoundingClientRect();
        nextX = e.clientX - rect.left;
        nextY = e.clientY - rect.top;
        if (!rafId) {
          rafId = requestAnimationFrame(() => {
            surface.style.setProperty('--mouse-x', `${nextX.toFixed(1)}px`);
            surface.style.setProperty('--mouse-y', `${nextY.toFixed(1)}px`);
            surface.style.setProperty('--sheen-opacity', '1');
            rafId = 0;
          });
        }
      }, { passive: true });
      surface.addEventListener('pointerleave', () => {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        surface.style.setProperty('--sheen-opacity', '0');
      }, { passive: true });
    });
  })();

  function setTheater(val) {
    meta.theater = !!val;
    $('appShell').classList.toggle('theater', meta.theater);
    writeJSON(storeKeys.meta, meta);
  }
  if (meta.theater) $('appShell').classList.add('theater');
  $('theaterBtn').addEventListener('click', () => setTheater(!meta.theater));

  function openMobileSidebar() { $('sidebar').classList.add('open'); $('mobileScrim').classList.add('show'); }
  function closeMobileSidebar() { $('sidebar').classList.remove('open'); $('mobileScrim').classList.remove('show'); }
  $('openSidebar').addEventListener('click', openMobileSidebar);
  $('closeSidebar').addEventListener('click', closeMobileSidebar);
  $('mobileScrim').addEventListener('click', closeMobileSidebar);

  async function toggleFullscreen() {
    const frame = $('videoFrame');
    const target = $('playerCard');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (frame.requestFullscreen) await frame.requestFullscreen();
      else if (target.requestFullscreen) await target.requestFullscreen();
    } catch (_) {
      showToast('Use the player’s built-in full-screen icon if blocked.');
    }
  }

  $('completeCheckbox').addEventListener('change', e => markCompleted(e.target.checked));
  $('bookmarkBtn').addEventListener('click', toggleBookmark);
  $('shareLessonBtn')?.addEventListener('click', async () => {
    const shareUrl = new URL(window.location.href);
    if (selectedId) shareUrl.searchParams.set('lesson', String(selectedId));
    const link = shareUrl.toString();
    try {
      await navigator.clipboard.writeText(link);
      showToast('Direct lesson link copied 🔗');
    } catch (_) {
      prompt('Copy direct lesson link:', link);
    }
  });

  function syncOfflineBanner() {
    const banner = $('offlineBanner');
    if (banner) banner.hidden = navigator.onLine !== false;
  }
  window.addEventListener('online', syncOfflineBanner);
  window.addEventListener('offline', syncOfflineBanner);
  syncOfflineBanner();

  // feedback modal -> direct api submit, fallback to github issues or copy
  const issuesUrl = 'https://github.com/Abdurs0188/Class-recs/issues/new';
  let directFeedbackEnabled = false;

  fetch('/api/feedback')
    .then(r => (r.ok ? r.json() : null))
    .then(cfg => {
      if (cfg && cfg.directSubmit) {
        directFeedbackEnabled = true;
        if ($('feedbackSubmitBtn')) $('feedbackSubmitBtn').textContent = 'Submit Feedback';
        if ($('feedbackModalHint')) {
          $('feedbackModalHint').innerHTML = 'Spotted a bug, a missing recording, or have an idea to make <strong dir="rtl">في سبيل الله</strong> better? Send it straight to Abdurrahmaan — no login required.';
        }
      }
    })
    .catch(() => {});

  function buildFeedbackPayload() {
    const type = $('feedbackType').value;
    const summary = $('feedbackSummary').value.trim();
    const details = $('feedbackDetails').value.trim();
    const contact = $('feedbackContact')?.value.trim() || '';
    const website = $('feedbackWebsite')?.value.trim() || '';
    const includeContext = $('feedbackIncludeContext').checked;
    const typeLabels = {
      bug: 'Bug',
      enhancement: 'Idea',
      'missing-recording': 'Missing Recording',
      feedback: 'Feedback'
    };
    const title = `[${typeLabels[type] || 'Feedback'}] ${summary}`;
    const lines = [details];
    if (contact) lines.push('', `**From:** ${contact}`);
    if (includeContext) {
      const cur = videos.find(v => String(v.id) === String(selectedId));
      lines.push('', '---', '**Context**');
      if (cur) lines.push(`- Current lesson: ${cur.category} — ${cur.title} (${cur.date || 'n/a'}, ID: ${cur.id})`);
      lines.push(`- Page URL: ${window.location.href}`);
      lines.push(`- Browser: ${navigator.userAgent}`);
    }
    return { title, body: lines.join('\n'), label: type, summary, details, contact, website };
  }

  $('openFeedbackBtn')?.addEventListener('click', () => openModal('feedbackModal'));
  $('footerFeedbackBtn')?.addEventListener('click', () => openModal('feedbackModal'));
  $('feedbackForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const payload = buildFeedbackPayload();
    const submitBtn = $('feedbackSubmitBtn');
    const prevLabel = submitBtn ? submitBtn.textContent : '';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending…';
    }
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        closeModal('feedbackModal');
        e.target.reset();
        $('feedbackIncludeContext').checked = true;
        showToast('Feedback sent! JazakAllahu khayran ✓');
        return;
      }
    } catch (_) {}
    finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = prevLabel || (directFeedbackEnabled ? 'Submit Feedback' : 'Submit on GitHub Issues ↗');
      }
    }
    const params = new URLSearchParams({ title: payload.title, body: payload.body, labels: payload.label });
    window.open(`${issuesUrl}?${params.toString()}`, '_blank', 'noopener');
    closeModal('feedbackModal');
    e.target.reset();
    $('feedbackIncludeContext').checked = true;
    showToast('Opening GitHub Issues to submit feedback ↗');
  });
  $('copyFeedbackBtn')?.addEventListener('click', async () => {
    const summary = $('feedbackSummary').value.trim();
    const details = $('feedbackDetails').value.trim();
    if (!summary && !details) {
      showToast('Write a summary or details first.');
      return;
    }
    const { title, body } = buildFeedbackPayload();
    const fullText = `${title}\n\n${body}`;
    try {
      await navigator.clipboard.writeText(fullText);
      showToast('Feedback copied to clipboard 📋');
    } catch (_) {
      prompt('Copy your feedback:', fullText);
    }
  });
  $('prevBtn').addEventListener('click', () => move(-1));
  $('nextBtn').addEventListener('click', () => move(1));
  $('fullscreenBtn').addEventListener('click', toggleFullscreen);
  $('reloadFrameBtn').addEventListener('click', () => {
    const frame = $('videoFrame');
    if (frame.src) {
      const url = frame.src;
      frame.src = '';
      setTimeout(() => { frame.src = url; }, 60);
      showToast('Reloading video…');
    }
  });
  document.addEventListener('fullscreenchange', () => {
    $('fullscreenBtn').textContent = document.fullscreenElement ? '⛶ Exit full screen' : '⛶ Full screen';
  });
  $('videoFrame').addEventListener('error', () => {
    $('videoFrame').style.display = 'none';
    $('playerPlaceholder').hidden = false;
  });

  // isolate each SVG as a data-URI <img> so <defs> glyph IDs never collide across slides
  function svgToDataUri(svgText) {
    const bytes = new TextEncoder().encode(String(svgText || ''));
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return `data:image/svg+xml;base64,${btoa(bin)}`;
  }

  function buildSlidesHtml(video, slides) {
    const title = esc(`${video.category || 'Class'} — ${video.title || 'Slides'}`);
    const pages = slides.map((s, idx) =>
      `<section class="slide" aria-label="Slide ${idx + 1}"><img src="${svgToDataUri(s.svg)}" alt="Slide ${idx + 1}"></section>`
    ).join('\n');
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${title}</title>
  <style>
    @page { size: 960pt 540pt; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #111827; }
    .slide { width: 100%; max-width: 1120px; margin: 16px auto; background: #fff; box-shadow: 0 12px 32px rgba(0,0,0,.35); overflow: hidden; }
    .slide img { display: block; width: 100%; height: auto; }
    @media print {
      html, body { background: #fff; }
      .slide { max-width: none; width: 960pt; height: 540pt; margin: 0; box-shadow: none; display: flex; align-items: center; justify-content: center; page-break-after: always; break-after: page; }
      .slide:last-child { page-break-after: auto; break-after: auto; }
      .slide img { width: 100%; height: 100%; object-fit: contain; }
    }
  </style>
</head>
<body>
${pages}
</body>
</html>`;
  }

  async function downloadSlidesWithFormat(format) {
    const video = videos.find(v => String(v.id) === String(selectedId));
    if (!video) return;
    if (!video.bbbId) {
      showToast('Slides are not indexed for this recording yet.');
      return;
    }
    const btn = $('downloadSlidesBtn');
    const prevLabel = btn ? btn.textContent : '';
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ Slides…';
    }
    try {
      const res = await fetch(`/api/slides?bbbId=${encodeURIComponent(video.bbbId)}`);
      const payload = await res.json();
      if (!res.ok || !Array.isArray(payload.slides) || !payload.slides.length) {
        showToast(payload?.error || 'No slides found for this recording.');
        return;
      }
      const htmlDoc = buildSlidesHtml(video, payload.slides);
      const slug = String(`${video.category || 'class'}-${video.date || video.id}`)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'slides';

      if (format === 'html') {
        const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${slug}-slides.html`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        showToast(`Downloaded ${payload.count} slide(s) as HTML!`);
      } else {
        const iframe = document.createElement('iframe');
        iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
        document.body.appendChild(iframe);
        const doc = iframe.contentDocument || iframe.contentWindow?.document;
        doc.open();
        doc.write(htmlDoc);
        doc.close();
        const imgs = Array.from(doc.images || []);
        await Promise.all(imgs.map(img => (img.decode ? img.decode() : Promise.resolve()).catch(() => {})));
        setTimeout(() => {
          try {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
          } catch (_) {
            showToast('Use Ctrl+P to save the slides as PDF.');
          }
          setTimeout(() => iframe.remove(), 60000);
        }, 120);
        showToast(`Ready to save ${payload.count} slide(s) as PDF.`);
      }
    } catch (_) {
      showToast('Could not fetch slides right now.');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = prevLabel || '⬇ Slides';
      }
    }
  }

  function handleDownloadSlidesClick() {
    const video = videos.find(v => String(v.id) === String(selectedId));
    if (!video) return;
    if (!video.bbbId) {
      showToast('Slides are not indexed for this recording yet.');
      return;
    }
    const fmt = window.MAHAD_UI_SETTINGS?.get()?.slideFormat || 'ask';
    if (fmt === 'pdf' || fmt === 'html') {
      downloadSlidesWithFormat(fmt);
      return;
    }
    openModal('slidesFormatModal');
  }

  $('downloadSlidesBtn')?.addEventListener('click', handleDownloadSlidesClick);
  $('chooseSlidesPdfBtn')?.addEventListener('click', () => {
    window.MAHAD_UI_SETTINGS?.set({ slideFormat: 'pdf' });
    closeModal('slidesFormatModal');
    downloadSlidesWithFormat('pdf');
  });
  $('chooseSlidesHtmlBtn')?.addEventListener('click', () => {
    window.MAHAD_UI_SETTINGS?.set({ slideFormat: 'html' });
    closeModal('slidesFormatModal');
    downloadSlidesWithFormat('html');
  });

  $('openShortcutsBtn').addEventListener('click', () => openModal('shortcutsModal'));
  document.addEventListener('keydown', e => {
    const inField = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (e.key === 'Escape') {
      closeMobileSidebar();
      document.querySelectorAll('.modal-overlay').forEach(m => { m.hidden = true; });
      return;
    }
    if (inField) return;
    if (e.key === '/') { e.preventDefault(); $('searchInput').focus(); }
    else if (e.key === '?') { e.preventDefault(); openModal('shortcutsModal'); }
    else if (e.key.toLowerCase() === 'm') { e.preventDefault(); markCompleted(!completed[selectedId]); }
    else if (e.key.toLowerCase() === 'b') { e.preventDefault(); toggleBookmark(); }
    else if (e.key.toLowerCase() === 'q') { e.preventDefault(); openPlaylistModal(); }
    else if (e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFullscreen(); }
    else if (e.key.toLowerCase() === 'c') { e.preventDefault(); window.MAHAD_TRANSCRIBER?.toggle(); }
    else if (e.key.toLowerCase() === 'l') { e.preventDefault(); toggleTheme(); }
    else if (e.key.toLowerCase() === 't') { e.preventDefault(); setTheater(!meta.theater); }
    else if (e.key.toLowerCase() === 's') { e.preventDefault(); window.MAHAD_STUDY?.toggleStudio(); }
    else if (e.altKey && e.key === 'ArrowRight') move(1);
    else if (e.altKey && e.key === 'ArrowLeft') move(-1);
  });

  window.MAHAD_APP = {
    getCurrentLesson: () => videos.find(v => String(v.id) === String(selectedId)) || null,
    getCurrentNote: () => notes[selectedId] || '',
    showToast
  };

  if (typeof ResizeObserver !== 'undefined') {
    const lessonAreaEl = document.querySelector('.lesson-area');
    if (lessonAreaEl) {
      new ResizeObserver(() => syncSidebarHeight()).observe(lessonAreaEl);
    }
  }

  renderList();
  if (videos.length) selectVideo(selectedId);
  requestAnimationFrame(syncSidebarHeight);
})();
