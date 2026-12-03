/** O inventário de rotas e permissões publicado para a auditoria nunca fica desatualizado. */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INVENTARIO_DE_ROTAS } from '../src/protecao/inventario';

const ARQUIVO = resolve(__dirname, '../../../docs/INVENTARIO_ROTAS_E_PERMISSOES.md');

export function gerar(): string {
  const linhas = INVENTARIO_DE_ROTAS.map(
    (r) =>
      `| ${r.metodo} | \`${r.caminho}\` | ${r.permissao ? `\`${r.permissao}\`` : 'pública'} | ${r.protegidos.length ? r.protegidos.join(', ') : '—'} | ${r.nota ?? ''} |`,
  );
  return [
    '# Inventário de rotas e permissões (gerado)',
    '',
    'Gerado de `apps/api/src/protecao/inventario.ts` (a suíte reprova rota sem classificação). Para atualizar após mudar rotas: `ATUALIZAR_DOCS=1 npx vitest run apps/api/test/inventario-doc.test.ts`.',
    '',
    `Total: ${INVENTARIO_DE_ROTAS.length} rotas.`,
    '',
    '| Método | Caminho | Permissão | Dado protegido que pode carregar | Nota |',
    '|---|---|---|---|---|',
    ...linhas,
    '',
  ].join('\n');
}

describe('inventário publicado', () => {
  it('o documento de auditoria é idêntico ao inventário do código', () => {
    if (process.env['ATUALIZAR_DOCS'] === '1') writeFileSync(ARQUIVO, gerar());
    expect(readFileSync(ARQUIVO, 'utf8')).toBe(gerar());
  });
});
