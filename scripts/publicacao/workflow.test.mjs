import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const yml = readFileSync(
  new URL('../../.github/workflows/ambiente-teste.yml', import.meta.url),
  'utf8',
);
const wrapper = readFileSync(
  new URL('../../.github/workflows/publicacao-privada-branch.yml', import.meta.url),
  'utf8',
);
const sem = yml.replace(/^\s*#.*$/gm, '');
const bloco = (nome) => {
  const i = sem.indexOf(`\n  ${nome}:\n`);
  expect(i).toBeGreaterThan(0);
  const resto = sem.slice(i + 1);
  const f = resto.slice(5).search(/\n {2}[a-z]+:\n/);
  return f < 0 ? resto : resto.slice(0, f + 5);
};

describe('B06 — workflow do ambiente de teste', () => {
  it('nunca menciona a main e só roda na branch autorizada', () => {
    expect(sem).not.toMatch(/refs\/heads\/main/);
    expect(sem).not.toMatch(/\bpull_request|\bpush:|\bschedule:/);
    expect(sem).toMatch(/on:\s+workflow_dispatch:/);
    for (const j of ['simulacao', 'executar'])
      expect(bloco(j)).toMatch(/github\.ref == 'refs\/heads\/claude\/conclusao-integral'/);
  });
  it('simulação não usa ambiente nem segredo; execução usa ambiente aprovado e exige código', () => {
    const s = bloco('simulacao');
    expect(s).not.toMatch(/secrets\.|environment:|CLOUDFLARE_API_TOKEN/);
    const e = bloco('executar');
    expect(e).toMatch(
      /environment: \$\{\{ inputs\.fase == 'D' && 'ambiente-teste-d' \|\| 'ambiente-teste' \}\}/,
    );
    expect(e).toMatch(/inputs\.executar/);
    expect(e).toMatch(/autorização/);
  });
  it('trava da fase D: ambiente próprio e variável exata do commit, antes de qualquer aprovação', () => {
    const e = bloco('executar');
    expect(e).toMatch(
      /inputs\.fase != 'D' \|\| \(vars\.ENCANTA_FASE_D_AUTORIZADA != '' && vars\.ENCANTA_FASE_D_AUTORIZADA == github\.sha\)/,
    );
    expect(e).toMatch(/FASE_D_AUTORIZADA: \$\{\{ vars\.ENCANTA_FASE_D_AUTORIZADA \}\}/);
    expect(e).toMatch(/Fase D sem autorização do commit/);
    expect(sem).toMatch(/options: \[verificar, estado, B, C, D, desativar\]/);
  });
  it('o token só aparece no passo do script, mascarado, e nunca é impresso', () => {
    expect((sem.match(/secrets\.CLOUDFLARE_API_TOKEN/g) ?? []).length).toBe(1);
    expect(sem).toMatch(/::add-mask::/);
    expect(sem).not.toMatch(/echo[^\n]*\$CLOUDFLARE_API_TOKEN(?!")/);
    expect(sem).not.toMatch(/set -x|--debug/);
  });
  it('não injeta entradas no shell, não gera convites nem chama IA e compila a interface', () => {
    expect(sem).not.toMatch(/\[ -n .*inputs\.autorizacao/);
    expect(sem).not.toMatch(/options:.*(?:convite|, E,)/);
    expect((sem.match(/pnpm --filter @encanta\/web build/g) ?? []).length).toBe(2);
  });
  it('concorrência serializa sem cancelar e as permissões são só leitura', () => {
    expect(sem).toMatch(/group: ambiente-teste\s+cancel-in-progress: false/);
    expect(sem).toMatch(/permissions:\s+contents: read/);
  });
});

describe('gatilho deliberado sem a branch padrão', () => {
  it('exige branch, arquivo-sinal e SHA aprovado; reaproveita os portões e exclui IA e convite', () => {
    expect(wrapper).toMatch(/branches: \[claude\/conclusao-integral\]/);
    expect(wrapper).toContain('.github/validacao/encanta-publicacao.txt');
    expect(wrapper).toContain('github.sha == vars.ENCANTA_VALIDACAO_COMMIT');
    expect(wrapper).toContain('run: pnpm verificar');
    expect((wrapper.match(/uses: \.\/\.github\/workflows\/ambiente-teste.yml/g) ?? []).length).toBe(
      4,
    );
    expect(wrapper).not.toMatch(/secrets: inherit|fase: convite|fase: E/);
    expect(sem).toMatch(/workflow_call:\s+secrets:\s+CLOUDFLARE_API_TOKEN:/);
  });
  it('repassa somente os segredos nomeados, sem tirar a execução do ambiente protegido', () => {
    expect(
      wrapper.match(/CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/g) ?? [],
    ).toHaveLength(4);
    expect(
      wrapper.match(
        /ENCANTA_PROPRIETARIA_EMAIL: \$\{\{ secrets\.ENCANTA_PROPRIETARIA_EMAIL \}\}/g,
      ) ?? [],
    ).toHaveLength(1);
    expect(wrapper.slice(wrapper.indexOf('\n  worker:'))).toContain('ENCANTA_PROPRIETARIA_EMAIL:');
    expect(bloco('executar')).toContain("'ambiente-teste-d' || 'ambiente-teste'");
  });
});
