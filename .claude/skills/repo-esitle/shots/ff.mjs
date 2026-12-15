// Screenshots of FF: the real React build, with its API answered by the invented data below.
// No database and no FF backend is involved.
//
//   1. In a separate clone of the FF repo:  cd web; npm ci; npx vite build
//   2. From this repo:  node .claude/skills/repo-esitle/shots/ff.mjs <FF clone> src/assets/work
//
// ff-readiness.json is the real output of FF's own readiness check for its sample files.
import fs from 'node:fs';
import path from 'node:path';
import { openPage, serveApp } from './browser.mjs';

const [ff, out] = process.argv.slice(2);
if (!ff || !out) {
  console.error('Usage: ff.mjs <FF clone> <output folder>');
  process.exit(2);
}

const BUFFER = 100000;
const HORIZON = 30;
const round2 = (v) => Math.round(v * 100) / 100;
const addDays = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);

// ---------------------------------------------------------------- companies and users

const companies = [
  ['c1', 'Örnek Tekstil A.Ş. (demo)'],
  ['c2', 'Deneme Gıda Ltd. (demo)'],
  ['c3', 'Numune Mobilya (demo)'],
].map(([id, name]) => ({ id, name, currency: 'TRY', is_active: true }));

const user = (id, username, display_name, role, is_active, company_ids) =>
  ({ id, username, display_name, role, is_active, company_ids });
const users = [
  user('u1', 'admin', 'Demo Admin', 'ADMIN', true, []),
  user('u2', 'deniz.ornek', 'Deniz Örnek', 'MEMBER', true, ['c1', 'c3']),
  user('u3', 'muhasebe', 'Örnek Tekstil accounting', 'MEMBER', true, ['c1']),
  user('u4', 'stajyer', 'Former intern', 'MEMBER', false, []),
];
const me = { username: 'admin', display_name: 'Demo Admin', role: 'ADMIN', auth_mode: 'local', company_ids: companies.map((c) => c.id) };

// ---------------------------------------------------------------- prediction

const AS_OF = '2026-11-16';
const BALANCE = 248500;
const items = [
  ['AR', 'Mavi Örme Ltd. — fatura #2026-311', '2026-11-18', 38400],
  ['AP', 'İplik tedarikçisi — Aksu İplik', '2026-11-20', 61200],
  ['OBLIGATION', 'Kira — Atölye, Kasım', '2026-11-21', 42000],
  ['AR', 'Ege Konfeksiyon — fatura #2026-298', '2026-11-24', 27900],
  ['AP', 'Boya & apre hizmeti', '2026-11-26', 33750],
  ['OBLIGATION', 'SGK primleri', '2026-11-29', 58300],
  ['AR', 'Karya Butik — fatura #2026-305', '2026-12-01', 19600],
  ['OBLIGATION', 'KDV beyannamesi', '2026-12-04', 71450],
  ['AP', 'Lojistik — Kasım sevkiyatları', '2026-12-07', 24800],
  ['AR', 'Nova Tekstil GmbH — invoice 1187', '2026-12-10', 52300],
  ['OBLIGATION', 'Kredi taksiti — 7/24', '2026-12-12', 36900],
  ['AR', 'Liman Moda — fatura #2026-317', '2026-12-15', 44100],
].map(([kind, label, due_date, amount], i) => ({
  id: `i${i}`, kind, label, due_date, amount, direction: kind === 'AR' ? 'inflow' : 'outflow',
}));

/** Day by day balance when the given items are collected today or deferred past the horizon. */
function project(changed = new Set()) {
  let balance = BALANCE;
  const points = [];
  for (let d = 0; d <= HORIZON; d++) {
    const date = addDays(AS_OF, d);
    for (const it of items) {
      const isIn = it.direction === 'inflow';
      if (changed.has(it.id) ? isIn && d === 0 : it.due_date === date) balance += isIn ? it.amount : -it.amount;
    }
    points.push({ date, balance });
  }
  return points;
}
const lowest = (points) => Math.min(...points.map((p) => p.balance));
const base = project();
const tipping = base.find((p) => p.balance < BUFFER)?.date;

// ---------------------------------------------------------------- backtest

