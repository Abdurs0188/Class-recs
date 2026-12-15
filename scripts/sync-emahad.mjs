#!/usr/bin/env node
/**
 * weekly emahad BBB recordings sync (node 20+ fetch, no deps)
 * needs EMAHAD_USERNAME & EMAHAD_PASSWORD; EMAHAD_COURSE_URL / CLOUDFLARE_* are optional
 */

import fs from 'node:fs';
import path from 'node:path';

const baseUrl = 'https://campus.emahad.org';

// emahad BBB class pages (cmid = view.php?id=..., bn = activity id)
const targetClasses = [
  { name: 'Lugha Class', bn: '1894', cmid: '59500', url: `${baseUrl}/mod/bigbluebuttonbn/view.php?id=59500`, match: /lugha/i },
  { name: 'Sarf Class', bn: '1890', cmid: '59488', url: `${baseUrl}/mod/bigbluebuttonbn/view.php?id=59488`, match: /sarf/i },
  { name: 'Nahw Class', bn: '1892', cmid: '59493', url: `${baseUrl}/mod/bigbluebuttonbn/view.php?id=59493`, match: /nahw/i },
  { name: 'Fiqh Class', bn: '1893', cmid: '59497', url: `${baseUrl}/mod/bigbluebuttonbn/view.php?id=59497`, match: /fiqh/i }
];

// simple cookie jar for MoodleSession
class CookieJar {
  constructor() { this.cookies = new Map(); }
  update(res) {
    const setCookies = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
    for (const raw of setCookies) {
      const pair = raw.split(';')[0];
      const idx = pair.indexOf('=');
      if (idx > 0) {
        this.cookies.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
      }
    }
  }
  header() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }
}

const jar = new CookieJar();

async function http(url, opts = {}) {
  const headers = {
    'User-Agent': 'Mahad-Course-Player-Sync/1.0',
    ...(opts.headers || {})
  };
  const cookie = jar.header();
  if (cookie) headers.Cookie = cookie;

  const res = await fetch(url, { ...opts, headers, redirect: 'manual' });
  jar.update(res);

  if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
    const nextUrl = new URL(res.headers.get('location'), url).toString();
    return http(nextUrl, { method: 'GET' });
  }
  return res;
}

