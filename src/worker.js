// Cloudflare Worker with Static Assets + Free Workers AI (/api/ai-tutor)
// Static site files live in ./public and are served via env.ASSETS.

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

const DEFAULT_BILINGUAL_PROMPT =
  'This is an Islamic Alim class lecture in English with Arabic words, Quranic phrases, and grammar terms in the middle. ' +
  'Keep English in English and write Arabic terms in Arabic script, such as: ' +
  'بسم الله الرحمن الرحيم، الحمد لله، صلى الله عليه وسلم، مبتدأ، خبر، فعل، فاعل، مفعول به، حرف جر، اسم مجرور، مضاف، مضاف إليه، صرف، نحو، فقه، لغة، إعراب، مرفوع، منصوب، مجرور.';

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function handleTranscribe(request, env) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: JSON_HEADERS });
  }
  if (request.method === 'GET') {
    return new Response(
      JSON.stringify({ available: Boolean(env && env.AI), model: '@cf/openai/whisper-large-v3-turbo' }),
      { status: 200, headers: JSON_HEADERS }
    );
  }
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: JSON_HEADERS
    });
  }
  if (!env || !env.AI) {
    return new Response(
      JSON.stringify({ error: 'Cloudflare Workers AI binding (AI) is not configured.' }),
      { status: 503, headers: JSON_HEADERS }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return new Response(JSON.stringify({ error: 'Invalid JSON request.' }), {
      status: 400,
      headers: JSON_HEADERS
    });
  }

  const action = String(body?.action || 'transcribe');
  if (action === 'status') {
    return new Response(
      JSON.stringify({ available: true, model: '@cf/openai/whisper-large-v3-turbo' }),
      { status: 200, headers: JSON_HEADERS }
    );
  }

  if (action === 'polish') {
    const rawText = String(body?.text || '').trim().slice(0, 3500);
    if (!rawText) {
      return new Response(JSON.stringify({ error: 'Text is required.' }), {
        status: 400,
        headers: JSON_HEADERS
      });
    }
    const lesson = body?.lesson || null;
    const subjectHint = lesson
      ? `Class: ${lesson.category || ''} — "${lesson.title || ''}".`
      : 'Alim course class (Lugha, Sarf, Nahw, Fiqh).';
    const systemPrompt = [
      'You clean up bilingual English + Arabic transcripts from an Islamic Alim class.',
      subjectHint,
      'Rules:',
      '- Preserve the speaker\'s English sentences faithfully. Do NOT summarize or omit content.',
      '- Convert any obviously misheard or phonetic Arabic Islamic/grammar words in the middle of English sentences into accurate Arabic script with harakat (tashkeel).',
      '- Add clean harakat (tashkeel) to existing Arabic words and phrases.',
      '- Fix obvious punctuation and capitalization in English.',
      '- Return ONLY the cleaned bilingual transcript text with no intro or commentary.'
    ].join('\n');
    try {
      let result;
      try {
        result = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: rawText }
          ],
          max_tokens: 900,
          temperature: 0.2
        });
      } catch (_) {
        result = await env.AI.run('@cf/meta/llama-3.1-8b-instruct-fp8', {
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: rawText }
          ],
          max_tokens: 900,
          temperature: 0.2
        });
      }
      const polished = String(result?.response || result?.result?.response || '').trim();
      if (!polished) {
        return new Response(JSON.stringify({ error: 'No polish result returned.' }), {
          status: 502,
          headers: JSON_HEADERS
        });
      }
      return new Response(JSON.stringify({ text: polished }), { status: 200, headers: JSON_HEADERS });
    } catch (err) {
      return new Response(
        JSON.stringify({ error: 'Polish request failed.', detail: String(err?.message || err) }),
        { status: 502, headers: JSON_HEADERS }
      );
    }
  }

  const audioBase64 = String(body?.audio || '').trim();
  if (!audioBase64) {
    return new Response(JSON.stringify({ error: 'Base64 audio payload is required.' }), {
      status: 400,
      headers: JSON_HEADERS
    });
  }
  if (audioBase64.length > 8_500_000) {
    return new Response(
      JSON.stringify({ error: 'Audio chunk is too large. Please keep chunks under 6 MB.' }),
      { status: 413, headers: JSON_HEADERS }
    );
  }

  const lesson = body?.lesson || null;
  const customHint = lesson ? ` Current class: ${lesson.category || ''} — ${lesson.title || ''}.` : '';
  const initialPrompt = (String(body?.prompt || '').trim() || DEFAULT_BILINGUAL_PROMPT + customHint).slice(0, 600);

  try {
    const turboResult = await env.AI.run('@cf/openai/whisper-large-v3-turbo', {
      audio: audioBase64,
      task: 'transcribe',
      initial_prompt: initialPrompt,
      vad_filter: true
    });
    const text = String(turboResult?.text || turboResult?.result?.text || '').trim();
    const segments = Array.isArray(turboResult?.segments) ? turboResult.segments : [];
    const language = turboResult?.transcription_info?.language || turboResult?.language || 'mixed';
    return new Response(
      JSON.stringify({ text, segments, language, model: '@cf/openai/whisper-large-v3-turbo' }),
      { status: 200, headers: JSON_HEADERS }
    );
  } catch (turboErr) {
    try {
      const bytes = base64ToUint8Array(audioBase64);
      const fallbackResult = await env.AI.run('@cf/openai/whisper', { audio: Array.from(bytes) });
      const text = String(fallbackResult?.text || fallbackResult?.result?.text || '').trim();
      return new Response(
        JSON.stringify({ text, segments: [], language: 'mixed', model: '@cf/openai/whisper' }),
        { status: 200, headers: JSON_HEADERS }
      );
    } catch (fallbackErr) {
      return new Response(
        JSON.stringify({
          error: 'Workers AI transcription failed.',
          detail: String(turboErr?.message || fallbackErr?.message || turboErr)
        }),
        { status: 502, headers: JSON_HEADERS }
      );
    }
  }
}

