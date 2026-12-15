(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));

  const studio = $('studyStudio');
  const toggleBtn = $('toggleStudyStudioBtn');
  if (!studio || !toggleBtn) return;

  function openStudio(tabName) {
    studio.hidden = false;
    toggleBtn.classList.add('active');
    if (tabName) switchStudioTab(tabName);
  }
  function closeStudio() {
    studio.hidden = true;
    toggleBtn.classList.remove('active');
  }
  function toggleStudio() {
    if (studio.hidden) openStudio(); else closeStudio();
  }

  toggleBtn.addEventListener('click', toggleStudio);
  $('closeStudyStudioBtn').addEventListener('click', closeStudio);

  function switchStudioTab(name) {
    document.querySelectorAll('.studio-tab').forEach(btn => {
      const active = btn.dataset.studioTab === name;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.studio-pane').forEach(pane => {
      const active = pane.id === `pane-${name}`;
      pane.classList.toggle('active', active);
      pane.hidden = !active;
    });
  }

  document.querySelectorAll('.studio-tab').forEach(btn => {
    btn.addEventListener('click', () => switchStudioTab(btn.dataset.studioTab));
  });

  // 1. Arabic AI tutor (Workers AI w/ offline fallback)
  const tutorMessages = $('tutorMessages');
  const tutorForm = $('tutorForm');
  const tutorInput = $('tutorInput');
  const tutorSendBtn = $('tutorSendBtn');
  const aiEngineBadge = $('aiEngineBadge');
  let chatHistory = [];

  function formatTutorText(text) {
    // style lines that are mostly arabic w/ Amiri RTL
    return esc(text).split('\n').map(line => {
      const hasArabic = /[\u0600-\u06FF]{2,}/.test(line);
      const mostlyArabic = hasArabic && !/[a-zA-Z]{6,}/.test(line);
      if (mostlyArabic) return `<span class="ar-line">${line}</span>`;
      return line;
    }).join('\n');
  }

  function appendChatMsg(role, text, sourceLabel) {
    const div = document.createElement('div');
    div.className = `chat-msg ${role}`;
    div.innerHTML = formatTutorText(text) + (sourceLabel ? `<span class="msg-source">${esc(sourceLabel)}</span>` : '');
    tutorMessages.appendChild(div);
    tutorMessages.scrollTop = tutorMessages.scrollHeight;
    return div;
  }

  function updateTutorContext() {
    const lesson = window.MAHAD_APP?.getCurrentLesson();
    if (!lesson) return;
    $('tutorContextLabel').textContent = `Context: ${lesson.category} — ${lesson.title}`;
  }
  window.addEventListener('mahad:lesson-change', updateTutorContext);

  appendChatMsg(
    'assistant',
    'السَّلَامُ عَلَيْكُمْ!\nI am your free Arabic Study Tutor for Lugha, Sarf, Nahw, and Fiqh.\n\nTap any quick button above, ask me to explain your current lesson, conjugate a verb, or break down an Arabic sentence (I\'rab).'
  );

  // offline fallback when Workers AI isnt available
  function builtInArabicTutor(userMsg, lesson) {
    const q = userMsg.toLowerCase();
    const cat = lesson?.category || 'Lugha Class';
    const title = lesson?.title || '';
    const desc = lesson?.description || '';

    if (q.includes('irab') || q.includes("i'rab") || q.includes('إعراب') || q.includes('ذَهَبَ الطَّالِبُ')) {
      return [
        'Here is a step-by-step I\'rab (إِعْرَاب) breakdown:',
        'ذَهَبَ الطَّالِبُ إِلَى الْمَسْجِدِ',
        '("The student went to the mosque")',
        '',
        '1. ذَهَبَ — Fi\'l Māḍī (فِعْلٌ مَاضٍ): Past-tense verb, built on fatḥah (مَبْنِيٌّ عَلَى الْفَتْحِ).',
        '2. الطَّالِبُ — Fā\'il (فَاعِلٌ): Subject/doer, marfū\' (مَرْفُوعٌ) with a ḍammah (ـُ) on the end.',
        '3. إِلَى — Ḥarf Jarr (حَرْفُ جَرٍّ): Preposition ("to").',
        '4. الْمَسْجِدِ — Ism Majrūr (اِسْمٌ مَجْرُورٌ): Noun in the genitive case with a kasrah (ـِ) because of إِلَى.',
        '',
        'Tip: In a Jumlah Fi\'liyyah (verbal sentence), always find the Verb (فعل) first, then ask "Who did it?" for the Fā\'il (مرفوع).'
      ].join('\n');
    }

    if (q.includes('quiz') || q.includes('test me') || q.includes('practice')) {
      if (cat.includes('Sarf')) {
        return [
          'Sarf Practice Quiz (3 Questions):',
          '',
          'Q1. What is the past-tense conjugation of ذَهَبَ for "they (feminine plural)" هُنَّ?',
          'Q2. Which pronoun does يَكْتُبُونَ (yaktubūna) match?',
          'Q3. What is the command (الأمر) form of جَلَسَ (jalasa / yajlisu) for "you (masc. sing.)"?',
          '',
          '--- Answers ---',
          '1) ذَهَبْنَ (dhahabna)',
          '2) هُمْ — "they (masculine plural) write / are writing"',
          '3) اِجْلِسْ (ijlis — "Sit!")',
          '',
          'Open the "Sarf Verbs" tab above to drill all 14 pronouns!'
        ].join('\n');
      }
      if (cat.includes('Nahw')) {
        return [
          'Nahw Practice Quiz (3 Questions):',
          '',
          'Q1. What are the two essential pillars of a Jumlah Ismiyyah (جُمْلَةٌ اسْمِيَّةٌ)?',
          'Q2. What vowel ending does the Maf\'ūl bihi (direct object) usually take?',
          'Q3. In ذَهَبَتِ الطَّالِبَةُ, why does the verb end with تْ (dhahabat)?',
          '',
          '--- Answers ---',
          '1) Mubtada\' (مُبْتَدَأٌ - subject) and Khabar (خَبَرٌ - predicate), both marfū\'.',
          '2) Fatḥah (ـَ) — it is manṣūb (مَنْصُوبٌ).',
          '3) Because the Fā\'il (الطَّالِبَةُ) is feminine, so the verb matches its gender.'
        ].join('\n');
      }
      return [
        'Lugha Practice Quiz (3 Questions):',
        '',
        'Q1. What is the plural demonstrative for "these" (for people)?',
        'Q2. How do you say "she went" vs "they (masc.) went" using ذَهَبَ?',
        'Q3. Is كُتُبٌ (books) a sound plural or a broken plural (جَمْعُ تَكْسِيرٍ)?',
        '',
        '--- Answers ---',
        '1) هٰؤُلَاءِ (hā\'ulā\'i)',
        '2) ذَهَبَتْ (dhahabat) / ذَهَبُوا (dhahabū)',
        '3) Broken plural (جَمْعُ تَكْسِيرٍ) from كِتَابٌ. Remember: non-human plurals are treated as feminine singular (هٰذِهِ كُتُبٌ)!'
      ].join('\n');
    }

    if (q.includes('example') || q.includes('sentence')) {
      return [
        `4 Vowelized Arabic Examples (${cat}):`,
        '',
        '1) هٰذَا طَالِبٌ مُجْتَهِدٌ',
        'Hādhā ṭālibun mujtahidun — "This is a hardworking student." (Nominal sentence)',
        '',
        '2) هٰؤُلَاءِ طُلَّابٌ جُدُدٌ',
        'Hā\'ulā\'i ṭullābun jududun — "These are new students." (Broken plural)',
        '',
        '3) كَتَبَتِ الطَّالِبَةُ الدَّرْسَ فِي الدَّفْتَرِ',
        'Katabati ṭ-ṭālibatu d-darsa fi d-daftari — "The (female) student wrote the lesson in the notebook."',
        '',
        '4) أُحِبُّ اللُّغَةَ الْعَرَبِيَّةَ',
        'Uḥibbu l-lughata l-\'arabiyyata — "I love the Arabic language." (Object in -a / manṣūb)'
      ].join('\n');
    }

    if (q.includes('explain') || q.includes('this lesson') || q.includes('summary')) {
      const parts = [`Study Guide for: ${cat} — ${title}`];
      if (desc) parts.push(`Lesson Topics: ${desc}`);
      parts.push('');
      if (desc.toLowerCase().includes('plural') || title.includes('الثَّالِثَ عَشَرَ')) {
        parts.push(
          '• Sound Masculine Plural (جمع المذكر السالم): ends in ـُونَ (marfū\') or ـِينَ, e.g. مُسْلِمٌ ← مُسْلِمُونَ.',
          '• Broken Plural (جمع التكسير): internal pattern changes, e.g. طَالِبٌ ← طُلَّابٌ, كِتَابٌ ← كُتُبٌ.',
          '• Demonstratives for plural: هٰؤُلَاءِ (these) and أُولٰئِكَ (those) — used for human plurals.',
          '• Pronouns & Past Verbs: هُمْ ذَهَبُوا (they [m.] went) vs هُنَّ ذَهَبْنَ (they [f.] went).'
        );
      } else if (cat.includes('Nahw')) {
        parts.push(
          '• Jumlah Fi\'liyyah (الجملة الفعلية): starts with a verb (فعل) + doer/subject (فاعل, always marfū\').',
          '• Jumlah Ismiyyah (الجملة الاسمية): starts with a noun (مبتدأ) + predicate (خبر), both marfū\'.',
          '• Case endings show grammatical role: Ḍammah (ـُ) = Raf\' (subject), Fatḥah (ـَ) = Naṣb (object), Kasrah (ـِ) = Jarr (after preposition or mudaf ilayh).'
        );
      } else if (cat.includes('Sarf')) {
        parts.push(
          '• Every Arabic verb is built from a 3-letter root (ف - ع - ل).',
          '• Past tense (الماضي) attaches suffixes at the end: ذَهَبَ، ذَهَبَتْ، ذَهَبْتَ، ذَهَبْتُ، ذَهَبْنَا.',
          '• Present tense (المضارع) adds one of أ ن ي ت at the start: أَذْهَبُ، نَذْهَبُ، يَذْهَبُ، تَذْهَبُ.',
          '• Try the "Sarf Verbs" tab right next to this chat to conjugate any 3-letter root!'
        );
      } else {
        parts.push(
          '• Focus on spotting the root letters, vowel endings (harakat), and sentence type (nominal vs verbal).',
          '• Write down 3–5 new words from this recording in your Lesson Notes below, then turn them into Flashcards in the Flashcards tab!',
          '• Ask me about any specific Arabic word, plural, pronoun, or grammar rule.'
        );
      }
      return parts.join('\n');
    }

    return [
      `Great question about "${userMsg}"!`,
      '',
      'Here are quick ways I can help right now (100% free):',
      '• Ask "Explain this lesson" for a tailored breakdown of the active recording.',
      '• Ask "Quiz me" for a 3-question Arabic drill.',
      '• Ask "I\'rab breakdown" to analyze sentence endings (marfū\', manṣūb, majrūr).',
      '• Switch to the "Sarf Verbs" tab to conjugate any 3-letter Arabic root.',
      '',
      'Note: Once deployed on Cloudflare Pages with the free Workers AI binding enabled, this chat automatically upgrades to live Llama 3.1 AI answers!'
    ].join('\n');
  }

  async function sendTutorMessage(text) {
    const clean = text.trim();
    if (!clean) return;
    appendChatMsg('user', clean);
    tutorInput.value = '';
    tutorSendBtn.disabled = true;

    const lesson = window.MAHAD_APP?.getCurrentLesson();
    const note = window.MAHAD_APP?.getCurrentNote() || '';
    const thinking = appendChatMsg('assistant', 'Thinking…');

    try {
      const res = await fetch('/api/ai-tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: chatHistory.slice(-6),
          lesson: lesson ? {
            title: lesson.title,
            category: lesson.category,
            description: lesson.description,
            date: lesson.date
          } : null,
          note: note.slice(0, 800)
        })
      });

      if (!res.ok) throw new Error('API unavailable');
      const data = await res.json();
      if (!data.reply) throw new Error('Empty reply');

      aiEngineBadge.textContent = 'Cloudflare Workers AI (Free)';
      thinking.innerHTML = formatTutorText(data.reply) + '<span class="msg-source">Cloudflare Workers AI • Free Tier</span>';
      chatHistory.push({ role: 'user', content: clean }, { role: 'assistant', content: data.reply });
    } catch (_) {
      const reply = builtInArabicTutor(clean, lesson);
      aiEngineBadge.textContent = 'Built-in Arabic Tutor (Free)';
      thinking.innerHTML = formatTutorText(reply) + '<span class="msg-source">Built-in Arabic Engine • Instant & Free</span>';
      chatHistory.push({ role: 'user', content: clean }, { role: 'assistant', content: reply });
    } finally {
      tutorSendBtn.disabled = false;
      tutorMessages.scrollTop = tutorMessages.scrollHeight;
    }
  }

  tutorForm.addEventListener('submit', e => {
    e.preventDefault();
    sendTutorMessage(tutorInput.value);
  });

  document.querySelectorAll('.prompt-chip').forEach(chip => {
    chip.addEventListener('click', () => sendTutorMessage(chip.dataset.prompt));
  });

  $('askAiAboutLessonBtn')?.addEventListener('click', () => {
    openStudio('tutor');
    sendTutorMessage('Explain the key Arabic concepts in this lesson simply with vowelized examples.');
  });

  // 2. Sarf verb conjugator (Form I)
  const sarfPresets = [
    { root: 'فعل', pattern: 'a-a', meaning: 'to do' },
    { root: 'ذهب', pattern: 'a-a', meaning: 'to go' },
    { root: 'كتب', pattern: 'a-u', meaning: 'to write' },
    { root: 'درس', pattern: 'a-u', meaning: 'to study' },
    { root: 'خرج', pattern: 'a-u', meaning: 'to exit' },
    { root: 'جلس', pattern: 'a-i', meaning: 'to sit' },
    { root: 'قرأ', pattern: 'a-a', meaning: 'to read' },
    { root: 'علم', pattern: 'i-a', meaning: 'to know' },
    { root: 'نصر', pattern: 'a-u', meaning: 'to help' },
    { root: 'سمع', pattern: 'i-a', meaning: 'to hear' },
    { root: 'شرب', pattern: 'i-a', meaning: 'to drink' },
    { root: 'فتح', pattern: 'a-a', meaning: 'to open' }
  ];

  let activeSarf = { root: 'ذهب', pattern: 'a-a', meaning: 'to go' };
  let activeTense = 'past';

  const vowels = { a: 'َ', u: 'ُ', i: 'ِ' };

  function extractRootLetters(str) {
    const clean = (str || '').replace(/[^\u0621-\u064A]/g, '');
    return clean.length >= 3 ? [clean[0], clean[1], clean[2]] : ['ف', 'ع', 'ل'];
  }

  function conjugateVerb(rootStr, pattern) {
    const [r1, r2, r3] = extractRootLetters(rootStr);
    const [pV, mV] = (pattern || 'a-a').split('-');
    const pastMid = vowels[pV] || 'َ';
    const presMid = vowels[mV] || 'َ';
    const impHamza = mV === 'u' ? 'اُ' : 'اِ';

    const pastBase = `${r1}َ${r2}${pastMid}`;
    const past = [
      { pronoun: 'هُوَ', label: 'He', form: `${pastBase}${r3}َ` },
      { pronoun: 'هُمَا (م)', label: 'They 2 (m)', form: `${pastBase}${r3}َا` },
      { pronoun: 'هُمْ', label: 'They (m)', form: `${pastBase}${r3}ُوا` },
      { pronoun: 'هِيَ', label: 'She', form: `${pastBase}${r3}َتْ` },
      { pronoun: 'هُمَا (ف)', label: 'They 2 (f)', form: `${pastBase}${r3}َتَا` },
      { pronoun: 'هُنَّ', label: 'They (f)', form: `${pastBase}${r3}ْنَ` },
      { pronoun: 'أَنْتَ', label: 'You (m.s.)', form: `${pastBase}${r3}ْتَ` },
      { pronoun: 'أَنْتُمَا', label: 'You 2', form: `${pastBase}${r3}ْتُمَا` },
      { pronoun: 'أَنْتُمْ', label: 'You (m.p.)', form: `${pastBase}${r3}ْتُمْ` },
      { pronoun: 'أَنْتِ', label: 'You (f.s.)', form: `${pastBase}${r3}ْتِ` },
      { pronoun: 'أَنْتُنَّ', label: 'You (f.p.)', form: `${pastBase}${r3}ْتُنَّ` },
      { pronoun: 'أَنَا', label: 'I', form: `${pastBase}${r3}ْتُ` },
      { pronoun: 'نَحْنُ', label: 'We', form: `${pastBase}${r3}ْنَا` }
    ];

    const stem = `${r1}ْ${r2}${presMid}`;
    const present = [
      { pronoun: 'هُوَ', label: 'He', form: `يَ${stem}${r3}ُ` },
      { pronoun: 'هُمَا (م)', label: 'They 2 (m)', form: `يَ${stem}${r3}َانِ` },
      { pronoun: 'هُمْ', label: 'They (m)', form: `يَ${stem}${r3}ُونَ` },
      { pronoun: 'هِيَ', label: 'She', form: `تَ${stem}${r3}ُ` },
      { pronoun: 'هُمَا (ف)', label: 'They 2 (f)', form: `تَ${stem}${r3}َانِ` },
      { pronoun: 'هُنَّ', label: 'They (f)', form: `يَ${stem}${r3}ْنَ` },
      { pronoun: 'أَنْتَ', label: 'You (m.s.)', form: `تَ${stem}${r3}ُ` },
      { pronoun: 'أَنْتُمَا', label: 'You 2', form: `تَ${stem}${r3}َانِ` },
      { pronoun: 'أَنْتُمْ', label: 'You (m.p.)', form: `تَ${stem}${r3}ُونَ` },
      { pronoun: 'أَنْتِ', label: 'You (f.s.)', form: `تَ${stem}${r3}ِينَ` },
      { pronoun: 'أَنْتُنَّ', label: 'You (f.p.)', form: `تَ${stem}${r3}ْنَ` },
      { pronoun: 'أَنَا', label: 'I', form: `أَ${stem}${r3}ُ` },
      { pronoun: 'نَحْنُ', label: 'We', form: `نَ${stem}${r3}ُ` }
    ];

    const imperative = [
      { pronoun: 'أَنْتَ', label: 'You (m.s.)', form: `${impHamza}${stem}${r3}ْ` },
      { pronoun: 'أَنْتُمَا', label: 'You 2', form: `${impHamza}${stem}${r3}َا` },
      { pronoun: 'أَنْتُمْ', label: 'You (m.p.)', form: `${impHamza}${stem}${r3}ُوا` },
      { pronoun: 'أَنْتِ', label: 'You (f.s.)', form: `${impHamza}${stem}${r3}ِي` },
      { pronoun: 'أَنْتُنَّ', label: 'You (f.p.)', form: `${impHamza}${stem}${r3}ْنَ` }
    ];

    return { past, present, imperative };
  }

  function renderSarfPresets() {
    const host = $('sarfPresets');
    host.innerHTML = '';
    sarfPresets.forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sarf-preset-btn' + (activeSarf.root === item.root ? ' active' : '');
      btn.innerHTML = `<span class="ar">${item.root}</span>${item.meaning}`;
      btn.addEventListener('click', () => {
        activeSarf = { ...item };
        $('sarfRootInput').value = item.root;
        $('sarfPatternSelect').value = item.pattern;
        renderSarfPresets();
        renderSarfOutput();
      });
      host.appendChild(btn);
    });
  }

  function renderSarfDrill(conj) {
    const pool = [...conj.past.map(x => ({ ...x, tense: 'Past (الماضي)' })), ...conj.present.map(x => ({ ...x, tense: 'Present (المضارع)' }))];
    const target = pool[Math.floor(Math.random() * pool.length)];
    const distractors = pool.filter(x => x.form !== target.form).sort(() => Math.random() - 0.5).slice(0, 3);
    const options = [target, ...distractors].sort(() => Math.random() - 0.5);

    const out = $('sarfOutput');
    out.innerHTML = `
      <div class="sarf-drill-card">
        <div class="sarf-drill-prompt">
          Pick the <strong>${esc(target.tense)}</strong> form for<br>
          <span class="arabic-text" style="font-size:24px;color:#fff">${esc(target.pronoun)}</span> (${esc(target.label)})
          ${activeSarf.meaning ? `— <em>${esc(activeSarf.meaning)}</em>` : ''}
        </div>
        <div class="sarf-drill-options" id="sarfDrillOptions"></div>
        <div id="sarfDrillFeedback" style="margin-top:12px;font-size:12px;color:#b9c0cf"></div>
        <button type="button" class="mini-action-btn primary" id="sarfNextDrillBtn" style="margin-top:12px">Next Question →</button>
      </div>
    `;

    const optHost = $('sarfDrillOptions');
    options.forEach(opt => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quiz-option-btn ar';
      btn.textContent = opt.form;
      btn.addEventListener('click', () => {
        optHost.querySelectorAll('button').forEach(b => { b.disabled = true; });
        if (opt.form === target.form) {
          btn.classList.add('correct');
          $('sarfDrillFeedback').innerHTML = `<span style="color:#62d6a4">✓ Correct!</span> ${esc(target.pronoun)} = ${esc(target.form)}`;
        } else {
          btn.classList.add('wrong');
          optHost.querySelectorAll('button').forEach(b => { if (b.textContent === target.form) b.classList.add('correct'); });
          $('sarfDrillFeedback').innerHTML = `<span style="color:#f27c7c">Not quite.</span> Correct answer: <strong>${esc(target.form)}</strong>`;
        }
      });
      optHost.appendChild(btn);
    });
    $('sarfNextDrillBtn').addEventListener('click', () => renderSarfDrill(conj));
  }

  function renderSarfOutput() {
    const conj = conjugateVerb(activeSarf.root, activeSarf.pattern);
    if (activeTense === 'drill') {
      renderSarfDrill(conj);
      return;
    }
    const rows = conj[activeTense] || conj.past;
    const htmlRows = rows.map(r => `
      <tr>
        <td class="pronoun-cell">${esc(r.pronoun)}</td>
        <td class="translit-cell">${esc(r.label)}</td>
        <td class="ar-cell">${esc(r.form)}</td>
      </tr>
    `).join('');
    $('sarfOutput').innerHTML = `
      <table class="sarf-table">
        <thead><tr><th>Pronoun</th><th>Meaning</th><th style="text-align:right">Conjugation</th></tr></thead>
        <tbody>${htmlRows}</tbody>
      </table>
    `;
  }

  $('sarfGenerateBtn').addEventListener('click', () => {
    const raw = $('sarfRootInput').value.trim();
    const letters = extractRootLetters(raw).join('');
    activeSarf = { root: letters, pattern: $('sarfPatternSelect').value, meaning: '' };
    renderSarfPresets();
    renderSarfOutput();
  });

  document.querySelectorAll('.tense-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tense-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeTense = btn.dataset.tense;
      renderSarfOutput();
    });
  });

  $('sarfRootInput').value = activeSarf.root;
  $('sarfPatternSelect').value = activeSarf.pattern;
  renderSarfPresets();
  renderSarfOutput();

  // 3. Nahw & I'rab quick ref
  const nahwRules = [
    {
      title: 'Jumlah Ismiyyah (Nominal Sentence)',
      arTitle: 'الجُمْلَةُ الاسْمِيَّةُ',
      desc: 'Starts with a noun. Its two pillars are the Mubtada\' (subject) and Khabar (predicate). Both are Marfū\' (dammah ending).',
      exampleAr: 'الْكِتَابُ جَدِيدٌ',
      exampleEn: 'al-kitābu jadīdun — "The book is new." (Mubtada\' + Khabar)'
    },
    {
      title: 'Jumlah Fi\'liyyah (Verbal Sentence)',
      arTitle: 'الجُمْلَةُ الفِعْلِيَّةُ',
      desc: 'Starts with a verb (فعل) followed by the doer/subject (فاعل, marfū\'). The verb matches the gender of the Fā\'il.',
      exampleAr: 'ذَهَبَتِ الطَّالِبَةُ إِلَى الْمَدْرَسَةِ',
      exampleEn: 'dhahabati ṭ-ṭālibatu ila l-madrasati — "The female student went to the school."'
    },
    {
      title: 'Three Case Endings (I\'rab)',
      arTitle: 'الرَّفْعُ وَالنَّصْبُ وَالجَرُّ',
      desc: 'Marfū\' (ـُ / ـٌ) = subject/doer. Manṣūb (ـَ / ـً) = direct object (مفعول به). Majrūr (ـِ / ـٍ) = after a preposition or mudāf ilayh.',
      exampleAr: 'قَرَأَ الطَّالِبُ الْكِتَابَ فِي الْبَيْتِ',
      exampleEn: 'الطَّالِبُ (marfū\') • الْكِتَابَ (manṣūb) • الْبَيْتِ (majrūr)'
    },
    {
      title: 'Huruf al-Jarr (Prepositions)',
      arTitle: 'حُرُوفُ الجَرِّ',
      desc: 'Prepositions like فِي (in), عَلَى (on), إِلَى (to), مِنْ (from), بِـ (with), لِـ (for) make the following noun Majrūr (kasrah).',
      exampleAr: 'الْقَلَمُ عَلَى الْمَكْتَبِ',
      exampleEn: 'al-qalamu \'ala l-maktabi — "The pen is on the desk."'
    },
    {
      title: 'Demonstrative Pronouns (Near & Far)',
      arTitle: 'أَسْمَاءُ الإِشَارَةِ',
      desc: 'Near: هٰذَا (m.s.), هٰذِهِ (f.s. / non-human pl.), هٰؤُلَاءِ (human pl.). Far: ذٰلِكَ (m.s.), تِلْكَ (f.s.), أُولٰئِكَ (human pl.).',
      exampleAr: 'هٰؤُلَاءِ طُلَّابٌ وَأُولٰئِكَ مُدَرِّسُونَ',
      exampleEn: '"These are students and those are teachers."'
    },
    {
      title: 'Sound vs Broken Plurals',
      arTitle: 'الجَمْعُ السَّالِمُ وَجَمْعُ التَّكْسِيرِ',
      desc: 'Sound Masc. adds ـُونَ (مُسْلِمُونَ). Sound Fem. adds ـَاتٌ (مُسْلِمَاتٌ). Broken plural changes the word pattern (كِتَابٌ ← كُتُبٌ). Non-human plurals are grammatically feminine singular!',
      exampleAr: 'هٰذِهِ كُتُبٌ مُفِيدَةٌ',
      exampleEn: '"These are beneficial books." (uses feminine singular هٰذِهِ & مُفِيدَةٌ)'
    },
    {
      title: 'Idafah (Possessive Structure)',
      arTitle: 'الإِضَافَةُ',
      desc: 'Mudāf (first noun) has NO ال and NO tanwīn. Mudāf Ilayh (second noun) is always Majrūr (kasrah).',
      exampleAr: 'كِتَابُ الطَّالِبِ جَدِيدٌ',
      exampleEn: 'kitābu ṭ-ṭālibi jadīdun — "The student\'s book is new."'
    },
    {
      title: 'Active & Passive Voice (Ma\'lum / Majhul)',
      arTitle: 'المَعْلُومُ وَالمَجْهُولُ',
      desc: 'For past passive (مجهول), put dammah on the first letter and kasrah before the last: كَتَبَ ← كُتِبَ (it was written).',
      exampleAr: 'كُتِبَ الدَّرْسُ',
      exampleEn: 'kutiba d-darsu — "The lesson was written." (الدَّرْسُ is Nā\'ib al-Fā\'il, marfū\')'
    }
  ];

  function renderNahwCards(filter = '') {
    const q = filter.trim().toLowerCase();
    const list = nahwRules.filter(r =>
      !q || `${r.title} ${r.arTitle} ${r.desc} ${r.exampleAr} ${r.exampleEn}`.toLowerCase().includes(q)
    );
    $('nahwCards').innerHTML = list.length ? list.map(r => `
      <article class="nahw-card">
        <div class="nahw-card-head">
          <h3>${esc(r.title)}</h3>
          <span class="ar-title">${esc(r.arTitle)}</span>
        </div>
        <p>${esc(r.desc)}</p>
        <div class="nahw-example">
          <span class="ar-ex">${esc(r.exampleAr)}</span>
          <span>${esc(r.exampleEn)}</span>
        </div>
      </article>
    `).join('') : '<div class="empty-list">No grammar cards match your search.</div>';
  }

  $('nahwSearchInput').addEventListener('input', e => renderNahwCards(e.target.value));
  renderNahwCards();

  // 4. Flashcards & quiz
  const baseCards = [
    { id: 'l1', deck: 'Lugha Class', ar: 'هٰؤُلَاءِ', translit: 'hā\'ulā\'i', meaning: 'These (human plural)', exAr: 'هٰؤُلَاءِ طُلَّابٌ جُدُدٌ', exEn: 'These are new students.' },
    { id: 'l2', deck: 'Lugha Class', ar: 'أُولٰئِكَ', translit: 'ulā\'ika', meaning: 'Those (human plural)', exAr: 'أُولٰئِكَ مُهَنْدِسُونَ', exEn: 'Those are engineers.' },
    { id: 'l3', deck: 'Lugha Class', ar: 'بَعْضُ', translit: 'ba\'ḍu', meaning: 'Some of', exAr: 'بَعْضُهُمْ طُلَّابٌ', exEn: 'Some of them are students.' },
    { id: 'l4', deck: 'Lugha Class', ar: 'الَّتِي', translit: 'allatī', meaning: 'Who / Which (fem. sing.)', exAr: 'الطَّالِبَةُ الَّتِي خَرَجَتْ', exEn: 'The female student who left.' },
    { id: 'l5', deck: 'Lugha Class', ar: 'أُحِبُّ', translit: 'uḥibbu', meaning: 'I love / I like', exAr: 'أُحِبُّ اللُّغَةَ الْعَرَبِيَّةَ', exEn: 'I love the Arabic language.' },
    { id: 'l6', deck: 'Lugha Class', ar: 'طُلَّابٌ', translit: 'ṭullābun', meaning: 'Students (broken plural of طَالِبٌ)', exAr: 'الطُّلَّابُ فِي الْفَصْلِ', exEn: 'The students are in the classroom.' },
    { id: 'l7', deck: 'Lugha Class', ar: 'كُتُبٌ', translit: 'kutubun', meaning: 'Books (broken plural of كِتَابٌ)', exAr: 'هٰذِهِ كُتُبٌ جَدِيدَةٌ', exEn: 'These are new books.' },
    { id: 's1', deck: 'Sarf Class', ar: 'ذَهَبُوا', translit: 'dhahabū', meaning: 'They (masc. pl.) went', exAr: 'ذَهَبُوا إِلَى الْمَسْجِدِ', exEn: 'They went to the mosque.' },
    { id: 's2', deck: 'Sarf Class', ar: 'ذَهَبْنَ', translit: 'dhahabna', meaning: 'They (fem. pl.) went', exAr: 'الطَّالِبَاتُ ذَهَبْنَ', exEn: 'The female students went.' },
    { id: 's3', deck: 'Sarf Class', ar: 'ذَهَبَتْ', translit: 'dhahabat', meaning: 'She went', exAr: 'ذَهَبَتْ أُمِّي إِلَى السُّوقِ', exEn: 'My mother went to the market.' },
    { id: 's4', deck: 'Sarf Class', ar: 'الْمَاضِي', translit: 'al-māḍī', meaning: 'Past tense verb', exAr: 'كَتَبَ — فِعْلٌ مَاضٍ', exEn: 'Kataba (he wrote) is a past tense verb.' },
    { id: 's5', deck: 'Sarf Class', ar: 'الْمُضَارِعُ', translit: 'al-muḍāri\'', meaning: 'Present / future tense verb', exAr: 'يَكْتُبُ — فِعْلٌ مُضَارِعٌ', exEn: 'Yaktubu (he writes) is a present tense verb.' },
    { id: 's6', deck: 'Sarf Class', ar: 'فِعْلُ الأَمْرِ', translit: 'fi\'l al-amr', meaning: 'Imperative (command) verb', exAr: 'اُكْتُبْ دَرْسَكَ', exEn: 'Write your lesson!' },
    { id: 'n1', deck: 'Nahw Class', ar: 'فَاعِلٌ', translit: 'fā\'ilun', meaning: 'Subject / Doer of a verb (always Marfū\')', exAr: 'جَلَسَ الطَّالِبُ', exEn: 'The student (fā\'il) sat.' },
    { id: 'n2', deck: 'Nahw Class', ar: 'مَفْعُولٌ بِهِ', translit: 'maf\'ūlun bihi', meaning: 'Direct object (always Manṣūb)', exAr: 'قَرَأْتُ الْكِتَابَ', exEn: 'I read the book (maf\'ūl bihi).' },
    { id: 'n3', deck: 'Nahw Class', ar: 'مَصْدَرٌ', translit: 'maṣdarun', meaning: 'Verbal noun (origin/launch-pad)', exAr: 'ذَهَابٌ / كِتَابَةٌ', exEn: 'Going / Writing.' },
    { id: 'n4', deck: 'Nahw Class', ar: 'حَرْفُ جَرٍّ', translit: 'ḥarf jarr', meaning: 'Preposition (causes kasrah)', exAr: 'فِي، عَلَى، مِنْ، إِلَى', exEn: 'In, on, from, to.' },
    { id: 'n5', deck: 'Nahw Class', ar: 'مُبْتَدَأٌ وَخَبَرٌ', translit: 'mubtada\' wa khabar', meaning: 'Subject & predicate of a nominal sentence', exAr: 'الْبَيْتُ كَبِيرٌ', exEn: 'The house is big.' },
    { id: 'f1', deck: 'Fiqh Class', ar: 'فَرْضٌ', translit: 'farḍun', meaning: 'Obligatory act (established by decisive proof)', exAr: 'الصَّلَاةُ فَرْضٌ', exEn: 'Prayer is obligatory.' },
    { id: 'f2', deck: 'Fiqh Class', ar: 'وَاجِبٌ', translit: 'wājibun', meaning: 'Necessary / Required act', exAr: 'صَلَاةُ الْوِتْرِ وَاجِبَةٌ', exEn: 'Witr prayer (in Hanafi fiqh).' },
    { id: 'f3', deck: 'Fiqh Class', ar: 'سُنَّةٌ مُؤَكَّدَةٌ', translit: 'sunnah mu\'akkadah', meaning: 'Emphasized prophetic practice', exAr: 'سُنَّةُ الْفَجْرِ', exEn: 'The two rak\'ahs before Fajr.' },
    { id: 'f4', deck: 'Fiqh Class', ar: 'طَهَارَةٌ', translit: 'ṭahāratun', meaning: 'Ritual purity & cleanliness', exAr: 'الطُّهُورُ شَطْرُ الإِيمَانِ', exEn: 'Purity is half of faith.' }
  ];

  let customCards = [];
  let masteredMap = {};
  try { customCards = JSON.parse(localStorage.getItem('mahad-custom-flashcards-v1') || '[]') || []; } catch (_) {}
  try { masteredMap = JSON.parse(localStorage.getItem('mahad-mastered-flashcards-v1') || '{}') || {}; } catch (_) {}

  let fcDeck = 'all';
  let fcIndex = 0;
  let fcMode = 'cards';

  function getActiveCards() {
    const all = [...baseCards, ...customCards];
    if (fcDeck === 'all') return all;
    return all.filter(c => c.deck === fcDeck);
  }

  function renderFlashcard() {
    const cards = getActiveCards();
    const cardEl = $('flashcard');
    cardEl.classList.remove('flipped');
    if (!cards.length) {
      $('fcCounter').textContent = '0 cards';
      $('fcMasteredCount').textContent = '0 mastered';
      $('fcCardTag').textContent = fcDeck;
      $('fcCardArabic').textContent = 'لا توجد بطاقات';
      $('fcCardTranslit').textContent = 'Click "+ New" to create your first custom card!';
      $('fcCardMeaning').textContent = 'No cards in this deck yet';
      $('fcCardExample').textContent = '';
      $('fcCardExampleEn').textContent = '';
      return;
    }
    if (fcIndex >= cards.length) fcIndex = 0;
    if (fcIndex < 0) fcIndex = cards.length - 1;

    const c = cards[fcIndex];
    const masteredCount = cards.filter(x => masteredMap[x.id]).length;
    $('fcCounter').textContent = `Card ${fcIndex + 1} of ${cards.length}` + (masteredMap[c.id] ? ' • ✓ Mastered' : '');
    $('fcMasteredCount').textContent = `${masteredCount}/${cards.length} mastered`;
    $('fcCardTag').textContent = c.deck;
    $('fcCardTagBack').textContent = c.deck;
    $('fcCardArabic').textContent = c.ar;
    $('fcCardTranslit').textContent = c.translit || '';
    $('fcCardMeaning').textContent = c.meaning;
    $('fcCardExample').textContent = c.exAr || '';
    $('fcCardExampleEn').textContent = c.exEn || '';
  }

  function renderFlashcardQuiz() {
    const cards = getActiveCards();
    const host = $('fcQuizView');
    if (cards.length < 4) {
      host.innerHTML = '<div class="empty-list">Need at least 4 cards in this deck to start a multiple-choice quiz. Switch to "All Subjects" or add more cards.</div>';
      return;
    }
    const target = cards[Math.floor(Math.random() * cards.length)];
    const distractors = cards.filter(x => x.id !== target.id).sort(() => Math.random() - 0.5).slice(0, 3);
    const options = [target, ...distractors].sort(() => Math.random() - 0.5);

    host.innerHTML = `
      <div class="sarf-drill-card">
        <div style="font-size:10.5px;color:#a78bfa;font-weight:700;text-transform:uppercase;margin-bottom:8px">${esc(target.deck)} Quiz</div>
        <div class="fc-arabic" dir="rtl" style="margin-bottom:6px">${esc(target.ar)}</div>
        <div style="font-size:12px;color:#9ba3b4;margin-bottom:14px">${esc(target.translit || '')}</div>
        <div class="sarf-drill-options" style="grid-template-columns:1fr" id="fcQuizOptions"></div>
        <div id="fcQuizFeedback" style="margin-top:12px;font-size:12px"></div>
        <button type="button" class="mini-action-btn primary" id="fcNextQuizBtn" style="margin-top:12px">Next Question →</button>
      </div>
    `;
    const optHost = $('fcQuizOptions');
    options.forEach(opt => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quiz-option-btn';
      btn.textContent = opt.meaning;
      btn.addEventListener('click', () => {
        optHost.querySelectorAll('button').forEach(b => { b.disabled = true; });
        if (opt.id === target.id) {
          btn.classList.add('correct');
          $('fcQuizFeedback').innerHTML = `<span style="color:#62d6a4">✓ Spot on!</span>`;
        } else {
          btn.classList.add('wrong');
          optHost.querySelectorAll('button').forEach(b => { if (b.textContent === target.meaning) b.classList.add('correct'); });
          $('fcQuizFeedback').innerHTML = `<span style="color:#f27c7c">Answer:</span> ${esc(target.meaning)}`;
        }
      });
      optHost.appendChild(btn);
    });
    $('fcNextQuizBtn').addEventListener('click', renderFlashcardQuiz);
  }

  $('flashcard').addEventListener('click', () => $('flashcard').classList.toggle('flipped'));
  $('flashcard').addEventListener('keydown', e => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); $('flashcard').classList.toggle('flipped'); }
  });
  $('fcPrevBtn').addEventListener('click', () => { fcIndex--; renderFlashcard(); });
  $('fcNextBtn').addEventListener('click', () => { fcIndex++; renderFlashcard(); });
  $('fcMasteredBtn').addEventListener('click', () => {
    const cards = getActiveCards();
    if (!cards[fcIndex]) return;
    masteredMap[cards[fcIndex].id] = true;
    try { localStorage.setItem('mahad-mastered-flashcards-v1', JSON.stringify(masteredMap)); } catch (_) {}
    fcIndex++;
    renderFlashcard();
  });
  $('fcStillLearningBtn').addEventListener('click', () => {
    const cards = getActiveCards();
    if (!cards[fcIndex]) return;
    delete masteredMap[cards[fcIndex].id];
    try { localStorage.setItem('mahad-mastered-flashcards-v1', JSON.stringify(masteredMap)); } catch (_) {}
    fcIndex++;
    renderFlashcard();
  });

  $('fcDeckSelect').addEventListener('change', e => {
    fcDeck = e.target.value;
    fcIndex = 0;
    if (fcMode === 'cards') renderFlashcard(); else renderFlashcardQuiz();
  });

  $('fcModeCardsBtn').addEventListener('click', () => {
    fcMode = 'cards';
    $('fcModeCardsBtn').classList.add('active');
    $('fcModeQuizBtn').classList.remove('active');
    $('fcCardView').hidden = false;
    $('fcQuizView').hidden = true;
    renderFlashcard();
  });
  $('fcModeQuizBtn').addEventListener('click', () => {
    fcMode = 'quiz';
    $('fcModeQuizBtn').classList.add('active');
    $('fcModeCardsBtn').classList.remove('active');
    $('fcCardView').hidden = true;
    $('fcQuizView').hidden = false;
    renderFlashcardQuiz();
  });

  $('fcAddToggleBtn').addEventListener('click', () => { $('fcAddForm').hidden = !$('fcAddForm').hidden; });
  $('fcCancelAddBtn').addEventListener('click', () => { $('fcAddForm').hidden = true; });
  $('fcAddForm').addEventListener('submit', e => {
    e.preventDefault();
    const card = {
      id: 'c-' + Date.now(),
      deck: 'Custom',
      ar: $('fcNewArabic').value.trim(),
      translit: $('fcNewTranslit').value.trim(),
      meaning: $('fcNewMeaning').value.trim(),
      exAr: '',
      exEn: ''
    };
    customCards.push(card);
    try { localStorage.setItem('mahad-custom-flashcards-v1', JSON.stringify(customCards)); } catch (_) {}
    e.target.reset();
    $('fcAddForm').hidden = true;
    $('fcDeckSelect').value = 'Custom';
    fcDeck = 'Custom';
    fcIndex = getActiveCards().length - 1;
    renderFlashcard();
    window.MAHAD_APP?.showToast('Custom flashcard saved ✓');
  });

  renderFlashcard();
  updateTutorContext();

  window.MAHAD_STUDY = { openStudio, closeStudio, toggleStudio };
})();
