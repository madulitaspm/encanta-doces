import { execFileSync } from 'node:child_process';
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
const estadoYml = readFileSync(
  new URL('../../.github/workflows/estado-privado-branch.yml', import.meta.url),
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
    expect(e).toMatch(/environment: ambiente-teste\n/);
    expect(e).toMatch(/inputs\.executar/);
    expect(e).toMatch(/autorização/);
  });
  it('trava da fase D: ambiente próprio e variável exata do commit, antes de qualquer aprovação', () => {
    const e = bloco('executar');
    expect(e).toMatch(
      /inputs\.fase != 'D' \|\| \(vars\.ENCANTA_FASE_D_AUTORIZADA != '' && vars\.ENCANTA_FASE_D_AUTORIZADA == github\.sha && github\.run_attempt == 1\)/,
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
    // Reuso do CI só com commit de disparo que altera apenas o sinal; senão roda a bateria completa.
    expect(wrapper).toContain('git diff --name-only HEAD~1 HEAD');
    expect(wrapper).toContain('.conclusion == "success"');
    expect(wrapper).toMatch(
      /if: \$\{\{ steps\.reuso\.outputs\.ok != 'true' \}\}\n\s+run: pnpm verificar/,
    );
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
    expect(bloco('executar')).toMatch(/environment: ambiente-teste\n/);
  });
});

describe('menor privilégio do e-mail da proprietária', () => {
  it('o e-mail só chega ao passo quando a fase é D', () => {
    expect(bloco('executar')).toContain(
      "ENCANTA_PROPRIETARIA_EMAIL: ${{ inputs.fase == 'D' && secrets.ENCANTA_PROPRIETARIA_EMAIL || '' }}",
    );
    expect((sem.match(/secrets\.ENCANTA_PROPRIETARIA_EMAIL/g) ?? []).length).toBe(1);
  });
});

describe('gatilho exclusivo da fase estado (somente leitura)', () => {
  const e = estadoYml.replace(/^\s*#.*$/gm, '');
  const job = (nome) => {
    const i = e.indexOf(`\n  ${nome}:\n`);
    expect(i).toBeGreaterThan(0);
    const resto = e.slice(i + 1);
    const f = resto.slice(5).search(/\n {2}[a-z]+:\n/);
    return f < 0 ? resto : resto.slice(0, f + 5);
  };
  it('push deliberado: só a branch autorizada e só o arquivo-sinal próprio', () => {
    expect(e).toMatch(
      /on:\s+push:\s+branches: \[claude\/conclusao-integral\]\s+paths:\s+- \.github\/validacao\/encanta-estado\.txt\s/,
    );
    expect(e).not.toMatch(
      /workflow_dispatch|workflow_call|pull_request|schedule:|refs\/heads\/main|\bmain\b/,
    );
    expect(e).toContain('git diff --name-only HEAD~1 HEAD');
  });
  it('autorização vinculada ao commit e de uso único nos dois jobs', () => {
    for (const j of ['autorizar', 'estado']) {
      const b = job(j);
      expect(b).toContain('github.sha == vars.ENCANTA_ESTADO_COMMIT');
      expect(b).toContain('github.run_attempt == 1');
      expect(b).toContain("github.ref == 'refs/heads/claude/conclusao-integral'");
    }
    expect(job('autorizar')).toContain("vars.ENCANTA_ESTADO_COMMIT != ''");
    expect(job('autorizar')).toMatch(
      /actions\/workflows\/estado-privado-branch\.yml\/runs\?head_sha=\$GITHUB_SHA/,
    );
    expect(job('estado')).toContain('needs: autorizar');
    expect(e).not.toMatch(/ENCANTA_VALIDACAO_COMMIT|ENCANTA_FASE_D_AUTORIZADA/);
  });
  it('executa SOMENTE a fase estado, no ambiente-teste protegido, sem D1 nem outras fases', () => {
    const b = job('estado');
    expect(b).toMatch(/environment: ambiente-teste\n/);
    expect(e).not.toMatch(/ambiente-teste-d|uses: \.\/\.github\/workflows/);
    const execucoes = e.match(/publicar\.mjs [^\n]*/g) ?? [];
    expect(execucoes).toHaveLength(1);
    expect(execucoes[0]).toMatch(
      /^publicar\.mjs estado --conta=\S+ --worker=encanta-doces-teste --d1-id=\S+ --executar --autorizacao=AUTORIZADO-LEITURA$/,
    );
    expect(e).not.toMatch(
      /AUTORIZADO-(?:B|C|D)\b|fase: (?:B|C|D)\b|ENCANTA_PROPRIETARIA_EMAIL|wrangler|d1 execute/,
    );
    expect(e).not.toMatch(/build|set -x|--debug|echo[^\n]*\$CLOUDFLARE_API_TOKEN/);
  });
  it('prefere o token de leitura e só entrega o geral quando o de leitura não existe', () => {
    expect(job('estado')).toContain(
      "CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN_LEITURA == '' && secrets.CLOUDFLARE_API_TOKEN || '' }}",
    );
    expect(job('autorizar')).not.toMatch(/secrets\.|environment:/);
  });
  it('permissões mínimas e serialização com o ambiente-teste', () => {
    expect(e).toMatch(/^permissions:\s+contents: read\n/m);
    expect(job('estado')).toMatch(/permissions:\s+contents: read\n/);
    expect(job('estado')).not.toMatch(/actions: read|write/);
    expect(e).toMatch(/group: ambiente-teste\s+cancel-in-progress: false/);
    expect(e).toContain('persist-credentials: false');
  });
});

describe('repositório público sem dados pessoais da proprietária', () => {
  it('nenhum arquivo versionado traz e-mail pessoal nem o subdomínio da conta', () => {
    const raiz = new URL('../../', import.meta.url);
    const arquivos = execFileSync('git', ['ls-files'], { cwd: raiz, encoding: 'utf8' })
      .split('\n')
      .filter((n) => /\.(?:md|mjs|js|ts|tsx|json|ya?ml|txt|toml|sql)$/.test(n))
      .filter((n) => !['docs/LICENCAS_TERCEIROS.md', 'pnpm-lock.yaml'].includes(n));
    // O padrão é montado em partes para que este próprio arquivo não o contenha.
    const pessoal = new RegExp(
      ['@(?:gmail|hotmail|outlook|yahoo|icloud)\\.', ['eduard', 'aspm'].join('')].join('|'),
      'i',
    );
    const achados = arquivos.filter((n) => pessoal.test(readFileSync(new URL(n, raiz), 'utf8')));
    expect(achados).toEqual([]);
  });
});