async function handleAiTutor(request, env) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: JSON_HEADERS });
  }
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: JSON_HEADERS
    });
  }
  if (!env || !env.AI) {
    return new Response(
      JSON.stringify({ error: 'Cloudflare Workers AI binding (AI) is not configured.' }),
      { status: 503, headers: JSON_HEADERS }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return new Response(JSON.stringify({ error: 'Invalid JSON request.' }), {
      status: 400,
      headers: JSON_HEADERS
    });
  }

  const userMessage = String(body?.message || '').trim().slice(0, 1200);
  if (!userMessage) {
    return new Response(JSON.stringify({ error: 'Message is required.' }), {
      status: 400,
      headers: JSON_HEADERS
    });
  }

  const lesson = body?.lesson || null;
  const note = String(body?.note || '').trim().slice(0, 600);
  const history = Array.isArray(body?.history) ? body.history.slice(-6) : [];

  const lessonContext = lesson
    ? `Current lesson: ${lesson.category || ''} — "${lesson.title || ''}"${lesson.description ? ` (Topics: ${lesson.description})` : ''}.`
    : 'Student is studying Alim course recordings (Lugha, Sarf, Nahw, Fiqh).';

  const systemPrompt = [
    'You are a friendly, accurate Classical & Madinah Arabic tutor helping a student in an Alim program (Lugha, Sarf, Nahw, and Fiqh).',
    lessonContext,
    note ? `Student's personal notes for this lesson: ${note}` : '',
    'Rules:',
    '- Always include full Arabic vowel marks (harakat / tashkeel) on Arabic words and example sentences.',
    '- Provide clear transliteration and concise English meanings.',
    '- Keep explanations structured, beginner-friendly, and concise (under 220 words unless asked for a full conjugation table).',
    '- For I\'rab questions, clearly name each word\'s role (Mubtada\', Khabar, Fi\'l, Fa\'il, Maf\'ul bihi, Harf Jarr, Ism Majrur) and case ending.'
  ].filter(Boolean).join('\n');

  const messages = [
    { role: 'system', content: systemPrompt },
    ...history
      .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map(m => ({ role: m.role, content: m.content.slice(0, 800) })),
    { role: 'user', content: userMessage }
  ];

  try {
    let result;
    try {
      result = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
        messages,
        max_tokens: 550,
        temperature: 0.4
      });
    } catch (_) {
      result = await env.AI.run('@cf/meta/llama-3.1-8b-instruct-fp8', {
        messages,
        max_tokens: 550,
        temperature: 0.4
      });
    }

    const reply = result?.response || result?.result?.response || '';
    if (!reply) {
      return new Response(JSON.stringify({ error: 'No response from AI model.' }), {
        status: 502,
        headers: JSON_HEADERS
      });
    }
    return new Response(JSON.stringify({ reply }), { status: 200, headers: JSON_HEADERS });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: 'Workers AI request failed.', detail: String(err?.message || err) }),
      { status: 502, headers: JSON_HEADERS }
    );
  }
}

