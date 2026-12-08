// Live smoke test: node scripts/smoke.mjs https://your-deployment.example
const baseUrl = (process.argv[2] ?? process.env.SMOKE_BASE_URL ?? 'http://127.0.0.1:8080').replace(
  /\/+$/,
  '',
);
const REQUIRED_HEADERS = [
  'content-security-policy',
  'x-content-type-options',
  'x-frame-options',
  'referrer-policy',
];

const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function main() {
  const health = await fetch(`${baseUrl}/api/health`);
  const healthBody = await health.json().catch(() => ({}));
  check('GET /api/health → 200', health.status === 200, JSON.stringify(healthBody));

  const page = await fetch(`${baseUrl}/`);
  check(
    'GET / → 200 HTML',
    page.status === 200 && (page.headers.get('content-type') ?? '').includes('text/html'),
  );
  for (const header of REQUIRED_HEADERS) {
    check(`security header ${header}`, page.headers.has(header));
  }

  const dispatch = await fetch(`${baseUrl}/api/dispatch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenarioId: 'dual-clinic-triage', mode: 'demo' }),
  });
  const manifest = await dispatch.json().catch(() => ({}));
  check(
    'POST /api/dispatch (demo) → 200 manifest with 4-agent trace',
    dispatch.status === 200 && Array.isArray(manifest.trace) && manifest.trace.length === 4,
    `deliveryMode=${manifest.deliveryMode} eta=${manifest.totalEtaMin}`,
  );

  const invalid = await fetch(`${baseUrl}/api/dispatch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenarioId: 'not-a-scenario' }),
  });
  check('POST /api/dispatch invalid → 400', invalid.status === 400);

  const failed = checks.filter((c) => !c.ok).length;
  console.log(`\n${checks.length - failed}/${checks.length} checks passed against ${baseUrl}`);
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error('Smoke test crashed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
