// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Compila o front-end em modo PRODUÇÃO (build real do Vite, em pasta temporária) e examina o
 * pacote gerado. Prova que a identidade de desenvolvimento não vai para produção e que nada
 * depende de servidores de terceiros em tempo de execução.
 */
const RAIZ = join(__dirname, '../..');
let saida = '';
const NODE_ENV_ORIGINAL = process.env.NODE_ENV;
let arquivos: string[] = [];

const todos = (pasta: string): string[] =>
  readdirSync(pasta).flatMap((n) => {
    const c = join(pasta, n);
    return statSync(c).isDirectory() ? todos(c) : [c];
  });

beforeAll(async () => {
  // O Vitest roda com NODE_ENV=test; o build de produção exige NODE_ENV=production (define DEV=false).
  process.env.NODE_ENV = 'production';
  saida = mkdtempSync(join(tmpdir(), 'encanta-web-'));
  await build({
    root: RAIZ,
    mode: 'production',
    logLevel: 'silent',
    build: { outDir: saida, emptyOutDir: true },
  });
  arquivos = todos(saida);
}, 120_000);

afterAll(() => {
  process.env.NODE_ENV = NODE_ENV_ORIGINAL;
  if (saida.includes('encanta-web-')) rmSync(saida, { recursive: true, force: true });
});

const textoDe = (extensoes: RegExp) =>
  arquivos
    .filter((f) => extensoes.test(f))
    .map((f) => readFileSync(f, 'utf8'))
    .join('\n');

describe('build de produção (03A-5, 03A-2)', () => {
  it('gerou HTML, JavaScript e CSS', () => {
    expect(arquivos.some((f) => f.endsWith('index.html'))).toBe(true);
    expect(textoDe(/\.js$/).length).toBeGreaterThan(10_000);
    expect(textoDe(/\.css$/).length).toBeGreaterThan(1_000);
  });

  it('NÃO contém o cabeçalho de desenvolvimento nem os usuários de desenvolvimento', () => {
    const js = textoDe(/\.(js|html|css)$/);
    for (const trecho of [
      'x-dev-usuario',
      'x-dev-perfil',
      'dev-proprietaria',
      'dev-producao',
      'dev-atendimento',
      'dev-marketing',
      'Perfil de desenvolvimento',
      'identidade DEV',
    ])
      expect(js, trecho).not.toContain(trecho);
  });

  it('o pacote contém o necessário para o cliente somente de leitura (sessão e rotas de leitura)', () => {
    const js = textoDe(/\.js$/);
    expect(js).toContain('/api/sessao');
    expect(js).toContain('/api/indicadores');
  });

  it('nenhuma URL de terceiros no HTML, JavaScript ou CSS gerados (fontes são locais)', () => {
    const tudo = textoDe(/\.(js|html|css)$/);
    const urls = [...tudo.matchAll(/https?:\/\/[^\s"'`)\\]+/g)].map((m) => m[0]);
    // O React e a biblioteca de passkey (@simplewebauthn/browser) citam URLs de DOCUMENTAÇÃO em mensagens de erro (assim como react-dropzone/Recharts/Redux: MDN, redux.js.org; e o Konva do Ateliê: konvajs.org e créditos do StackBlur em comentários/avisos da biblioteca);
    // nenhuma é requisitada (e a CSP do ambiente remoto só permite `connect-src 'self'`).
    const suspeitas = urls.filter(
      (u) =>
        !/react\.dev|reactjs\.org|w3\.org|github\.com\/facebook\/react|^https:\/\/simplewebauthn\.dev\/docs\/|developer\.mozilla\.org|redux(-toolkit)?\.js\.org|^https:\/\/bit\.ly\/3cXEKWf|^https?:\/\/(www\.)?(konvajs\.org|konvajs\.github\.io|quasimondo\.com|flattr\.com)\/|^https:\/\/github\.com\/konvajs\//.test(
          u,
        ),
    );
    expect(suspeitas, JSON.stringify(suspeitas)).toEqual([]);
    expect(tudo).not.toMatch(/fonts\.googleapis|fonts\.gstatic|cdn\./);
  });

  it('as fontes e suas licenças são publicadas junto do aplicativo', () => {
    const nomes = arquivos.map((f) => f.slice(saida.length));
    expect(nomes.filter((n) => /\/fontes\/.*\.woff2$/.test(n)).length).toBeGreaterThanOrEqual(9);
    expect(nomes.some((n) => n.includes('/fontes/licencas/caprasimo-OFL-1.1.txt'))).toBe(true);
  });

  it('o CSS publicado referencia as fontes locais por caminho absoluto do próprio site', () => {
    const css = textoDe(/\.css$/);
    expect(css).toContain('/fontes/caprasimo-latin-400.woff2');
  });
});
