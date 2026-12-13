// pages function for /api/feedback (lets ppl submit w/out logging into github)

const jsonHeaders = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

const defaultRepo = 'Abdurs0188/Class-recs';

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: jsonHeaders });
}

export async function onRequestGet({ env }) {
  const directSubmit = Boolean(env && (env.GITHUB_FEEDBACK_TOKEN || env.DISCORD_WEBHOOK_URL));
  return new Response(JSON.stringify({ directSubmit }), { status: 200, headers: jsonHeaders });
}

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return new Response(JSON.stringify({ error: 'Invalid JSON request.' }), {
      status: 400,
      headers: jsonHeaders
    });
  }

  // honeypot - silently ignore bots
  if (String(body?.website || '').trim()) {
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: jsonHeaders });
  }

  const title = String(body?.title || body?.summary || '').trim().slice(0, 180);
  const issueBody = String(body?.body || body?.details || '').trim().slice(0, 4000);
  const label = String(body?.label || '').trim().slice(0, 40);

  if (!title || !issueBody) {
    return new Response(JSON.stringify({ error: 'Summary and details are required.' }), {
      status: 400,
      headers: jsonHeaders
    });
  }

  if (env && env.GITHUB_FEEDBACK_TOKEN) {
    const repo = String(env.GITHUB_FEEDBACK_REPO || defaultRepo).trim();
    const ghRes = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GITHUB_FEEDBACK_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'Mahad-Course-Player-Feedback/1.0'
      },
      body: JSON.stringify({
        title,
        body: issueBody,
        ...(label ? { labels: [label] } : {})
      })
    });

    if (!ghRes.ok) {
      return new Response(JSON.stringify({ error: 'Failed to forward feedback to GitHub.' }), {
        status: 502,
        headers: jsonHeaders
      });
    }
    const created = await ghRes.json();
    return new Response(JSON.stringify({ ok: true, mode: 'github', issueUrl: created?.html_url || null }), {
      status: 200,
      headers: jsonHeaders
    });
  }

  if (env && env.DISCORD_WEBHOOK_URL) {
    const content = `**${title}**\n${issueBody}`.slice(0, 1950);
    const dRes = await fetch(env.DISCORD_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content })
    });
    if (!dRes.ok) {
      return new Response(JSON.stringify({ error: 'Failed to deliver feedback.' }), {
        status: 502,
        headers: jsonHeaders
      });
    }
    return new Response(JSON.stringify({ ok: true, mode: 'discord' }), { status: 200, headers: jsonHeaders });
  }

  return new Response(JSON.stringify({ ok: false, configured: false }), {
    status: 503,
    headers: jsonHeaders
  });
}
