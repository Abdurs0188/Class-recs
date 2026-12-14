// GET /api/slides?bbbId=<meetingId>
// fetches BBB shapes.svg + vector slide SVGs from ilmspacelb.emahad.org

const jsonHeaders = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: jsonHeaders });
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const bbbId = String(url.searchParams.get('bbbId') || '').trim();
  if (!/^[a-z0-9]{20,64}-\d{10,16}$/i.test(bbbId)) {
    return new Response(JSON.stringify({ error: 'Invalid bbbId.' }), { status: 400, headers: jsonHeaders });
  }

  const base = `https://ilmspacelb.emahad.org/presentation/${bbbId}`;
  try {
    const shapesRes = await fetch(`${base}/shapes.svg`);
    if (!shapesRes.ok) {
      return new Response(JSON.stringify({ error: 'Slides not found for this recording.' }), { status: 404, headers: jsonHeaders });
    }
    const shapesText = await shapesRes.text();
    const seen = new Set();
    const paths = [];
    const re = /presentation\/[^/"'\s]+\/svgs\/slide\d+\.svg/g;
    let m;
    while ((m = re.exec(shapesText)) !== null) {
      if (!seen.has(m[0])) {
        seen.add(m[0]);
        paths.push(m[0]);
      }
    }

    if (!paths.length) {
      return new Response(JSON.stringify({ error: 'No slides were used in this recording.' }), { status: 404, headers: jsonHeaders });
    }

    const slides = await Promise.all(
      paths.map(async p => {
        const res = await fetch(`${base}/${p}`);
        if (!res.ok) return null;
        return { path: p, svg: await res.text() };
      })
    );

    const valid = slides.filter(Boolean);
    if (!valid.length) {
      return new Response(JSON.stringify({ error: 'Could not load slide files.' }), { status: 502, headers: jsonHeaders });
    }

    return new Response(JSON.stringify({ bbbId, count: valid.length, slides: valid }), {
      status: 200,
      headers: { ...jsonHeaders, 'Cache-Control': 'public, max-age=86400' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: 'Failed to load slides.', detail: String(err?.message || err) }), {
      status: 502,
      headers: jsonHeaders
    });
  }
}
