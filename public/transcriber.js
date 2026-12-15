(() => {
  const storeKey = 'mahad-transcripts-v1';
  const prefsKey = 'mahad-transcriber-prefs-v1';
  const $ = id => document.getElementById(id);

  const panel = $('transcriberPanel');
  if (!panel) return;

  const bodyEl = $('transcriberBody');
  const toggleBodyBtn = $('toggleTranscriberBodyBtn');
  const openBtn = $('openTranscriberBtn');
  const engineBadge = $('transcriberEngineBadge');
  const statusEl = $('transcriberStatus');
  const recPill = $('transcriberRecPill');
  const recTimerEl = $('transcriberRecTimer');

  const captureTabBtn = $('captureTabAudioBtn');
  const transcribeNowBtn = $('transcribeNowBtn');
  const stopBtn = $('stopTranscribeBtn');
  const uploadAudioInput = $('uploadAudioInput');
  const chunkIntervalSelect = $('chunkIntervalSelect');

  const meterRow = $('transcriberMeterRow');
  const sourceLabel = $('transcriberSourceLabel');
  const levelFill = $('transcriberLevelFill');
  const interimTextEl = $('transcriberInterimText');

  const searchInput = $('transcriptSearchInput');
  const polishBtn = $('polishArabicBtn');
  const pasteBtn = $('pasteTranscriptBtn');
  const sendToNotesBtn = $('sendToNotesBtn');
  const copyBtn = $('copyTranscriptBtn');
  const exportBtn = $('exportTranscriptBtn');
  const clearBtn = $('clearTranscriptBtn');

  const pasteBox = $('transcriberPasteBox');
  const pasteInput = $('transcriberPasteInput');
  const sampleBtn = $('insertSampleBilingualBtn');
  const cancelPasteBtn = $('cancelPasteTranscriptBtn');
  const applyPasteBtn = $('applyPasteTranscriptBtn');

  const feedEl = $('transcriptFeed');
  const termsBar = $('arabicTermsBar');
  const termsCountEl = $('arabicTermsCount');
  const termsChipsEl = $('arabicTermsChips');

  // arabic letters, harakat, punctuation, tatweel
  const arRunRe = /([\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+(?:[\s،؛؟ـ\-]+[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+)*)/g;
  const arCharRe = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
  const latinCharRe = /[A-Za-z]/g;

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeJSON(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  function toast(msg) {
    if (window.MAHAD_APP?.showToast) window.MAHAD_APP.showToast(msg);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  let transcripts = readJSON(storeKey, {}) || {};
  let prefs = readJSON(prefsKey, { collapsed: false, chunkSec: 20 }) || {};
  let currentLesson = window.MAHAD_APP?.getCurrentLesson?.() || null;
  let aiAvailable = false;

  // tab-audio capture state
  let isRecording = false;
  let activeStream = null;
  let audioOnlyStream = null;
  let recorder = null;
  let chunkTimerId = null;
  let recStartMs = 0;
  let recTimerInterval = null;
  let audioCtx = null;
  let meterRafId = null;
  let pendingUploads = 0;
  let editingSegmentId = null;

  function getLessonId() {
    return currentLesson ? String(currentLesson.id) : 'general';
  }

  function getSegments() {
    const id = getLessonId();
    if (!Array.isArray(transcripts[id])) transcripts[id] = [];
    return transcripts[id];
  }

  function saveTranscripts() {
    writeJSON(storeKey, transcripts);
  }

  function setStatus(text) {
    statusEl.textContent = text;
  }

  function isRtlDominant(text) {
    const ar = (text.match(arCharRe) || []).length;
    const lat = (text.match(latinCharRe) || []).length;
    return ar > 0 && ar >= lat * 2.2;
  }

  function highlightQuery(escapedStr, query) {
    if (!query) return escapedStr;
    try {
      const re = new RegExp(`(${escapeRegExp(escapeHtml(query))})`, 'gi');
      return escapedStr.replace(re, '<mark class="transcript-mark">$1</mark>');
    } catch (_) {
      return escapedStr;
    }
  }

  // wrap arabic runs inside english sentences w/ RTL spans
  function renderBilingualHtml(text, query) {
    const raw = String(text || '');
    if (isRtlDominant(raw)) {
      return highlightQuery(escapeHtml(raw), query);
    }
    const parts = raw.split(arRunRe);
    return parts
      .map((part, idx) => {
        if (!part) return '';
        const escaped = highlightQuery(escapeHtml(part), query);
        if (idx % 2 === 1) {
          return `<span class="ar-inline" dir="rtl" lang="ar">${escaped}</span>`;
        }
        return escaped;
      })
      .join('');
  }

  function extractArabicTerms(segments) {
    const seen = new Set();
    const terms = [];
    for (const seg of segments) {
      const matches = String(seg.text || '').match(arRunRe);
      if (!matches) continue;
      for (const m of matches) {
        const cleaned = m.replace(/^[،؛؟\-\s]+|[،؛؟\-\s]+$/g, '').trim();
        if (!cleaned || cleaned.length < 2) continue;
        const display = cleaned.length > 48 ? cleaned.slice(0, 48).trim() + '…' : cleaned;
        if (!seen.has(display)) {
          seen.add(display);
          terms.push(display);
        }
      }
    }
    return terms.slice(0, 36);
  }

  function renderTermsBar(segments) {
    const terms = extractArabicTerms(segments);
    if (!terms.length) {
      termsBar.hidden = true;
      termsChipsEl.innerHTML = '';
      return;
    }
    termsBar.hidden = false;
    termsCountEl.textContent = String(terms.length);
    termsChipsEl.innerHTML = terms
      .map(
        term =>
          `<button type="button" class="arabic-term-chip" data-term="${escapeHtml(term)}" title="Ask AI Tutor about this Arabic term">${escapeHtml(term)}</button>`
      )
      .join('');
  }

  function renderFeed() {
    const segments = getSegments();
    const query = (searchInput.value || '').trim();
    const qLower = query.toLowerCase();

    const filtered = query
      ? segments.filter(s => String(s.text || '').toLowerCase().includes(qLower))
      : segments;

    renderTermsBar(segments);

    if (!segments.length) {
      feedEl.innerHTML = `
        <div class="transcript-empty" id="transcriptEmpty">
          No transcript yet for this recording. Click <strong>Capture Tab Audio</strong> while playing the class, upload an audio clip, or click <strong>Paste</strong>.
        </div>`;
      return;
    }

    if (!filtered.length) {
      feedEl.innerHTML = `<div class="transcript-empty">No matching English or Arabic lines for "${escapeHtml(query)}".</div>`;
      return;
    }

    feedEl.innerHTML = filtered
      .map(seg => {
        const rtlClass = isRtlDominant(seg.text) ? ' rtl-dominant' : '';
        const isEditing = editingSegmentId === seg.id;
        return `
          <article class="transcript-segment" data-seg-id="${escapeHtml(seg.id)}">
            <div class="segment-meta">
              <div class="segment-meta-left">
                <span class="segment-time">${escapeHtml(seg.time || '00:00')}</span>
                ${seg.tag ? `<span class="segment-tag">${escapeHtml(seg.tag)}</span>` : ''}
              </div>
              <div class="segment-actions">
                <button type="button" class="segment-icon-btn" data-action="edit" title="Edit line">${isEditing ? '✓ Save' : '✎ Edit'}</button>
                <button type="button" class="segment-icon-btn" data-action="note" title="Add this line to Study Notes">+ Note</button>
                <button type="button" class="segment-icon-btn" data-action="delete" title="Delete line">✕</button>
              </div>
            </div>
            ${
              isEditing
                ? `<textarea class="segment-edit-textarea" rows="3">${escapeHtml(seg.text)}</textarea>`
                : `<div class="segment-text${rtlClass}">${renderBilingualHtml(seg.text, query)}</div>`
            }
          </article>`;
      })
      .join('');

    if (!query && !editingSegmentId) {
      feedEl.scrollTop = feedEl.scrollHeight;
    }
  }

  function addSegment(text, opts = {}) {
    const cleaned = String(text || '').trim();
    if (!cleaned) return;
    const segments = getSegments();
    const elapsed =
      opts.time ||
      (isRecording ? formatDuration((Date.now() - recStartMs) / 1000) : formatDuration(segments.length * 20));
    segments.push({
      id: `seg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      time: elapsed,
      tag: opts.tag || '',
      text: cleaned
    });
    saveTranscripts();
    renderFeed();
  }

  function syncEngineUI() {
    if (aiAvailable) {
      engineBadge.textContent = 'Cloudflare AI Whisper (EN+AR)';
      engineBadge.className = 'transcriber-engine-badge ai-ready';
    } else {
      engineBadge.textContent = 'Needs Cloudflare AI Binding';
      engineBadge.className = 'transcriber-engine-badge browser-mode';
    }
  }

  async function checkAiAvailability() {
    try {
      const res = await fetch('/api/transcribe', { method: 'GET' });
      if (res.ok) {
        const data = await res.json();
        aiAvailable = Boolean(data && data.available);
      } else {
        aiAvailable = false;
      }
    } catch (_) {
      aiAvailable = false;
    }
    syncEngineUI();
  }

  function updateRecordingUI(active) {
    isRecording = active;
    recPill.hidden = !active;
    meterRow.hidden = !active;
    stopBtn.hidden = !active;
    transcribeNowBtn.hidden = !active;
    captureTabBtn.disabled = active;
    if (!active) {
      interimTextEl.textContent = '';
      levelFill.style.width = '4%';
    }
  }

  function startRecTimer() {
    recStartMs = Date.now();
    recTimerEl.textContent = '00:00';
    clearInterval(recTimerInterval);
    recTimerInterval = setInterval(() => {
      recTimerEl.textContent = formatDuration((Date.now() - recStartMs) / 1000);
    }, 500);
  }

  function stopRecTimer() {
    clearInterval(recTimerInterval);
    recTimerInterval = null;
  }

  function startAudioLevelMeter(stream) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!isRecording) return;
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        const pct = Math.min(100, Math.max(4, Math.round((avg / 95) * 100)));
        levelFill.style.width = `${pct}%`;
        meterRafId = requestAnimationFrame(tick);
      };
      tick();
    } catch (_) {}
  }

  function stopAudioLevelMeter() {
    if (meterRafId) cancelAnimationFrame(meterRafId);
    meterRafId = null;
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result || '');
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = () => reject(new Error('Could not read audio data'));
      reader.readAsDataURL(blob);
    });
  }

  function pickAudioMimeType() {
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    if (typeof MediaRecorder === 'undefined') return '';
    for (const type of candidates) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(type)) return type;
    }
    return '';
  }

  async function sendAudioBlobToAi(blob, timeLabel, sourceTag) {
    if (!blob || blob.size < 1800) return;
    pendingUploads++;
    setStatus(`Transcribing EN + Arabic… (${pendingUploads})`);
    try {
      const base64 = await blobToBase64(blob);
      const res = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'transcribe',
          audio: base64,
          lesson: currentLesson
            ? { category: currentLesson.category, title: currentLesson.title }
            : null
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      const text = String(data.text || '').trim();
      if (text) {
        addSegment(text, { time: timeLabel, tag: sourceTag });
      }
    } catch (err) {
      toast(`Transcription error: ${err.message}`);
      setStatus('Cloudflare AI unavailable');
    } finally {
      pendingUploads = Math.max(0, pendingUploads - 1);
      if (pendingUploads === 0) {
        setStatus(isRecording ? 'Listening to tab audio…' : 'Saved locally');
      }
    }
  }

  // restart MediaRecorder each chunk so every upload has a valid header
  function startRecorderCycle(sourceTag) {
    if (!isRecording || !audioOnlyStream) return;
    const mimeType = pickAudioMimeType();
    const chunks = [];
    const cycleStartSec = (Date.now() - recStartMs) / 1000;
    const timeLabel = formatDuration(cycleStartSec);

    try {
      recorder = mimeType
        ? new MediaRecorder(audioOnlyStream, { mimeType, audioBitsPerSecond: 48000 })
        : new MediaRecorder(audioOnlyStream);
    } catch (_) {
      recorder = new MediaRecorder(audioOnlyStream);
    }

    recorder.ondataavailable = e => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
      if (blob.size >= 1800) {
        sendAudioBlobToAi(blob, timeLabel, sourceTag);
      }
      if (isRecording && audioOnlyStream) {
        startRecorderCycle(sourceTag);
      }
    };

    recorder.start();
    const intervalMs = Math.max(10, Number(chunkIntervalSelect.value) || 20) * 1000;
    clearTimeout(chunkTimerId);
    chunkTimerId = setTimeout(() => {
      if (recorder && recorder.state === 'recording') {
        recorder.stop();
      }
    }, intervalMs);
  }

  async function startTabAudioCapture() {
    if (!aiAvailable) {
      toast('Enable the free Cloudflare Workers AI binding (AI) on your Cloudflare Pages project to use Tab Audio transcription.');
      return;
    }
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      toast('Tab audio capture works on desktop Chrome or Edge. Try Audio File or Paste.');
      return;
    }

    try {
      activeStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        },
        preferCurrentTab: true
      });
      const audioTracks = activeStream.getAudioTracks();
      if (!audioTracks.length) {
        activeStream.getTracks().forEach(t => t.stop());
        activeStream = null;
        toast('No tab audio detected — please check "Share tab audio" in the browser prompt and try again.');
        return;
      }
      audioOnlyStream = new MediaStream(audioTracks);
      audioTracks[0].addEventListener('ended', () => stopAllCapture());

      sourceLabel.textContent = 'Capturing Tab Audio (EN + Arabic)';
      updateRecordingUI(true);
      startRecTimer();
      startAudioLevelMeter(audioOnlyStream);
      setStatus('Listening to tab audio…');
      startRecorderCycle('Tab AI');
    } catch (err) {
      if (err && err.name !== 'NotAllowedError' && err.name !== 'AbortError') {
        toast(`Could not start tab audio capture: ${err.message}`);
      }
      stopAllCapture();
    }
  }

  function stopAllCapture() {
    const wasRecording = isRecording;
    isRecording = false;
    clearTimeout(chunkTimerId);
    chunkTimerId = null;
    stopRecTimer();
    stopAudioLevelMeter();

    if (recorder && recorder.state === 'recording') {
      try {
        recorder.stop();
      } catch (_) {}
    }
    recorder = null;

    if (activeStream) {
      activeStream.getTracks().forEach(t => t.stop());
      activeStream = null;
    }
    audioOnlyStream = null;
    updateRecordingUI(false);
    if (wasRecording && pendingUploads === 0) {
      setStatus('Saved locally');
    }
  }

  // audio file upload (.mp3, .m4a, .wav, .webm)
  uploadAudioInput.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    uploadAudioInput.value = '';
    if (!file) return;
    if (!aiAvailable) {
      toast('Audio file transcription requires the free Cloudflare Workers AI binding (/api/transcribe).');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      toast('Audio file is over 6 MB. Please split or trim it to under 6 MB for free Workers AI.');
      return;
    }
    toast(`Transcribing ${file.name}…`);
    await sendAudioBlobToAi(file, '00:00', 'File AI');
  });

  // clean up arabic script & harakat w/ Workers AI
  polishBtn.addEventListener('click', async () => {
    const segments = getSegments();
    if (!segments.length) {
      toast('Add or log a transcript first.');
      return;
    }
    if (!aiAvailable) {
      toast('Polish Arabic uses the free Cloudflare Workers AI binding when deployed on Cloudflare.');
      return;
    }
    polishBtn.disabled = true;
    setStatus('Polishing Arabic & harakat…');
    try {
      const joined = segments.map(s => s.text).join('\n');
      const res = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'polish',
          text: joined,
          lesson: currentLesson
            ? { category: currentLesson.category, title: currentLesson.title }
            : null
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      const lines = String(data.text || '')
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(Boolean);
      if (lines.length === segments.length) {
        segments.forEach((seg, i) => {
          seg.text = lines[i];
        });
      } else if (lines.length) {
        transcripts[getLessonId()] = lines.map((line, i) => ({
          id: `seg-pol-${Date.now()}-${i}`,
          time: segments[i]?.time || formatDuration(i * 20),
          tag: 'Polished',
          text: line
        }));
      }
      saveTranscripts();
      renderFeed();
      setStatus('Arabic polished');
      toast('Arabic script & harakat polished!');
    } catch (err) {
      toast(`Could not polish transcript: ${err.message}`);
      setStatus('Saved locally');
    } finally {
      polishBtn.disabled = false;
    }
  });

  // parse pasted text / VTT / SRT into segments
  function parsePastedTranscript(raw) {
    const text = String(raw || '').replace(/^\uFEFF/, '').trim();
    if (!text) return [];

    const cueRe = /(?:^|\n)(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?[^\n]*\n([\s\S]*?)(?=\n\s*\n|\n\d+\s*\n\d{1,2}:\d{2}|$)/g;
    const cues = [];
    let match;
    while ((match = cueRe.exec(text)) !== null) {
      const time = match[1].replace(/[.,]\d+$/, '').replace(/^00:/, '');
      const body = match[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      if (body) cues.push({ time, text: body, tag: 'Imported' });
    }
    if (cues.length) return cues;

    return text
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean)
      .map((line, idx) => {
        const tsMatch = line.match(/^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s+(.+)$/);
        if (tsMatch) {
          return { time: tsMatch[1], text: tsMatch[2].trim(), tag: 'Pasted' };
        }
        return { time: formatDuration(idx * 20), text: line, tag: 'Pasted' };
      });
  }

  captureTabBtn.addEventListener('click', startTabAudioCapture);
  transcribeNowBtn.addEventListener('click', () => {
    if (recorder && recorder.state === 'recording') {
      clearTimeout(chunkTimerId);
      recorder.stop();
      toast('Transcribing current audio chunk…');
    }
  });
  stopBtn.addEventListener('click', stopAllCapture);

  chunkIntervalSelect.value = String(prefs.chunkSec || 20);
  chunkIntervalSelect.addEventListener('change', () => {
    prefs.chunkSec = Number(chunkIntervalSelect.value) || 20;
    writeJSON(prefsKey, prefs);
  });

  function setCollapsed(collapsed) {
    prefs.collapsed = collapsed;
    writeJSON(prefsKey, prefs);
    bodyEl.hidden = collapsed;
    toggleBodyBtn.setAttribute('aria-expanded', String(!collapsed));
    toggleBodyBtn.textContent = collapsed ? '▸ Show' : '▾ Hide';
  }
  setCollapsed(Boolean(prefs.collapsed));
  toggleBodyBtn.addEventListener('click', () => setCollapsed(!prefs.collapsed));

  function openAndFocusTranscriber() {
    setCollapsed(false);
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  openBtn?.addEventListener('click', openAndFocusTranscriber);

  pasteBtn.addEventListener('click', () => {
    pasteBox.hidden = !pasteBox.hidden;
    if (!pasteBox.hidden) pasteInput.focus();
  });
  cancelPasteBtn.addEventListener('click', () => {
    pasteBox.hidden = true;
    pasteInput.value = '';
  });
  sampleBtn.addEventListener('click', () => {
    pasteInput.value = [
      '[00:12] بسم الله الرحمن الرحيم، الحمد لله رب العالمين. Today we are reviewing the nominal sentence الجملة الاسمية in Nahw.',
      '[00:34] Remember that the subject is called المبتدأ and the predicate is الخبر, and both of them are مرفوع by default.',
      '[01:02] For example, in the sentence الطالبُ مجتهدٌ, the word الطالبُ is مبتدأ مرفوع وعلامة رفعه الضمة.',
      '[01:28] When a preposition حرف جر like في or على enters before a noun, it becomes اسم مجرور with a كسرة at the end.'
    ].join('\n');
    pasteInput.focus();
  });
  applyPasteBtn.addEventListener('click', () => {
    const parsed = parsePastedTranscript(pasteInput.value);
    if (!parsed.length) {
      toast('Please paste some transcript text first.');
      return;
    }
    parsed.forEach(item => addSegment(item.text, { time: item.time, tag: item.tag }));
    pasteInput.value = '';
    pasteBox.hidden = true;
    setStatus('Saved locally');
    toast(`Added ${parsed.length} bilingual line${parsed.length === 1 ? '' : 's'}`);
  });

  searchInput.addEventListener('input', renderFeed);

  // Segment actions (edit, add to notes, delete)
  feedEl.addEventListener('click', e => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const segEl = btn.closest('.transcript-segment');
    if (!segEl) return;
    const segId = segEl.dataset.segId;
    const segments = getSegments();
    const idx = segments.findIndex(s => s.id === segId);
    if (idx === -1) return;

    const action = btn.dataset.action;
    if (action === 'delete') {
      segments.splice(idx, 1);
      if (editingSegmentId === segId) editingSegmentId = null;
      saveTranscripts();
      renderFeed();
    } else if (action === 'edit') {
      if (editingSegmentId === segId) {
        const ta = segEl.querySelector('.segment-edit-textarea');
        if (ta) segments[idx].text = ta.value.trim() || segments[idx].text;
        editingSegmentId = null;
        saveTranscripts();
        renderFeed();
      } else {
        editingSegmentId = segId;
        renderFeed();
        const ta = feedEl.querySelector(`.transcript-segment[data-seg-id="${segId}"] .segment-edit-textarea`);
        ta?.focus();
      }
    } else if (action === 'note') {
      appendToLessonNotes(`[${segments[idx].time}] ${segments[idx].text}`);
      toast('Added line to Study Notes');
    }
  });

  // click arabic term -> ask tutor
  termsChipsEl.addEventListener('click', e => {
    const chip = e.target.closest('.arabic-term-chip');
    if (!chip) return;
    const term = chip.dataset.term;
    if (!term) return;
    if (window.MAHAD_STUDY?.openStudio) {
      window.MAHAD_STUDY.openStudio('tutor');
      const tutorInput = $('tutorInput');
      const tutorForm = $('tutorForm');
      if (tutorInput && tutorForm) {
        tutorInput.value = `Explain the Arabic term "${term}" (meaning, root, and grammar) from this class.`;
        if (typeof tutorForm.requestSubmit === 'function') {
          tutorForm.requestSubmit();
        } else {
          tutorForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        }
      }
    } else {
      navigator.clipboard?.writeText(term).then(() => toast(`Copied ${term}`));
    }
  });

  function appendToLessonNotes(addition) {
    const ta = $('lessonNotesInput');
    if (!ta) return;
    const prefix = ta.value && !ta.value.endsWith('\n') ? '\n\n' : '';
    ta.value = `${ta.value}${prefix}${addition}`;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function formatPlainTranscript(segments) {
    return segments.map(s => `[${s.time}] ${s.text}`).join('\n');
  }

  sendToNotesBtn.addEventListener('click', () => {
    const segments = getSegments();
    if (!segments.length) {
      toast('Nothing to send — transcript is empty.');
      return;
    }
    appendToLessonNotes(`### Transcript\n${formatPlainTranscript(segments)}`);
    toast('Transcript appended to Study Notes');
  });

  copyBtn.addEventListener('click', () => {
    const segments = getSegments();
    if (!segments.length) {
      toast('Nothing to copy yet.');
      return;
    }
    const text = formatPlainTranscript(segments);
    navigator.clipboard
      ?.writeText(text)
      .then(() => toast('Transcript copied to clipboard'))
      .catch(() => toast('Could not copy to clipboard'));
  });

  exportBtn.addEventListener('click', () => {
    const segments = getSegments();
    if (!segments.length) {
      toast('Nothing to export yet.');
      return;
    }
    const title = currentLesson?.title || 'Class Recording';
    const category = currentLesson?.category || 'eMahad';
    const terms = extractArabicTerms(segments);
    const lines = [
      `# ${title}`,
      `Class: ${category}`,
      '',
      '## Bilingual Transcript (EN + Arabic)',
      '',
      ...segments.map(s => `- **[${s.time}]** ${s.text}`),
      ''
    ];
    if (terms.length) {
      lines.push('## Detected Arabic Terms', '', terms.map(t => `- ${t}`).join('\n'), '');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transcript-${getLessonId()}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Transcript exported as Markdown');
  });

  clearBtn.addEventListener('click', () => {
    const segments = getSegments();
    if (!segments.length) return;
    if (!window.confirm('Clear the transcript for this recording?')) return;
    transcripts[getLessonId()] = [];
    saveTranscripts();
    renderFeed();
    setStatus('Cleared');
  });

  window.addEventListener('mahad:lesson-change', e => {
    if (isRecording) stopAllCapture();
    currentLesson = e.detail?.video || null;
    editingSegmentId = null;
    searchInput.value = '';
    renderFeed();
    const count = getSegments().length;
    setStatus(count ? `${count} line${count === 1 ? '' : 's'} saved` : 'Ready');
  });

  // hooks for app.js (shortcuts + backup)
  window.MAHAD_TRANSCRIBER = {
    open: openAndFocusTranscriber,
    toggle: () => {
      if (prefs.collapsed) openAndFocusTranscriber();
      else setCollapsed(true);
    },
    reloadFromStorage: () => {
      transcripts = readJSON(storeKey, {}) || {};
      renderFeed();
    }
  };

  renderFeed();
  checkAiAvailability();
})();