// One line per scored date, 28 days apart: predicted probability, whether a gap followed, whether the
// balance was already below the buffer that day, days until the gap. Every metric is computed from these.
const rows = [
  [0.68, 1, 1, 3], [0.06, 0, 0], [0.12, 0, 0], [0.13, 0, 0], [0.72, 1, 1, 2], [0.29, 0, 0],
  [0.04, 0, 0], [0.43, 1, 0, 24], [0.34, 0, 0], [0.11, 0, 0], [0.28, 0, 0], [0.27, 0, 0],
  [0.54, 0, 1], [0.57, 1, 0, 19], [0.27, 0, 0], [0.15, 0, 0], [0.66, 1, 1, 5], [0.61, 0, 0],
  [0.74, 1, 1, 4], [0.56, 1, 0, 16], [0.44, 1, 0, 27], [0.78, 1, 1, 1], [0.58, 1, 0, 14], [0.19, 0, 0],
].map(([p, actual, below, days], i) => ({
  as_of_date: addDays('2024-12-02', 28 * i),
  gap_probability: p,
  predicted_flag: Number(p >= 0.5),
  actual_flag: actual,
  correct: Number(p >= 0.5) === actual,
  actual_min_balance: actual ? 88400 - 3700 * (i % 9) : 121300 + 6900 * (i % 7),
  risk_level: p >= 0.75 ? 'CRITICAL' : p >= 0.5 ? 'HIGH' : p >= 0.25 ? 'MEDIUM' : 'LOW',
  train_rows: 180 + 28 * i,
  days_to_breach: days ?? null,
  below,
}));

const pct = (v) => round2(100 * v);
function score(predicted) {
  const count = (p, a) => rows.filter((r, i) => predicted[i] === p && r.actual_flag === a).length;
  const [tp, fp, fn] = [count(1, 1), count(1, 0), count(0, 1)];
  return {
    accuracy_pct: pct((rows.length - fp - fn) / rows.length),
    precision_pct: tp + fp ? pct(tp / (tp + fp)) : 0,
    recall_pct: pct(tp / (tp + fn)),
    f1_pct: tp ? pct((2 * tp) / (2 * tp + fp + fn)) : 0,
  };
}
const model = score(rows.map((r) => r.predicted_flag));
const never = score(rows.map(() => 0));
const persistence = score(rows.map((r) => r.below));

const gaps = rows.filter((r) => r.actual_flag);
const calm = rows.filter((r) => !r.actual_flag);
const ranked = gaps.flatMap((g) => calm.map((c) =>
  g.gap_probability > c.gap_probability ? 1 : g.gap_probability === c.gap_probability ? 0.5 : 0));
const metrics = {
  ...model,
  roc_auc_pct: pct(ranked.reduce((a, b) => a + b, 0) / ranked.length),
  baseline_accuracy_pct: never.accuracy_pct,
};
const margin = round2(model.f1_pct - persistence.f1_pct);
const versus = {
  model_f1_pct: model.f1_pct,
  persistence_f1_pct: persistence.f1_pct,
  margin_pct: margin,
  beats_persistence: margin > 0,
  message: `Beats the persistence rule on F1 by ${margin} points (${model.f1_pct}% vs ${persistence.f1_pct}%).`,
};
if (margin <= 0 || gaps.length < 10 || calm.length < 10) throw new Error('The invented rows no longer fit the texts.');

const calibration = [0, 1, 2, 3, 4].flatMap((b) => {
  const inside = rows.filter((r) => Math.min(Math.floor(r.gap_probability * 5), 4) === b);
  if (!inside.length) return [];
  const mean = (f) => inside.reduce((a, r) => a + f(r), 0) / inside.length;
  return [{
    bucket_lo: b / 5, bucket_hi: (b + 1) / 5, n: inside.length,
    predicted_mean_pct: pct(mean((r) => r.gap_probability)), actual_rate_pct: pct(mean((r) => r.actual_flag)),
  }];
});
const days = rows.filter((r) => r.predicted_flag && r.actual_flag).map((r) => r.days_to_breach).sort((a, b) => a - b);
const lead_time = {
  n: days.length,
  median_days: (days[Math.floor((days.length - 1) / 2)] + days[Math.ceil((days.length - 1) / 2)]) / 2,
  mean_days: round2(days.reduce((a, b) => a + b, 0) / days.length),
  min_days: days[0],
  max_days: days.at(-1),
};

const backtest = {
  company_id: 'c1', horizon_days: HORIZON, minimum_cash_buffer: BUFFER, gap_threshold: 0.5,
  feature_rows: 852, scored: rows.length, skipped: 3, skip_reasons: { insufficient_training_history: 3 },
  first_scored_date: rows[0].as_of_date, last_scored_date: rows.at(-1).as_of_date,
  is_conclusive: true, metrics, rows, warnings: [], calibration, lead_time,
  references: [
    { name: 'always_no_gap', ...never, note: 'Never predicts a gap.' },
    { name: 'persistence', ...persistence, note: 'Predicts a gap when the balance is already below the buffer.' },
  ],
  vs_persistence: versus,
};

const PROBABILITY = 0.68;
const bucket = calibration.find((b) => b.bucket_lo <= PROBABILITY && PROBABILITY < b.bucket_hi);
const trusted = Math.abs(bucket.predicted_mean_pct - bucket.actual_rate_pct) <= 15 && bucket.n >= 5;
if (!trusted) throw new Error('The 60-80% range is not calibrated in the invented rows.');

