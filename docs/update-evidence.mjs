import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Apenas resume arquivos de saída reais; não executa teste nem aprova conformidade.
const args = process.argv.slice(2);
const allowed = new Set(['--tap', '--audit', '--playwright']);
const inputs = new Map();
for (let i = 0; i < args.length; i += 2) {
  if (!allowed.has(args[i]) || !args[i + 1] || inputs.has(args[i])) {
    throw new Error('Uso: node docs/update-evidence.mjs [--tap arquivo.tap] [--audit audit.json] [--playwright playwright.json]');
  }
  inputs.set(args[i], args[i + 1]);
}
if (!inputs.size) throw new Error('Informe ao menos um arquivo real de evidência.');

const docsDir = path.dirname(fileURLToPath(import.meta.url));
const rows = [];
const provenance = [];
const cell = value => String(value).replaceAll('|', '\\|').replace(/[\r\n]/g, ' ');
for (const [kind, filename] of inputs) {
  const raw = await readFile(path.resolve(filename), 'utf8');
  const digest = createHash('sha256').update(raw).digest('hex');
  provenance.push(`- ${cell(path.basename(filename))}: SHA-256 \`${digest}\`.`);
  if (kind === '--tap') {
    const last = label => [...raw.matchAll(new RegExp(`^# ${label} (\\d+)\\s*$`, 'gm'))].at(-1)?.[1];
    const count = last('tests');
    const pass = last('pass');
    const fail = last('fail');
    const cancelled = last('cancelled');
    if (count === undefined || pass === undefined || fail === undefined) throw new Error('TAP sem resumo final reconhecível; execução não consolidada.');
    const success = Number(count) > 0 && Number(fail) === 0 && Number(cancelled || 0) === 0;
    rows.push(['Node test runner', `${count} testes; ${pass} aprovados; ${fail} falhas; ${cancelled || 0} cancelados; ${last('skipped') || 0} ignorados`, success ? 'Aprovado no escopo da suíte executada' : 'Não aprovado / requer análise']);
  }
  if (kind === '--audit') {
    const report = JSON.parse(raw);
    if (report.error || !report.metadata?.vulnerabilities) throw new Error('Auditoria sem resultado válido; não registrar ausência de vulnerabilidades.');
    const v = report.metadata.vulnerabilities;
    rows.push(['npm audit', `${v.critical || 0} críticas; ${v.high || 0} altas; ${v.moderate || 0} moderadas; ${v.low || 0} baixas; ${v.info || 0} informativas`, v.total === 0 ? 'Nenhuma vulnerabilidade conhecida reportada nessa execução' : 'Há achados; analisar relatório e escopo']);
  }
  if (kind === '--playwright') {
    const report = JSON.parse(raw);
    if (!report.stats || !Number.isFinite(report.stats.expected) || !Number.isFinite(report.stats.unexpected)) throw new Error('JSON Playwright sem estatísticas finais reconhecíveis.');
    const s = report.stats;
    const errors = report.errors?.length || 0;
    const success = s.expected > 0 && s.unexpected === 0 && errors === 0;
    rows.push(['Playwright', `${s.expected} resultados esperados; ${s.unexpected} inesperados; ${s.flaky || 0} instáveis; ${s.skipped || 0} ignorados; ${errors} erros globais`, success ? 'Aprovado no escopo dos cenários executados' : 'Não aprovado / requer análise']);
  }
}
const content = `# Consolidação de execução\n\nGerada em ${new Date().toISOString()} a partir dos arquivos informados. O script não executa as ferramentas e não substitui inspeção dos logs, código de saída ou revisão independente.\n\n| Ferramenta | Resultado observado no arquivo | Classificação limitada |\n| --- | --- | --- |\n${rows.map(row => `| ${row.map(cell).join(' | ')} |`).join('\n')}\n\n## Proveniência\n\n${provenance.join('\n')}\n\n## Limites\n\nOs resultados se aplicam apenas ao código, ambiente e casos executados. Não comprovam sandbox externo, entrega SMTP, capacidade, restauração completa de desastre, auditoria de infraestrutura, ASVS L2/L3, WCAG AA, LGPD, ISO ou PCI. A matriz de rastreabilidade conserva os requisitos externos como pendentes. Semgrep, ZAP, Trivy, Gitleaks e Lighthouse só podem ser declarados executados com evidência própria.\n`;
const target = path.join(docsDir, 'execucao-consolidada.md');
await writeFile(target, content, 'utf8');
console.log(target);
