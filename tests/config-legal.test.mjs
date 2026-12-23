import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getConfig, loadLegalContent } from '../src/config.mjs';

function fixture(t) {
  const temporaryRoot = path.resolve(tmpdir());
  const directory = mkdtempSync(path.join(temporaryRoot, 'biare-legal-test-'));
  t.after(() => {
    const target = path.resolve(directory);
    if (path.dirname(target) !== temporaryRoot || !path.basename(target).startsWith('biare-legal-test-')) throw new Error('Caminho de limpeza fora do diretório temporário esperado.');
    rmSync(target, { recursive: true, force: true });
  });
  const filename = path.join(directory, 'legal.json');
  // Conteúdo artificial restrito ao teste do contrato; nunca é carregado pela loja.
  const text = 'Conteúdo de teste para verificar o carregador, sem representar uma política jurídica ou aprovação real. '.repeat(3);
  const input = { status: 'approved', approvedBy: 'Pessoa de teste', approvedAt: '2026-12-23T12:00:00.000Z', documents: Object.fromEntries(['privacy','terms','returns'].map(key => [key, { version: 'teste-1', text }])) };
  const save = value => writeFileSync(filename, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value));
  return { filename, input, save };
}

test('sem conteúdo jurídico aprovado o catálogo inicia e o sinal de liberação permanece falso', () => {
  assert.deepEqual(loadLegalContent(), { ready: false, documents: null });
  assert.deepEqual(getConfig({}).legal, { ready: false, documents: null });
});

test('conteúdo aprovado é validado como texto e não divulga identidade da aprovação', t => {
  const { filename, input, save } = fixture(t);
  input.documents.privacy.text = `  ${input.documents.privacy.text}\r\n<script>texto literal de teste</script>  `;
  save(input);
  const legal = getConfig({ LEGAL_CONTENT_PATH: filename }).legal;
  assert.equal(legal.ready, true);
  assert.equal(legal.documents.privacy.version, 'teste-1');
  assert.ok(legal.documents.privacy.text.endsWith('<script>texto literal de teste</script>'));
  assert.equal(legal.documents.privacy.text.includes('\r'), false);
  assert.equal('approvedBy' in legal, false);
  assert.equal('approvedAt' in legal, false);
  assert.ok(Object.isFrozen(legal.documents.privacy));
});

test('arquivo configurado ausente ou com JSON inválido impede inicialização', t => {
  const { filename, save } = fixture(t);
  assert.throws(() => loadLegalContent(filename), /LEGAL_CONTENT_PATH inválido/);
  save('{"status":');
  assert.throws(() => loadLegalContent(filename), /LEGAL_CONTENT_PATH inválido/);
});

test('rascunho, aprovação incompleta, texto curto ou campos desconhecidos são recusados', t => {
  const { filename, input, save } = fixture(t);
  const invalidInputs = [
    { ...input, status: 'draft' },
    { ...input, approvedBy: '' },
    { ...input, approvedAt: 'data inválida' },
    { ...input, documents: { ...input.documents, privacy: { version: '1', text: 'Curto' } } },
    { ...input, documents: { privacy: input.documents.privacy, terms: input.documents.terms } },
    { ...input, extra: true },
    { ...input, documents: { ...input.documents, terms: { version: '', text: input.documents.terms.text } } },
  ];
  for (const value of invalidInputs) {
    save(value);
    assert.throws(() => getConfig({ LEGAL_CONTENT_PATH: filename }), /LEGAL_CONTENT_PATH inválido/);
  }
});

test('limites de texto, bytes e codificação são aplicados antes de aceitar conteúdo', t => {
  const { filename, input, save } = fixture(t);
  save({ ...input, documents: { ...input.documents, privacy: { version: '1', text: 'a'.repeat(50001) } } });
  assert.throws(() => loadLegalContent(filename), /LEGAL_CONTENT_PATH inválido/);
  save('a'.repeat(256 * 1024 + 1));
  assert.throws(() => loadLegalContent(filename), /LEGAL_CONTENT_PATH inválido/);
  save(Buffer.from([0xff, 0xfe, 0xfd]));
  assert.throws(() => loadLegalContent(filename), /LEGAL_CONTENT_PATH inválido/);
  save({ ...input, documents: { ...input.documents, privacy: { version: '1', text: `${input.documents.privacy.text}\u0000` } } });
  assert.throws(() => loadLegalContent(filename), /LEGAL_CONTENT_PATH inválido/);
});
