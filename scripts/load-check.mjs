import { writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

const origin = process.argv[2] || 'http://127.0.0.1:3000';
const parsed = new URL(origin);
if (!['127.0.0.1','localhost'].includes(parsed.hostname) || parsed.origin !== origin) throw new Error('Este teste é restrito ao servidor local autorizado.');
const session = await fetch(`${origin}/api/session`);
const data = await session.json();
if (!data.demoMode) throw new Error('O teste exige o modo de demonstração.');
const cookie = session.headers.get('set-cookie')?.split(';')[0] || '';
const latencies = [];
let failures = 0;
let completed = 0;
const started = performance.now();
await Promise.all(Array.from({ length: 8 }, async () => {
  while (completed++ < 80) {
    const start = performance.now();
    try {
      const response = await fetch(`${origin}/api/products`, { headers: { cookie }, signal: AbortSignal.timeout(10000) });
      const body = await response.json();
      if (response.status !== 200 || !Array.isArray(body.products)) failures++;
    } catch { failures++; }
    latencies.push(performance.now() - start);
  }
}));
latencies.sort((a,b) => a-b);
const round = value => Math.round(value * 100) / 100;
const result = { recordedAt: new Date().toISOString(), scenario: 'GET /api/products, catálogo demonstrativo com 8 produtos, 80 requisições, concorrência 8', node: process.version, requests: latencies.length, concurrency: 8, failures, durationMs: round(performance.now()-started), p50Ms: round(latencies[Math.floor(latencies.length*.5)]), p95Ms: round(latencies[Math.floor(latencies.length*.95)]), maxMs: round(latencies.at(-1)), scope: 'Somente máquina local; não representa capacidade de produção, pagamento ou transporte.' };
writeFileSync('docs/load-result.json', JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
if (failures) process.exitCode=1;
