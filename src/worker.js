// Velvora Scanner Worker: serves the page from ./public and identifies garments at POST /api/scan.
// Uses Cloudflare Workers AI by default; set an ANTHROPIC_API_KEY secret to use Claude instead.
const MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';
const hits = new Map();

function prompt(cats){
  const list = cats.map(l => { const [n,h] = String(l).split('|'); return '- ' + n.trim() + (h && h.trim() ? ' (how to recognise: ' + h.trim() + ')' : ''); }).join('\n');
  return `You are a product scanner for Velvora, a ladies' undergarments shop. Look at the photo and decide which ONE category from this list best matches the main garment shown:
${list}

Rules:
- Choose the category name exactly as written in the list.
- If the photo does not show an undergarment, set is_undergarment to false.
- If two categories look very similar from this angle, give the best one and list the other in alternatives.
- confidence is 0-100 and honest; use lower numbers when the angle hides key details.
- color: the main colour in 1-2 words.
- note: one short tip for a better photo if confidence is under 70, else "".
Reply with ONLY this JSON, no other text:
{"is_undergarment":true,"category":"","confidence":0,"features":["short visible feature"],"alternatives":[{"category":"","confidence":0}],"color":"","note":""}`;
}

function toJSON(x){
  if (x && typeof x === 'object') return x;
  const m = String(x || '').match(/\{[\s\S]*\}/); if (!m) throw new Error('no json');
  return JSON.parse(m[0]);
}

async function viaClaude(env, p, dataUrl){
  const [meta, b64] = dataUrl.split(',');
  const r = await fetch('https://api.anthropic.com/v1/messages', { method:'POST', headers:{'x-api-key':env.ANTHROPIC_API_KEY,'anthropic-version':'2023-06-01','content-type':'application/json'},
    body: JSON.stringify({ model: env.CLAUDE_MODEL || 'claude-haiku-5-5', max_tokens: 400, messages:[{ role:'user', content:[{type:'image',source:{type:'base64',media_type:'image/jpeg',data:b64}},{type:'text',text:p}] }] }) });
  if (!r.ok) throw new Error('claude ' + r.status);
  const j = await r.json(); return toJSON(j.content?.[0]?.text);
}

async function viaWorkersAI(env, p, dataUrl){
  const r = await env.AI.run(MODEL, { messages:[{ role:'user', content:[{type:'text',text:p},{type:'image_url',image_url:{url:dataUrl}}] }], max_tokens: 400 });
  return toJSON(r.response ?? r.choices?.[0]?.message?.content);
}

// When deployed without static assets, serve ./public straight from this GitHub repo,
// so a push to main updates the live page within a few minutes.
const RAW = 'https://raw.githubusercontent.com/ahtashamsami/velvora-scanner/main/public';
const TYPES = { html: 'text/html; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json', js: 'text/javascript', css: 'text/css' };
async function fromGitHub(path) {
  if (path === '/' || path.endsWith('/')) path += 'index.html';
  if (!/^\/[\w\-\/]+\.(html|svg|png|webmanifest|js|css)$/.test(path)) path = '/index.html';
  const ext = path.split('.').pop();
  const r = await fetch(RAW + path, { cf: { cacheTtl: 120, cacheEverything: true } });
  if (!r.ok) return new Response('Not found', { status: 404 });
  return new Response(r.body, { headers: { 'content-type': TYPES[ext], 'cache-control': ext === 'html' ? 'no-cache' : 'public, max-age=3600' } });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/api/scan') {
      if (req.method !== 'POST' || req.headers.get('x-velvora') !== '1') return new Response('no', { status: 403 });
      const ip = req.headers.get('cf-connecting-ip') || 'x', now = Date.now();
      const h = (hits.get(ip) || []).filter(t => now - t < 60000); h.push(now); hits.set(ip, h);
      if (h.length > 30) return new Response('slow down', { status: 429 });
      let body; try { body = await req.json(); } catch { return new Response('bad', { status: 400 }); }
      const img = String(body.image || '');
      if (!img.startsWith('data:image/') || img.length > 3_000_000) return new Response('bad image', { status: 400 });
      const cats = Array.isArray(body.categories) && body.categories.length ? body.categories.slice(0, 80) : ['Bra', 'Panty'];
      try {
        const p = prompt(cats);
        const out = env.ANTHROPIC_API_KEY ? await viaClaude(env, p, img) : await viaWorkersAI(env, p, img);
        return Response.json(out, { headers: { 'cache-control': 'no-store' } });
      } catch (e) {
        return Response.json({ error: 'scan_failed' }, { status: 502 });
      }
    }
    if (env.ASSETS) return env.ASSETS.fetch(req);
    return fromGitHub(url.pathname);
  }
};