function decodeHtml(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function loginToEmahad(username, password) {
  console.log('1. Fetching eMahad login page…');
  const loginPageRes = await http(`${baseUrl}/login/index.php`);
  const loginHtml = await loginPageRes.text();

  const tokenMatch = loginHtml.match(/name="logintoken"\s+value="([^"]+)"/i)
    || loginHtml.match(/value="([^"]+)"\s+name="logintoken"/i);
  const logintoken = tokenMatch ? tokenMatch[1] : '';

  const form = new URLSearchParams({
    anchor: '',
    logintoken,
    username,
    password
  });

  console.log('2. Signing in to eMahad Campus…');
  const postRes = await http(`${baseUrl}/login/index.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString()
  });
  const body = await postRes.text();

  if (body.includes('loginerrors') || body.includes('Invalid login')) {
    throw new Error('eMahad login failed. Double-check EMAHAD_USERNAME and EMAHAD_PASSWORD secrets.');
  }

  const sesskeyMatch = body.match(/"sesskey"\s*:\s*"([^"]+)"/) || body.match(/sesskey=([a-zA-Z0-9]+)/);
  console.log('   Signed in successfully.');
  return { html: body, sesskey: sesskeyMatch ? sesskeyMatch[1] : null };
}

function parseRecordingsFromHtml(html, category, defaultBn) {
  const found = [];
  const seen = new Set();

  // find BBB playback urls in html or json
  const urlRegex = /(?:https?:\/\/campus\.emahad\.org)?\/mod\/bigbluebuttonbn\/bbb_view\.php\?[^"'\s<>\\]+/gi;
  let match;
  while ((match = urlRegex.exec(html)) !== null) {
    const cleanUrl = match[0]
      .replace(/&amp;/g, '&')
      .replace(/\\\//g, '/');
    const fullUrl = cleanUrl.startsWith('http') ? cleanUrl : `${baseUrl}${cleanUrl}`;
    const ridMatch = fullUrl.match(/[?&]rid=(\d+)/i);
    if (!ridMatch) continue;
    const rid = ridMatch[1];
    if (seen.has(rid)) continue;
    seen.add(rid);

    // grab nearby html/row text for title, desc, date, duration
    const start = Math.max(0, match.index - 1200);
    const end = Math.min(html.length, match.index + 1200);
    const snippet = html.slice(start, end);

    const dateMatch = snippet.match(/\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),\s+[A-Z][a-z]+\s+\d{1,2},\s+\d{4}\b/);
    const durMatch = snippet.match(/(\d{1,3})\s*(?:min|minutes)/i);
    const nameMatch = snippet.match(/data-recording-name="([^"]+)"/i)
      || snippet.match(/"name"\s*:\s*"([^"]{2,120})"/i);
    const descMatch = snippet.match(/"description"\s*:\s*"([^"]{2,240})"/i);

    found.push({
      id: rid,
      title: nameMatch ? decodeHtml(nameMatch[1]) : category,
      description: descMatch ? decodeHtml(descMatch[1]) : '',
      date: dateMatch ? dateMatch[0] : '',
      durationMinutes: durMatch ? Number(durMatch[1]) : 40,
      url: fullUrl.includes('bn=') ? fullUrl : `${baseUrl}/mod/bigbluebuttonbn/bbb_view.php?action=play&bn=${defaultBn}&rid=${rid}&rtype=presentation`,
      category
    });
  }
  return found;
}

function parseMoodleTableData(tableDataStr, category, defaultBn) {
  const found = [];
  let rows;
  try {
    rows = typeof tableDataStr === 'string' ? JSON.parse(tableDataStr) : tableDataStr;
  } catch (_) {
    return [];
  }
  if (!Array.isArray(rows)) return [];

  for (const row of rows) {
    const playbackHtml = String(row.playback || row.preview || '');
    const urlMatch = playbackHtml.match(/(?:https?:\/\/campus\.emahad\.org)?\/mod\/bigbluebuttonbn\/bbb_view\.php\?[^"'\s<>\\]+/i);
    if (!urlMatch) continue;
    const cleanUrl = urlMatch[0].replace(/&amp;/g, '&').replace(/\\\//g, '/');
    const fullUrl = cleanUrl.startsWith('http') ? cleanUrl : `${baseUrl}${cleanUrl}`;
    const ridMatch = fullUrl.match(/[?&]rid=(\d+)/i);
    if (!ridMatch) continue;

    const title = decodeHtml(row.recording || row.name || '') || category;
    const description = decodeHtml(row.description || '');
    let dateStr = '';
    if (typeof row.date === 'number' && row.date > 1e9) {
      const ms = row.date > 1e12 ? row.date : row.date * 1000;
      dateStr = new Date(ms).toLocaleDateString('en-US', {
        weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC'
      });
    } else if (row.date) {
      dateStr = decodeHtml(row.date);
    }
    const durMatch = String(row.duration || '').match(/(\d+)/);

    found.push({
      id: ridMatch[1],
      title,
      description,
      date: dateStr,
      durationMinutes: durMatch ? Number(durMatch[1]) : 40,
      url: fullUrl.includes('bn=') ? fullUrl : `${baseUrl}/mod/bigbluebuttonbn/bbb_view.php?action=play&bn=${defaultBn}&rid=${ridMatch[1]}&rtype=presentation`,
      category
    });
  }
  return found;
}

async function fetchBbbTableAjax(bn, sesskey, category) {
  if (!sesskey) return [];

  // 1. moodle 4.x webservice ajax
  try {
    const wsUrl = `${baseUrl}/lib/ajax/service.php?sesskey=${encodeURIComponent(sesskey)}&info=mod_bigbluebuttonbn_get_recordings`;
    const res = await http(wsUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify([{
        index: 0,
        methodname: 'mod_bigbluebuttonbn_get_recordings',
        args: { bigbluebuttonbnid: Number(bn), tools: 'protect,unprotect,publish,unpublish,delete' }
      }])
    });
    if (res.ok) {
      const json = await res.json();
      const first = Array.isArray(json) ? json[0] : null;
      const tableData = first?.data?.tabledata?.data;
      if (tableData) {
        const parsed = parseMoodleTableData(tableData, category, bn);
        if (parsed.length) return parsed;
      }
      const rawText = JSON.stringify(json);
      const fallbackParsed = parseRecordingsFromHtml(rawText, category, bn);
      if (fallbackParsed.length) return fallbackParsed;
    }
  } catch (_) {}

  // 2. legacy moodle BBB ajax fallback
  try {
    const endpoint = `${baseUrl}/mod/bigbluebuttonbn/bbb_ajax.php?action=recording_info&bn=${bn}&sesskey=${encodeURIComponent(sesskey)}`;
    const res = await http(endpoint, { headers: { Accept: 'application/json' } });
    if (!res.ok) return [];
    const text = await res.text();
    return parseRecordingsFromHtml(text, category, bn);
  } catch (_) {
    return [];
  }
}

async function discoverTabLinks(startHtml, courseUrl) {
  const discovered = new Map();
  let html = startHtml;

  if (courseUrl) {
    const res = await http(courseUrl);
    html = await res.text();
  }

  // find links to BBB class tabs
  const linkRegex = /<a[^>]+href="([^"]*mod\/bigbluebuttonbn\/view\.php\?[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = linkRegex.exec(html)) !== null) {
    const href = decodeHtml(m[1]);
    const label = decodeHtml(m[2]);
    for (const cls of targetClasses) {
      if (cls.match.test(label) && !discovered.has(cls.name)) {
        discovered.set(cls.name, href.startsWith('http') ? href : `${baseUrl}${href}`);
      }
    }
  }
  return discovered;
}

async function enrichWithAi(newVideos) {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !apiToken || !newVideos.length) return newVideos;

  console.log(`4. Enriching ${newVideos.length} new recording(s) with free Cloudflare Workers AI…`);
  for (const v of newVideos) {
    if (v.description && v.description.length > 10) continue;
    try {
      const res = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/meta/llama-3.1-8b-instruct`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            messages: [
              { role: 'system', content: 'Write a very short (max 10 words) clean study subtitle for an Alim class recording. Reply with plain text only.' },
              { role: 'user', content: `Category: ${v.category}, Title: ${v.title}, Date: ${v.date}` }
            ],
            max_tokens: 40
          })
        }
      );
      if (res.ok) {
        const json = await res.json();
        const note = json?.result?.response?.trim();
        if (note) v.description = note;
      }
    } catch (_) {}
  }
  return newVideos;
}

