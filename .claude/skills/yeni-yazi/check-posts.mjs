// Compares the EN/DE/TR editions of every post and checks that published ones have a share image.
// Read-only. Exit code 1 if something is wrong.
// Usage: node .claude/skills/yeni-yazi/check-posts.mjs [posts-folder]
import fs from 'node:fs';
import path from 'node:path';

const LANGS = ['en', 'de', 'tr'];
const dir = process.argv[2] ?? 'src/content/posts';
const problems = [];

const read = (lang) =>
  fs
    .readdirSync(path.join(dir, lang), { recursive: true })
    .map((f) => String(f).replaceAll('\\', '/'))
    .filter((f) => f.endsWith('.md'));

function shapeOf(file) {
  const text = fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`${file}: no frontmatter`);
  const field = (name) => m[1].match(new RegExp(`^${name}:[ \\t]*(.*)$`, 'm'))?.[1].trim() ?? '';

  // Code is counted, then removed, so "# comment" in a code block is not taken for a heading.
  const fences = m[2].match(/^```[\s\S]*?^```/gm) ?? [];
  const prose = m[2].replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]*`/g, '');
  const images = [...prose.matchAll(/!\[([^\]]*)\]\(([^)\s]+)/g)];

  for (const [, alt, src] of images) {
    if (!alt.trim()) problems.push(`${file}: image without alt text (${src})`);
    if (src.startsWith('.') && !fs.existsSync(path.resolve(path.dirname(file), src))) {
      problems.push(`${file}: image not found (${src})`);
    }
  }
  for (const name of ['title', 'description', 'date']) {
    if (!field(name)) problems.push(`${file}: ${name} is missing`);
  }
  return {
    date: field('date'),
    draft: field('draft').startsWith('true'),
    'tag count': field('tags').split(',').filter((x) => x.replace(/[[\]\s]/g, '')).length,
    headings: (prose.match(/^#{1,6}(?= )/gm) ?? []).join(' '),
    'code blocks': fences.map((f) => f.slice(3, f.indexOf('\n')).trim() || 'plain').join(' '),
    images: images.map((i) => path.basename(i[2])).join(' '),
    links: [...prose.matchAll(/(?<!!)\[[^\]]+\]\(/g)].length,
  };
}

const files = Object.fromEntries(LANGS.map((l) => [l, read(l)]));
const all = [...new Set(LANGS.flatMap((l) => files[l]))].sort();

for (const f of all) {
  const missing = LANGS.filter((l) => !files[l].includes(f));
  if (missing.length) problems.push(`${f}: missing in ${missing.join(', ')}`);

  const shapes = LANGS.filter((l) => files[l].includes(f)).map((l) => [l, shapeOf(path.join(dir, l, f))]);
  for (const key of Object.keys(shapes[0][1])) {
    if (new Set(shapes.map(([, s]) => s[key])).size > 1) {
      problems.push(`${f}: ${key} differs (${shapes.map(([l, s]) => `${l}: ${s[key] === '' ? '-' : s[key]}`).join(' | ')})`);
    }
  }
  for (const [l, s] of shapes) {
    const image = `public/og/${l}/${f.replace(/\.md$/, '.png')}`;
    if (!s.draft && !fs.existsSync(image)) problems.push(`${f}: no share image, run og.mjs (${image})`);
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`${all.length} posts, ${LANGS.length} languages: same structure.`);