const prediction = {
  company_id: 'c1', as_of_date: AS_OF, horizon_days: HORIZON, minimum_cash_buffer: BUFFER,
  gap_probability: PROBABILITY, gap_probability_pct: pct(PROBABILITY), gap_flag: true, risk_level: 'HIGH',
  current_balance: BALANCE, scheduled_min_balance: lowest(base), scheduled_gap_flag: lowest(base) < BUFFER,
  scheduled_projection: base, model_version: 'v2026.11.09-lr',
  model_track_record: { scored_dates: rows.length, ...metrics, is_conclusive: true, warnings: [], vs_persistence: versus },
  calibration_note: {
    bucket: '60-80%', n: bucket.n, predicted_mean_pct: bucket.predicted_mean_pct, actual_rate_pct: bucket.actual_rate_pct,
    reliability: 'reliable',
    message: `In the backtest, ${bucket.n} predictions in the 60-80% range averaged ${bucket.predicted_mean_pct}% ` +
      `and a gap followed ${bucket.actual_rate_pct}% of the time: this range has been trustworthy.`,
  },
};

// ---------------------------------------------------------------- API

const C1 = '/companies/c1';
function api(method, url, body) {
  switch (`${method} ${url}`) {
    case 'GET /me': return me;
    case 'GET /users': return users;
    case 'GET /companies': return companies;
    case `POST ${C1}/predict`: return prediction;
    case `GET ${C1}/predict/explain`:
      return {
        as_of_date: AS_OF, horizon_days: HORIZON, minimum_cash_buffer: BUFFER, current_balance: BALANCE,
        scheduled_min_balance: lowest(base), scheduled_gap_flag: true, items,
        tipping_item_id: items.find((i) => i.due_date === tipping).id, tipping_date: tipping,
        already_below_buffer_at_start: false,
      };
    case `GET ${C1}/predict/mitigations`:
      return items
        .map((item) => {
          const min = lowest(project(new Set([item.id])));
          return {
            item, action: item.direction === 'inflow' ? 'collect_today' : 'defer',
            improvement: min - lowest(base), resulting_scheduled_min_balance: min,
          };
        })
        .sort((a, b) => b.improvement - a.improvement);
    case `POST ${C1}/predict/simulate`: {
      const projection = project(new Set(JSON.parse(body).adjustments.map((a) => a.item_id)));
      const min = lowest(projection);
      return {
        as_of_date: AS_OF, original_scheduled_min_balance: lowest(base), original_gap_flag: true,
        adjusted_scheduled_min_balance: min, adjusted_gap_flag: min < BUFFER, improvement: min - lowest(base), projection,
      };
    }
    case `GET ${C1}/backtest`: return backtest;
    case `POST ${C1}/uploads/check`:
      return JSON.parse(fs.readFileSync(new URL('./ff-readiness.json', import.meta.url), 'utf8'));
  }
}

// ---------------------------------------------------------------- pictures

const app = await serveApp({ dist: path.join(ff, 'web/dist'), base: '/app/', api });
const page = await openPage();
const save = (name) => page.shot(path.join(out, name));
try {
  await page.goto(`${app.url}companies/c1`);
  await page.waitForText('Suggested actions');
  await save('ff-1.png');

  await page.click('label', 'Ege Konfeksiyon');
  await page.click('label', 'KDV beyannamesi');
  await page.click('button', 'Run what-if');
  await page.waitForText('Still a gap?');
  await page.scrollTo('.card', 'Scheduled balance projection');
  await save('ff-2.png');
  await page.evaluate(`(() => {
    const card = [...document.querySelectorAll('.card')].find((c) => c.textContent.startsWith('What if'));
    window.scrollTo(0, card.getBoundingClientRect().bottom + scrollY + 20 - innerHeight);
  })()`);
  await save('ff-3.png');

  await page.goto(`${app.url}companies/c1/backtest`);
  await page.waitForText('Scored dates');
  await page.scrollTop();
  await save('ff-4.png');

  await page.goto(`${app.url}companies/c1/upload`);
  await page.waitForText('Run check');
  const samples = path.resolve(ff, 'data/samples');
  await page.chooseFiles('input[type=file]', fs.readdirSync(samples).filter((f) => f.endsWith('.csv')).map((f) => path.join(samples, f)));
  await page.type('.field', 'Opening balance', '20000');
  await page.type('.field', 'Minimum cash buffer', '10000');
  await page.click('button', 'Run check');
  await page.waitForText('Blocking issues');
  await page.scrollTop();
  await save('ff-readiness.png');

  await page.goto(`${app.url}users`);
  await page.waitForText('Add a user');
  await page.waitForText('muhasebe');
  await save('ff-users.png');

  if (app.unknown.length) throw new Error(`The app asked for something the fixture lacks: ${app.unknown.join(', ')}`);
  if (page.errors.length) throw new Error(`Errors in the page:\n${page.errors.join('\n')}`);
} finally {
  await page.close();
  app.close();
}
