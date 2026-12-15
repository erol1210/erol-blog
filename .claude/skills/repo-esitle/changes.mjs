// Lists commits on the default branch of each of the signed-in user's repos since a date. Read-only.
// Usage: node .claude/skills/repo-esitle/changes.mjs 2026-12-08 [repo]
import { execFileSync } from 'node:child_process';

const [since, only] = process.argv.slice(2);
if (!/^\d{4}-\d{2}-\d{2}$/.test(since ?? '')) {
  console.error('Usage: changes.mjs YYYY-MM-DD [repo]');
  process.exit(2);
}

const gh = (...args) => JSON.parse(execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));

const repos = gh('repo', 'list', '--source', '--no-archived', '--limit', '200', '--json', 'name,nameWithOwner,pushedAt')
  .filter((r) => !only || r.name === only)
  .sort((a, b) => a.name.localeCompare(b.name));
if (!repos.length) {
  console.error(only ? `No repo named "${only}".` : 'No repos found.');
  process.exit(1);
}

const quiet = [];
for (const r of repos) {
  // pushedAt covers every branch, so an older value means the default branch has nothing new either.
  if (r.pushedAt.slice(0, 10) < since) {
    quiet.push(r.name);
    continue;
  }
  const pages = gh('api', '--paginate', '--slurp', `repos/${r.nameWithOwner}/commits?since=${since}T00:00:00Z&per_page=100`);
  const commits = pages.flat().filter((c) => c.parents.length < 2 && c.author?.type !== 'Bot');
  if (!commits.length) {
    quiet.push(r.name);
    continue;
  }
  console.log(`\n${r.name} (${commits.length})`);
  for (const c of commits) {
    console.log(`  ${c.commit.committer.date.slice(0, 10)} ${c.sha.slice(0, 7)} ${c.commit.message.split('\n')[0]}`);
  }
}
console.log(`\nNo change since ${since}: ${quiet.join(', ') || '-'}`);