async function handleFeedback(request, env) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: JSON_HEADERS });
  }
  if (request.method === 'GET') {
    const directSubmit = Boolean(env && (env.GITHUB_FEEDBACK_TOKEN || env.DISCORD_WEBHOOK_URL));
    return new Response(JSON.stringify({ directSubmit }), { status: 200, headers: JSON_HEADERS });
  }
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: JSON_HEADERS });
  }

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return new Response(JSON.stringify({ error: 'Invalid JSON request.' }), { status: 400, headers: JSON_HEADERS });
  }

  if (String(body?.website || '').trim()) {
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: JSON_HEADERS });
  }

  const title = String(body?.title || body?.summary || '').trim().slice(0, 180);
  const issueBody = String(body?.body || body?.details || '').trim().slice(0, 4000);
  const label = String(body?.label || '').trim().slice(0, 40);
  if (!title || !issueBody) {
    return new Response(JSON.stringify({ error: 'Summary and details are required.' }), { status: 400, headers: JSON_HEADERS });
  }

  if (env && env.GITHUB_FEEDBACK_TOKEN) {
    const repo = String(env.GITHUB_FEEDBACK_REPO || 'Abdurs0188/Class-recs').trim();
    const ghRes = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GITHUB_FEEDBACK_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'Mahad-Course-Player-Feedback/1.0'
      },
      body: JSON.stringify({ title, body: issueBody, ...(label ? { labels: [label] } : {}) })
    });
    if (!ghRes.ok) {
      return new Response(JSON.stringify({ error: 'Failed to forward feedback to GitHub.' }), { status: 502, headers: JSON_HEADERS });
    }
    const created = await ghRes.json();
    return new Response(JSON.stringify({ ok: true, mode: 'github', issueUrl: created?.html_url || null }), { status: 200, headers: JSON_HEADERS });
  }

  if (env && env.DISCORD_WEBHOOK_URL) {
    const content = `**${title}**\n${issueBody}`.slice(0, 1950);
    const dRes = await fetch(env.DISCORD_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content })
    });
    if (!dRes.ok) {
      return new Response(JSON.stringify({ error: 'Failed to deliver feedback.' }), { status: 502, headers: JSON_HEADERS });
    }
    return new Response(JSON.stringify({ ok: true, mode: 'discord' }), { status: 200, headers: JSON_HEADERS });
  }

  return new Response(JSON.stringify({ ok: false, configured: false }), { status: 503, headers: JSON_HEADERS });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/ai-tutor') {
      return handleAiTutor(request, env);
    }
    if (url.pathname === '/api/transcribe') {
      return handleTranscribe(request, env);
    }
    if (url.pathname === '/api/feedback') {
      return handleFeedback(request, env);
    }
    return env.ASSETS.fetch(request);
  }
};
