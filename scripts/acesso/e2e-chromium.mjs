#!/usr/bin/env node
/**
 * Teste de INTEGRAÇÃO LOCAL no Chromium com AUTENTICADOR VIRTUAL (WebAuthn de verdade, criptografia real do
 * navegador) contra o Worker real em workerd (`wrangler dev --env local-sessao`) e o front de PRODUÇÃO.
 * Nada remoto: D1 local, dados fictícios. Uso:
 *   node scripts/acesso/e2e-chromium.mjs <pastaDeEvidencias> <pastaDoEstadoLocalDoWrangler>
 * Requer o Worker em http://localhost:8787 e o pacote `playwright` instalado globalmente.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ORIGEM = 'http://localhost:8787';
const [saida, estado] = process.argv.slice(2);
if (!saida || !estado) {
  console.error('uso: e2e-chromium.mjs <pastaDeEvidencias> <estadoWrangler>');
  process.exit(2);
}
mkdirSync(saida, { recursive: true });
const raiz = fileURLToPath(new URL('../..', import.meta.url));
const resultados = [];
const ok = (nome, cond, extra = '') => {
  resultados.push({ nome, ok: !!cond, extra: String(extra).slice(0, 300) });
  console.log(
    `${cond ? 'OK  ' : 'FALHA'} ${nome}${extra ? ` — ${String(extra).slice(0, 120)}` : ''}`,
  );
};
const d1 = (sql) =>
  execFileSync(
    'pnpm',
    [
      'exec',
      'wrangler',
      'd1',
      'execute',
      'DB',
      '--local',
      '--env',
      'local-sessao',
      '--persist-to',
      estado,
      '--command',
      sql,
    ],
    { cwd: join(raiz, 'apps/api'), encoding: 'utf8', stdio: 'pipe' },
  );
const convite = (usuario = 'dona') => {
  const j = JSON.parse(
    execFileSync(
      'node',
      [
        join(raiz, 'scripts/acesso/operador.mjs'),
        'convite',
        '--usuario',
        usuario,
        '--origem',
        ORIGEM,
        '--minutos',
        '30',
      ],
      { encoding: 'utf8' },
    ),
  );
  d1(j.sql.replace(/\n/g, ' '));
  return j.link;
};
const revogarTudo = (usuario = 'dona') =>
  d1(
    JSON.parse(
      execFileSync(
        'node',
        [join(raiz, 'scripts/acesso/operador.mjs'), 'revogar-tudo', '--usuario', usuario],
        { encoding: 'utf8' },
      ),
    ).sql.replace(/\n/g, ' '),
  );

const navegador = await chromium.launch({ args: ['--no-sandbox'] });
async function aparelho(viewport, nome) {
  const ctx = await navegador.newContext({ viewport, deviceScaleFactor: 2, baseURL: ORIGEM });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  page.on('pageerror', (e) => ok(`${nome}: erro de página`, false, e.message));
  return { ctx, page, nome };
}
const foto = (a, nome) => a.page.screenshot({ path: join(saida, `${nome}.png`), fullPage: true });
const botao = (a, nome) => a.page.getByRole('button', { name: nome });

const tablet = await aparelho({ width: 820, height: 1180 }, 'tablet');
const celular = await aparelho({ width: 390, height: 844 }, 'celular');
try {
  // 1) sem sessão: entrada
  await tablet.page.goto('/');
  await botao(tablet, 'Entrar com a chave de acesso').waitFor();
  ok(
    'sem sessão: tela de entrada com a chave de acesso (sem menu, sem seletor de perfil)',
    (await tablet.page.getByRole('navigation').count()) === 0 &&
      (await tablet.page.getByLabel('Perfil de desenvolvimento').count()) === 0,
  );
  await foto(tablet, '01-entrada-tablet');

  // 2) cadastro do tablet pelo convite do operador
  const link1 = convite();
  ok(
    'convite do operador: link com fragmento (#) e 43 caracteres',
    /\/convite#[A-Za-z0-9_-]{43}$/.test(link1),
  );
  await tablet.page.goto(link1);
  await tablet.page.getByLabel('Nome deste aparelho').waitFor();
  ok(
    'o convite foi apagado do endereço (fragmento removido)',
    !tablet.page.url().includes('#'),
    tablet.page.url(),
  );
  await foto(tablet, '02-convite-tablet');
  await tablet.page.getByLabel('Nome deste aparelho').fill('Tablet (teste)');
  await botao(tablet, 'Criar chave de acesso').click();
  await tablet.page.getByRole('navigation').waitFor();
  ok(
    'cadastro do tablet com passkey real (autenticador virtual) e entrada automática',
    tablet.page.url() === `${ORIGEM}/`,
  );
  await foto(tablet, '03-minha-empresa-tablet');
  const ck = (await tablet.ctx.cookies()).find((c) => c.name === 'encanta_sessao');
  ok(
    'cookie de sessão: HttpOnly, SameSite=Strict, 256 bits',
    ck?.httpOnly === true && ck.sameSite === 'Strict' && ck.value.length === 43,
    `${ck?.httpOnly}/${ck?.sameSite}`,
  );
  ok(
    'o JavaScript da página NÃO enxerga o cookie de sessão',
    !(await tablet.page.evaluate('document.cookie')).includes('encanta_sessao'),
  );
  const ses = await tablet.page.evaluate("fetch('/api/sessao').then(r => r.json())");
  ok(
    'API devolve a identidade do BANCO (dona, proprietária)',
    ses.usuario === 'dona' && ses.perfil === 'proprietaria',
  );

  // 3) convite não pode ser reutilizado
  const intruso = await aparelho({ width: 390, height: 844 }, 'intruso');
  await intruso.page.goto(link1);
  await botao(intruso, 'Criar chave de acesso').click();
  await intruso.page.getByRole('alert').waitFor();
  ok(
    'convite já usado é recusado com mensagem clara',
    /não vale mais/.test(await intruso.page.getByRole('alert').innerText()),
  );
  await foto(intruso, '04-convite-usado-celular');
  await intruso.ctx.close();

  // 4) segundo aparelho (celular) por convite emitido pela própria proprietária logada
  await tablet.page.goto('/sessao');
  await tablet.page.getByRole('heading', { name: 'Aparelhos e acesso' }).waitFor();
  await foto(tablet, '05-aparelhos-tablet');
  await botao(tablet, 'Adicionar outro aparelho').click();
  const link2 = await tablet.page.getByLabel('Link do convite').inputValue();
  ok(
    'convite para o 2º aparelho emitido pela tela (confirmação recente com passkey)',
    /\/convite#[A-Za-z0-9_-]{43}$/.test(link2),
  );
  await celular.page.goto(link2);
  await celular.page.getByLabel('Nome deste aparelho').fill('Celular (teste)');
  await foto(celular, '06-convite-celular');
  await botao(celular, 'Criar chave de acesso').click();
  await celular.page.getByRole('navigation').waitFor();
  const ses2 = await celular.page.evaluate("fetch('/api/sessao').then(r => r.json())");
  ok('2º aparelho cadastrado: mesma pessoa, sessão própria', ses2.usuario === 'dona');
  await foto(celular, '07-minha-empresa-celular');
  await tablet.page.reload();
  await tablet.page.getByRole('heading', { name: 'Aparelhos e acesso' }).waitFor();
  ok(
    'a lista do tablet mostra os dois aparelhos',
    (await tablet.page.getByText('Celular (teste)').count()) > 0 &&
      (await tablet.page.getByText('Tablet (teste)').count()) > 0,
  );

  // 5) sair e entrar de novo com a chave
  await celular.page.goto('/sessao');
  await celular.page.getByRole('heading', { name: 'Aparelhos e acesso' }).waitFor();
  await foto(celular, '08-aparelhos-celular');
  await botao(celular, 'Sair deste aparelho').click();
  await botao(celular, 'Entrar com a chave de acesso').waitFor();
  ok('sair encerra a sessão deste aparelho (volta para a entrada)', true);
  await botao(celular, 'Entrar com a chave de acesso').click();
  await celular.page.getByRole('navigation').waitFor();
  ok(
    'entrada diária: um toque na chave de acesso cria sessão nova',
    (await celular.page.evaluate("fetch('/api/sessao').then(r => r.status)")) === 200,
  );

  // 6) negativos pela API, sem cookie
  const api = await navegador.newContext({ baseURL: ORIGEM });
  const sem = await api.request.get('/api/pedidos');
  ok('sem cookie: dados da empresa recusados (401)', sem.status() === 401);
  const csrf = await api.request.post('/api/acesso/passkey/entrada/opcoes', { data: {} });
  ok(
    'CSRF: POST sem Origin é recusado (403 ORIGEM_INVALIDA)',
    csrf.status() === 403 && (await csrf.json()).erro === 'ORIGEM_INVALIDA',
  );
  const csrf2 = await api.request.post('/api/acesso/passkey/entrada/opcoes', {
    data: {},
    headers: { origin: 'https://evil.example' },
  });
  ok('CSRF: Origin de outro site é recusado (403)', csrf2.status() === 403);
  const cab = (await api.request.get('/api/saude')).headers();
  ok(
    'cabeçalhos de segurança da API',
    cab['x-content-type-options'] === 'nosniff' &&
      cab['x-frame-options'] === 'DENY' &&
      cab['referrer-policy'] === 'no-referrer',
  );
  const html = await api.request.get('/');
  ok(
    'CSP e cabeçalhos do front (assets)',
    /default-src 'self'/.test(html.headers()['content-security-policy'] ?? '') &&
      html.headers()['x-frame-options'] === 'DENY',
  );
  await api.close();

  // 7) remover aparelho / último aparelho / sair de todos
  await tablet.page.reload();
  await tablet.page.getByRole('heading', { name: 'Aparelhos e acesso' }).waitFor();
  await botao(tablet, 'Remover Celular (teste)').click();
  await botao(tablet, 'Sim, remover').click();
  await botao(tablet, 'Remover Celular (teste)').waitFor({ state: 'detached' });
  ok(
    'aparelho removido pela tela (a sessão dele cai junto)',
    (await celular.page.evaluate("fetch('/api/sessao').then(r => r.status)")) === 401,
  );
  await botao(tablet, 'Remover Tablet (teste)').click();
  await botao(tablet, 'Sim, remover').click();
  await tablet.page.getByText(/único aparelho cadastrado/).waitFor();
  ok('o último aparelho NÃO pode ser removido', true);
  await foto(tablet, '09-ultimo-aparelho-tablet');
  await botao(tablet, 'Sair de todos os aparelhos').click();
  await botao(tablet, 'Entrar com a chave de acesso').waitFor();
  ok('sair de todos: volta para a entrada', true);

  // 8) revogação pelo operador e recuperação com o aparelho antigo perdido
  await botao(tablet, 'Entrar com a chave de acesso').click();
  await tablet.page.getByRole('navigation').waitFor();
  revogarTudo();
  ok(
    'operador revoga tudo: a sessão aberta cai na próxima requisição',
    (await tablet.page.evaluate("fetch('/api/sessao').then(r => r.status)")) === 401,
  );
  await tablet.page.reload();
  await botao(tablet, 'Entrar com a chave de acesso').click();
  await tablet.page.getByRole('alert').waitFor();
  ok(
    'chave antiga (aparelho perdido) NÃO entra mais depois da revogação',
    /Não foi possível confirmar/.test(await tablet.page.getByRole('alert').innerText()),
  );
  await foto(tablet, '10-chave-revogada-tablet');
  const link3 = convite();
  const novo = await aparelho({ width: 820, height: 1180 }, 'novo-tablet');
  await novo.page.goto(link3);
  await novo.page.getByLabel('Nome deste aparelho').fill('Tablet novo');
  await botao(novo, 'Criar chave de acesso').click();
  await novo.page.getByRole('navigation').waitFor();
  ok(
    'recuperação: SÓ um novo convite do operador recadastra um aparelho',
    (await novo.page.evaluate("fetch('/api/sessao').then(r => r.json())")).usuario === 'dona',
  );
  await novo.ctx.close();
} catch (e) {
  ok('execução sem exceção', false, e.message);
} finally {
  writeFileSync(join(saida, 'resultado-e2e.json'), JSON.stringify(resultados, null, 2));
  await navegador.close();
}
const falhas = resultados.filter((r) => !r.ok);
console.log(`\n${resultados.length - falhas.length}/${resultados.length} verificações OK`);
process.exit(falhas.length ? 1 : 0);
