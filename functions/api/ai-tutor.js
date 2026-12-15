// POST /api/ai-tutor (uses CF Workers AI, needs the AI binding in Pages settings)

const jsonHeaders = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: jsonHeaders });
}

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!env || !env.AI) {
    return new Response(
      JSON.stringify({
        error: 'Cloudflare Workers AI binding (AI) is not configured yet.'
      }),
      { status: 503, headers: jsonHeaders }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return new Response(JSON.stringify({ error: 'Invalid JSON request.' }), {
      status: 400,
      headers: jsonHeaders
    });
  }

  const userMessage = String(body?.message || '').trim().slice(0, 1200);
  if (!userMessage) {
    return new Response(JSON.stringify({ error: 'Message is required.' }), {
      status: 400,
      headers: jsonHeaders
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
        headers: jsonHeaders
      });
    }

    return new Response(JSON.stringify({ reply }), { status: 200, headers: jsonHeaders });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: 'Workers AI request failed.', detail: String(err?.message || err) }),
      { status: 502, headers: jsonHeaders }
    );
  }
}
