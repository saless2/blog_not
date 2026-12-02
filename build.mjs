// Gera o site estático a partir de um banco do Notion. Uso: node build.mjs  |  node build.mjs --demo
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
const cfg = JSON.parse(await fs.readFile('site.config.json', 'utf8'));
const DEMO = process.argv.includes('--demo');
const OUT = 'dist';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slugify = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const fmt = d => new Date(d + 'T12:00').toLocaleDateString(cfg.lang, { day: 'numeric', month: 'long', year: 'numeric' });

const H = { Authorization: `Bearer ${process.env.NOTION_TOKEN}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' };
async function api(p, opt = {}) {
  const r = await fetch('https://api.notion.com/v1' + p, { headers: H, ...opt });
  if (!r.ok) throw new Error(`Notion ${r.status}: ${await r.text()}`);
  return r.json();
}
async function all(p, body) {
  const res = []; let cursor;
  do {
    const j = body
      ? await api(p, { method: 'POST', body: JSON.stringify({ ...body, start_cursor: cursor }) })
      : await api(`${p}?page_size=100${cursor ? '&start_cursor=' + cursor : ''}`);
    res.push(...j.results); cursor = j.has_more ? j.next_cursor : null;
  } while (cursor);
  return res;
}
// Imagens do Notion expiram em ~1h: baixamos para dist/img
async function img(url) {
  if (!url || DEMO) return url;
  const ext = (new URL(url).pathname.match(/\.(jpe?g|png|webp|gif)$/i) || ['.jpg'])[0];
  const name = crypto.createHash('md5').update(new URL(url).pathname).digest('hex').slice(0, 12) + ext;
  await fs.mkdir(OUT + '/img', { recursive: true });
  await fs.writeFile(`${OUT}/img/${name}`, Buffer.from(await (await fetch(url)).arrayBuffer()));
  return 'img/' + name;
}
const rt = a => a.map(t => {
  let s = esc(t.plain_text).replace(/\n/g, '<br>'), x = t.annotations;
  if (x.code) s = `<code>${s}</code>`; if (x.bold) s = `<strong>${s}</strong>`; if (x.italic) s = `<em>${s}</em>`;
  if (x.underline) s = `<u>${s}</u>`; if (x.strikethrough) s = `<s>${s}</s>`;
  return t.href ? `<a href="${esc(t.href)}">${s}</a>` : s;
}).join('');
async function blocks(id) {
  let h = '', list = null; const close = () => { if (list) { h += `</${list}>`; list = null; } };
  for (const b of await all(`/blocks/${id}/children`)) {
    const t = b.type, v = b[t];
    if (t === 'bulleted_list_item' || t === 'numbered_list_item') {
      const tag = t[0] === 'b' ? 'ul' : 'ol'; if (list !== tag) { close(); h += `<${tag}>`; list = tag; }
      h += `<li>${rt(v.rich_text)}</li>`; continue;
    }
    close();
    if (t === 'paragraph') h += v.rich_text.length ? `<p>${rt(v.rich_text)}</p>` : '';
    else if (/^heading_[123]$/.test(t)) h += `<h${+t[8] + 1}>${rt(v.rich_text)}</h${+t[8] + 1}>`;
    else if (t === 'quote') h += `<blockquote>${rt(v.rich_text)}</blockquote>`;
    else if (t === 'callout') h += `<aside>${rt(v.rich_text)}</aside>`;
    else if (t === 'divider') h += '<hr>';
    else if (t === 'image') {
      const u = await img(v.type === 'external' ? v.external.url : v.file.url);
      h += `<figure><img src="${u}" alt="${esc(v.caption.map(c => c.plain_text).join(''))}" loading="lazy">${v.caption.length ? `<figcaption>${rt(v.caption)}</figcaption>` : ''}</figure>`;
    }
  }
  close(); return h;
}
async function notionPosts() {
  const { props: P } = cfg, posts = [];
  const pages = await all(`/databases/${process.env.NOTION_DATABASE_ID}/query`, {
    filter: { property: P.status, select: { equals: cfg.publishedValue } },
    sorts: [{ property: P.date, direction: 'descending' }]
  });
  for (const p of pages) {
    const pr = p.properties, txt = k => (pr[k]?.rich_text || pr[k]?.title || []).map(x => x.plain_text).join('');
    const title = txt(P.title);
    posts.push({
      title, slug: slugify(title), summary: txt(P.summary), cat: pr[P.category]?.select?.name || '',
      date: pr[P.date]?.date?.start || p.created_time.slice(0, 10),
      cover: p.cover ? await img(p.cover.type === 'external' ? p.cover.external.url : p.cover.file.url) : null,
      body: await blocks(p.id)
    });
  }
  return posts;
}
const demo = [
  ['Paternidade', '2026-11-20', 'O dia em que ele dormiu no meu peito', 'Um fim de tarde comum virou a lembrança que eu quero guardar.', '<p>Não houve nada de especial. Ele estava cansado, eu estava cansado, e o silêncio fez o resto.</p><blockquote>Presença não é fazer mais. É estar inteiro onde se está.</blockquote><p>Escrevo isto para lembrar que os dias pequenos são os grandes.</p>'],
  ['Mente', '2026-11-08', 'Aprendendo a ouvir o ruído', 'Sobre pensamentos que não pedem solução, só companhia.', '<p>Hoje tentei não resolver nada. Só observar o que passava pela cabeça.</p><h2>Três perguntas que uso</h2><ul><li>O que estou sentindo agora?</li><li>De onde isso vem?</li><li>O que eu precisaria ouvir?</li></ul>'],
  ['Paternidade', '2026-10-25', 'Ser o pai que eu precisei', 'Entre repetir e reescrever a história que herdei.', '<p>Há frases que eu juro nunca dizer e outras que escapam no cansaço. Ainda estou aprendendo a me perdoar.</p><aside>Rascunho: adicione fotos e texto no Notion e eles aparecem aqui.</aside>']
].map(([cat, date, title, summary, body]) => ({ cat, date, title, summary, body, slug: slugify(title), cover: null }));

const css = await fs.readFile('style.css', 'utf8');
const shell = (title, desc, body) => `<!doctype html><html lang="${cfg.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500&family=Newsreader:ital,wght@0,400;0,500;1,400&display=swap" rel="stylesheet"><style>${css}</style></head><body>${body}</body></html>`;
await fs.rm(OUT, { recursive: true, force: true });
await fs.mkdir(OUT, { recursive: true });
const posts = DEMO ? demo : await notionPosts();
const colors = ['', 'c2', 'c3'];
const cards = posts.map((p, i) => `<a class="card ${p.cat === 'Mente' ? 'mente' : colors[i % 3]}" data-cat="${esc(p.cat)}" href="${p.slug}.html">${p.cover ? `<img class="ph" src="${p.cover}" alt="" loading="lazy">` : ''}<div class="in"><div class="meta">${esc(p.cat)}${p.cat ? ' · ' : ''}${fmt(p.date)}</div><h2>${esc(p.title)}</h2><p>${esc(p.summary)}</p></div></a>`).join('');
const filters = ['Tudo', ...cfg.categories].map((c, i) => `<button aria-pressed="${i === 0}" data-f="${i ? esc(c) : ''}">${esc(c)}</button>`).join('');
const home = `<div class="wrap"><header class="top"><a class="brand" href="index.html">${esc(cfg.title)}</a><p class="tagline">${esc(cfg.tagline)}</p><nav class="filters" aria-label="Filtrar por tema">${filters}</nav></header><main class="grid">${cards || '<p>Ainda não há textos publicados.</p>'}</main><footer>${esc(cfg.about)}</footer></div><script>document.querySelectorAll('.filters button').forEach(b=>b.onclick=()=>{document.querySelectorAll('.filters button').forEach(x=>x.setAttribute('aria-pressed',x===b));document.querySelectorAll('.card').forEach(c=>c.hidden=b.dataset.f&&c.dataset.cat!==b.dataset.f)})</script>`;
await fs.writeFile(`${OUT}/index.html`, shell(cfg.title, cfg.tagline, home));
for (const p of posts) {
  const mins = Math.max(1, Math.round(p.body.replace(/<[^>]+>/g, ' ').split(/\s+/).length / 200));
  const page = `<article><a class="back" href="index.html">${esc(cfg.title)}</a><h1>${esc(p.title)}</h1><div class="meta">${esc(p.cat)}${p.cat ? ' · ' : ''}${fmt(p.date)} · ${mins} min de leitura</div>${p.cover ? `<img class="cover" src="${p.cover}" alt="">` : ''}${p.body}</article>`;
  await fs.writeFile(`${OUT}/${p.slug}.html`, shell(`${p.title} — ${cfg.title}`, p.summary, page));
}
console.log(`${posts.length} texto(s) gerados em ${OUT}/`);
