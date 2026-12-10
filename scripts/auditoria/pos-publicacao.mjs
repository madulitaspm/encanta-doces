// Auditoria pós-publicação: SOMENTE LEITURA. Faz requisições GET/HEAD anônimas ao endereço
// publicado; não usa segredo, não grava nada e não implanta. Resultado: APROVADO, REPROVADO
// ou NÃO VERIFICADO por verificação (tabela no resumo do GitHub Actions).
import { appendFileSync, readdirSync } from 'node:fs';
import { connect } from 'node:tls';
import { join } from 'node:path';

// O endereço vem da variável ENCANTA_HOST_VALIDACAO (mascarada no log pelo workflow): o subdomínio da
// conta deriva de dados pessoais e não fica no repositório público.
const HOST = String(process.env.ENCANTA_HOST_VALIDACAO ?? '');
if (!/^encanta-doces-teste\.[a-z0-9-]{1,63}\.workers\.dev$/.test(HOST)) {
  console.error(
    'ABORTADO: defina ENCANTA_HOST_VALIDACAO (encanta-doces-teste.<subdominio>.workers.dev)',
  );
  process.exit(2);
}
const SUBDOMINIO_CONTA = HOST.split('.')[1];
const BASE = `https://${HOST}`;
const linhas = [];
const registrar = (verificacao, resultado, evidencia) => {
  linhas.push({ verificacao, resultado, evidencia });
  console.log(`${resultado} | ${verificacao} | ${evidencia}`);
};
const pegar = (caminho, opcoes = {}) =>
  fetch(`${BASE}${caminho}`, {
    redirect: 'manual',
    signal: globalThis.AbortSignal.timeout(20000),
    ...opcoes,
  });

async function certificado() {
  return new Promise((resolve, reject) => {
    const s = connect({ host: HOST, port: 443, servername: HOST, rejectUnauthorized: true }, () => {
      const c = s.getPeerCertificate();
      const out = {
        autorizado: s.authorized,
        ate: c.valid_to,
        emissor: c.issuer?.O ?? c.issuer?.CN,
      };
      s.end();
      resolve(out);
    });
    s.setTimeout(20000, () => s.destroy(new Error('tempo esgotado')));
    s.on('error', reject);
  });
}

