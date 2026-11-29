import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FIXTURE_PERFIS, PERMISSOES_TODAS } from '../testes/apoio';
import { PERFIS, PERMISSOES } from './permissoes';

/**
 * Contrato com o RBAC (03A-5). O teste LÊ `apps/api/src/auth/rbac.ts` COMO TEXTO — não importa,
 * não altera e não depende do servidor — e confirma que as permissões, os perfis e as fixtures de
 * sessão do front-end são idênticos às permissões reais. Se o RBAC mudar, este teste falha.
 */
const arquivo = join(__dirname, '../../../api/src/auth/rbac.ts');
const texto = readFileSync(arquivo, 'utf8');

const strings = (trecho: string): string[] =>
  [...trecho.matchAll(/'([^']+)'/g)].map((m) => m[1] as string);

const permissoesReais = strings(
  /export const PERMISSOES = \[([\s\S]*?)\] as const/.exec(texto)?.[1] ?? '',
);
const bloco = /PERMISSOES_POR_PERFIL[^=]*=\s*{([\s\S]*?)\n};/.exec(texto)?.[1] ?? '';
const perfilReal = (nome: string): string[] => {
  const m = new RegExp(`\\n\\s*${nome}:\\s*(\\[[\\s\\S]*?\\]|PERMISSOES)`).exec(`\n${bloco}`);
  if (!m) return [];
  return m[1] === 'PERMISSOES' ? permissoesReais : strings(m[1] as string);
};

describe('contrato com apps/api/src/auth/rbac.ts (leitura como texto)', () => {
  it('a leitura do arquivo encontrou o RBAC real (guarda contra regex vazia)', () => {
    expect(permissoesReais.length).toBe(23);
    expect(bloco).toContain('proprietaria');
  });

  it('a lista de permissões do front-end é idêntica à do servidor', () => {
    expect([...PERMISSOES]).toEqual(permissoesReais);
    expect([...PERMISSOES_TODAS]).toEqual(permissoesReais);
  });

  it('os perfis do front-end são os do servidor', () => {
    expect([...PERFIS].sort()).toEqual(['atendimento', 'marketing', 'producao', 'proprietaria']);
    for (const perfil of PERFIS) expect(perfilReal(perfil).length, perfil).toBeGreaterThan(0);
  });

  it.each(PERFIS)('as fixtures do perfil %s são idênticas às permissões reais', (perfil) => {
    expect([...FIXTURE_PERFIS[perfil]]).toEqual(perfilReal(perfil));
  });

  it('caso obrigatório: Produção NÃO tem financeiro:ler, indicadores:ler nem aprovacoes:ler', () => {
    expect(perfilReal('producao')).not.toContain('financeiro:ler');
    expect(FIXTURE_PERFIS.producao).not.toContain('financeiro:ler');
    expect(FIXTURE_PERFIS.producao).not.toContain('indicadores:ler');
    expect(FIXTURE_PERFIS.producao).not.toContain('aprovacoes:ler');
  });

  it('Atendimento e Marketing não têm entradas nem alertas', () => {
    for (const p of ['atendimento', 'marketing'] as const) {
      expect(FIXTURE_PERFIS[p]).not.toContain('entradas:ler');
      expect(FIXTURE_PERFIS[p]).not.toContain('alertas:ler');
    }
  });
});