async function resolveBbbId(viewUrl) {
  if (!viewUrl) return null;
  try {
    const res = await fetch(viewUrl, {
      headers: {
        'User-Agent': 'Mahad-Course-Player-Sync/1.0',
        ...(jar.header() ? { Cookie: jar.header() } : {})
      },
      redirect: 'manual'
    });
    const loc = res.headers.get('location') || '';
    const m = loc.match(/\/playback\/presentation\/[^/]+\/([a-z0-9-]+)(?:[/?#]|$)/i);
    return m ? m[1] : null;
  } catch (_) {
    return null;
  }
}

async function resolveMissingBbbIds(list) {
  const missing = list.filter(v => !v.bbbId && v.url);
  if (!missing.length) return 0;
  let resolved = 0;
  const batchSize = 15;
  for (let i = 0; i < missing.length; i += batchSize) {
    const chunk = missing.slice(i, i + batchSize);
    await Promise.all(
      chunk.map(async v => {
        const id = await resolveBbbId(v.url);
        if (id) {
          v.bbbId = id;
          resolved++;
        }
      })
    );
  }
  return resolved;
}

async function main() {
  const username = process.env.EMAHAD_USERNAME;
  const password = process.env.EMAHAD_PASSWORD;
  if (!username || !password) {
    console.error('Missing EMAHAD_USERNAME or EMAHAD_PASSWORD environment variables.');
    process.exit(1);
  }

  const rootDir = process.cwd();
  const jsonPath = path.join(rootDir, 'public', 'videos.json');
  const jsPath = path.join(rootDir, 'public', 'videos.js');
  const library = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const existingIds = new Set(library.videos.map(v => String(v.id)));

  const { html: homeHtml, sesskey } = await loginToEmahad(username, password);
  const discoveredTabs = await discoverTabLinks(homeHtml, process.env.EMAHAD_COURSE_URL);

  console.log('3. Scanning eMahad class tabs for recordings…');
  const newlyFound = [];

  for (const cls of targetClasses) {
    const tabUrl = cls.url || discoveredTabs.get(cls.name) || `${baseUrl}/mod/bigbluebuttonbn/view.php?b=${cls.bn}`;
    console.log(`   Checking ${cls.name}: ${tabUrl}`);
    const pageRes = await http(tabUrl);
    const pageHtml = await pageRes.text();

    let recs = parseRecordingsFromHtml(pageHtml, cls.name, cls.bn);
    if (!recs.length) {
      const pageSesskey = (pageHtml.match(/"sesskey"\s*:\s*"([^"]+)"/) || [])[1] || sesskey;
      recs = await fetchBbbTableAjax(cls.bn, pageSesskey, cls.name);
    }

    let addedForClass = 0;
    for (const r of recs) {
      if (!existingIds.has(String(r.id))) {
        existingIds.add(String(r.id));
        newlyFound.push(r);
        addedForClass++;
      }
    }
    console.log(`   -> Found ${recs.length} total, ${addedForClass} new.`);
  }

  if (newlyFound.length) {
    await enrichWithAi(newlyFound);
  }

  const allVideos = [...newlyFound, ...library.videos];
  const resolvedCount = await resolveMissingBbbIds(allVideos);
  if (resolvedCount > 0) {
    console.log(`Resolved bbbId for ${resolvedCount} recording(s).`);
  }

  if (!newlyFound.length && !resolvedCount) {
    console.log('No new recordings or missing slide IDs found. Catalog is up to date.');
    return;
  }

  // update timestamp and write videos.json + videos.js
  if (newlyFound.length) library.lastSyncedAt = new Date().toISOString();
  library.videos = allVideos;
  fs.writeFileSync(jsonPath, JSON.stringify(library, null, 2) + '\n', 'utf8');
  fs.writeFileSync(jsPath, 'window.MAHAD_LIBRARY = ' + JSON.stringify(library) + ';\n', 'utf8');

  console.log(`Saved ${newlyFound.length} new recording(s) and ${resolvedCount} slide ID(s) to videos.json and videos.js!`);
}

main().catch(err => {
  console.error('Sync error:', err.message);
  process.exit(1);
});