async function principal() {
  // 1. Disponibilidade
  let raiz;
  let html = '';
  try {
    raiz = await pegar('/');
    html = await raiz.text();
    registrar(
      'Disponibilidade HTTPS',
      raiz.status === 200 ? 'APROVADO' : 'REPROVADO',
      `GET / -> ${raiz.status}`,
    );
  } catch (e) {
    registrar('Disponibilidade HTTPS', 'REPROVADO', `falha: ${e.cause?.code ?? e.message}`);
    return;
  }
  // 2. TLS
  try {
    const c = await certificado();
    const dias = Math.floor((Date.parse(c.ate) - Date.now()) / 86400000);
    registrar(
      'Certificado TLS',
      c.autorizado && dias > 7 ? 'APROVADO' : 'REPROVADO',
      `cadeia válida=${c.autorizado}; emissor=${c.emissor}; vence em ${dias} dias`,
    );
  } catch (e) {
    registrar('Certificado TLS', 'REPROVADO', `falha: ${e.code ?? e.message}`);
  }
  // 3. HTTP -> HTTPS
  try {
    const r = await fetch(`http://${HOST}/`, {
      redirect: 'manual',
      signal: globalThis.AbortSignal.timeout(20000),
    });
    const alvo = r.headers.get('location') ?? '';
    const ok = [301, 302, 307, 308].includes(r.status) && alvo.startsWith('https://');
    registrar(
      'HTTP redireciona para HTTPS',
      ok ? 'APROVADO' : 'REPROVADO',
      `GET http:// -> ${r.status}${alvo ? ` ${alvo.split('?')[0]}` : ''}`,
    );
  } catch (e) {
    registrar(
      'HTTP redireciona para HTTPS',
      'NÃO VERIFICADO',
      `sem resposta em HTTP (${e.cause?.code ?? e.message})`,
    );
  }
  // 4. Interface pública de autenticação
  const temRaiz = /<div id="root"/.test(html) && /<script[^>]+src="\/assets\//.test(html);
  registrar(
    'Interface pública carrega',
    temRaiz ? 'APROVADO' : 'REPROVADO',
    temRaiz ? 'HTML com raiz React e script do próprio domínio' : 'HTML inesperado',
  );
  // 5. Rotas empresariais sem sessão
  const rotas = [
    '/api/pedidos',
    '/api/financeiro/contas',
    '/api/financeiro/titulos',
    '/api/estoque',
    '/api/auditoria',
    '/api/conversas',
    '/api/agentes/consumo',
    '/api/sessao',
  ];
  const falhas = [];
  const resp = [];
  for (const r of rotas) {
    const x = await pegar(r);
    const corpo = await x.text();
    resp.push(`${r}=${x.status}`);
    if (x.status !== 401 || corpo.length > 400 || x.headers.has('set-cookie'))
      falhas.push(`${r}=${x.status}`);
  }
  registrar(
    'Rotas empresariais bloqueadas sem sessão',
    falhas.length ? 'REPROVADO' : 'APROVADO',
    falhas.length
      ? `abertas/inesperadas: ${falhas.join(', ')}`
      : `todas 401 sem cookie: ${resp.join(' ')}`,
  );
  // 6. Cabeçalhos de segurança (na interface e na API)
  const api = await pegar('/api/pedidos');
  // CSP protege documentos HTML; a API só devolve JSON, então nela exigimos os demais cabeçalhos.
  const exigidos = [
    'content-security-policy',
    'x-content-type-options',
    'x-frame-options',
    'referrer-policy',
    'permissions-policy',
  ];
  const faltam = [];
  for (const h of exigidos) if (!raiz.headers.get(h)) faltam.push(`/:${h}`);
  for (const h of exigidos.filter((x) => x !== 'content-security-policy'))
    if (!api.headers.get(h)) faltam.push(`/api:${h}`);
  const hsts = raiz.headers.get('strict-transport-security');
  registrar(
    'Cabeçalhos de segurança',
    faltam.length ? 'REPROVADO' : 'APROVADO',
    faltam.length
      ? `ausentes: ${faltam.join(', ')}`
      : `CSP, nosniff, frame, referrer, permissions presentes; HSTS=${hsts ? 'sim' : 'não enviado'}`,
  );
  // 7. Cache
  const cacheApi = api.headers.get('cache-control') ?? '';
  registrar(
    'API não é armazenada em cache',
    /no-store/.test(cacheApi) ? 'APROVADO' : 'REPROVADO',
    `Cache-Control da API: ${cacheApi || '(ausente)'}`,
  );
  // 8. Exposição de dados/configuração
  const saude = await (await pegar('/api/saude')).text();
  const js = (html.match(/src="(\/assets\/[^"]+\.js)"/) ?? [])[1];
  const bundle = js ? await (await pegar(js)).text() : '';
  const padroes = [
    /CLOUDFLARE_API_TOKEN/,
    /ENCANTA_PROPRIETARIA_EMAIL/,
    new RegExp(SUBDOMINIO_CONTA.replace(/-/g, '[-.]?'), 'i'),
    /Bearer [A-Za-z0-9._-]{24,}/,
    /database_id/,
    /05c31b44-c748/,
    /217e9660ddf1/,
  ];
  const achados = padroes
    .filter((p) => p.test(bundle) || p.test(html) || p.test(saude))
    .map(String);
  const sondas = [
    '/.env',
    '/.git/config',
    '/wrangler.toml',
    '/package.json',
    '/apps/api/migrations/0001_inicial.sql',
  ];
  const expostos = [];
  for (const s of sondas) {
    const x = await pegar(s);
    const t = await x.text();
    if (x.status === 200 && !/<div id="root"/.test(t)) expostos.push(s);
    if (/database_id|CLOUDFLARE|\[core\]|CREATE TABLE/.test(t)) expostos.push(`${s}(conteúdo)`);
  }
  registrar(
    'Sem exposição de credenciais, configuração ou dados',
    achados.length || expostos.length ? 'REPROVADO' : 'APROVADO',
    achados.length || expostos.length
      ? `achados: ${[...achados, ...expostos].join(', ')}`
      : `/api/saude=${saude.length} bytes, bundle e HTML sem padrões sensíveis; 5 caminhos de arquivos privados não expostos`,
  );
  // 9. Versão publicada x commit autorizado (indireto: o /api/saude não publica o commit)
  const sha = process.env.GITHUB_SHA ?? '';
  let nomeLocal = '';
  try {
    const dir = join(process.cwd(), 'apps/web/dist/assets');
    nomeLocal = readdirSync(dir).find((f) => /^index-.*\.js$/.test(f)) ?? '';
  } catch {
    nomeLocal = '';
  }
  const nomeRemoto = js ? js.split('/').pop() : '';
  registrar(
    'Versão publicada = código autorizado',
    !nomeLocal ? 'NÃO VERIFICADO' : nomeLocal === nomeRemoto ? 'APROVADO' : 'REPROVADO',
    `commit desta auditoria ${sha.slice(0, 8)}; script publicado=${nomeRemoto}; build local=${nomeLocal || '(não gerado)'}`,
  );
}

await principal().catch((e) => registrar('Execução da auditoria', 'REPROVADO', e.message));
const tabela = [
  '## Auditoria pós-publicação (somente leitura)',
  '',
  '| Verificação | Resultado | Evidência |',
  '|---|---|---|',
  ...linhas.map(
    (l) => `| ${l.verificacao} | ${l.resultado} | ${l.evidencia.replaceAll('|', '/')} |`,
  ),
].join('\n');
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${tabela}\n`);
process.exit(linhas.some((l) => l.resultado === 'REPROVADO') ? 1 : 0);
