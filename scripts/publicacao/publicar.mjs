#!/usr/bin/env node
/**
 * Publicação do ambiente REMOTO DE TESTES (Cloudflare, plano gratuito, sem cartão). Uma fase por vez.
 *
 *   NODE_USE_ENV_PROXY=1 node scripts/publicacao/publicar.mjs <fase> [opções]
 *
 * Fases: verificar (leitura) · B (backup + migrações + seed) · C (configuração) · D (deploy) ·
 *        convite (convite do operador) · E (sonda da IA, só a partir de 03/12 UTC) · desativar.
 * Sem `--executar` nada é enviado à rede (simulação). Com `--executar` é obrigatório
 * `--autorizacao=<código da fase>` — só depois do "pode fazer" da proprietária para aquela fase.
 * Exige declarar o alvo: --conta=... --worker=... --d1-id=... (precisam ser idênticos aos acordados).
 * O token NUNCA é lido: o ambiente injeta o Authorization. Veja docs/AMBIENTE_REMOTO_TESTES.md.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALVO,
  Divergencia,
  FASES,
  checarPortoes,
  criarCliente,
  criarLog,
  faseB,
  faseC,
  faseConvite,
  faseD,
  faseDesativar,
  faseE,
  faseVerificar,
  lerVariaveisDoToml,
  validarAlvoDeclarado,
  VARIAVEIS_PERMITIDAS,
} from './nucleo.mjs';
import { construirPacote } from './construir.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dirEstado = join(raiz, '.publicacao');
const arqEstado = join(dirEstado, 'estado.json');

export function lerArgumentos(argv) {
  const a = { _: [] };
  for (const v of argv) {
    const m = v.match(/^--([\w-]+)(?:=(.*))?$/);
    if (m) a[m[1]] = m[2] ?? true;
    else a._.push(v);
  }
  return a;
}
const lerEstado = () => (existsSync(arqEstado) ? JSON.parse(readFileSync(arqEstado, 'utf8')) : {});
function gravarEstado(estado) {
  mkdirSync(dirEstado, { recursive: true });
  writeFileSync(arqEstado, JSON.stringify(estado, null, 2));
}

function migracoes() {
  const dir = join(raiz, 'apps/api/migrations');
  return readdirSync(dir)
    .filter((n) => /^\d{4}_.+\.sql$/.test(n))
    .sort()
    .map((nome) => ({ nome, sql: readFileSync(join(dir, nome), 'utf8') }));
}

export async function principal(argv, { buscar = fetch, saida = console.log } = {}) {
  const args = lerArgumentos(argv);
  const fase = args._[0];
  const log = criarLog({
    segredos: process.env.CLOUDFLARE_API_TOKEN ? [process.env.CLOUDFLARE_API_TOKEN] : [],
    saida: (l) => {
      saida(l);
      try {
        mkdirSync(dirEstado, { recursive: true });
        appendFileSync(join(dirEstado, 'log.txt'), l + '\n');
      } catch {
        /* log em arquivo é opcional */
      }
    },
  });
  if (!FASES.includes(fase))
    throw new Divergencia(`Uso: publicar.mjs <${FASES.join('|')}> [--executar --autorizacao=...]`);
  const executar = args.executar === true;
  const estado = lerEstado();
  checarPortoes({ fase, executar, autorizacao: args.autorizacao, estado });

  // Alvo: na execução é obrigatório declará-lo; na simulação, se declarado, também precisa conferir.
  if (executar || args.conta || args.worker || args['d1-id'])
    validarAlvoDeclarado({ conta: args.conta, worker: args.worker, d1Id: args['d1-id'] });
  if (process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_ACCOUNT_ID !== ALVO.conta)
    throw new Divergencia('CLOUDFLARE_ACCOUNT_ID do ambiente diverge da conta acordada');

  const toml = readFileSync(join(raiz, 'apps/api/wrangler.toml'), 'utf8');
  const doToml = lerVariaveisDoToml(toml);

  if (!executar) {
    log.registrar(
      fase,
      'SIMULAÇÃO — nenhuma chamada à rede',
      `alvo: conta ${ALVO.conta}, Worker ${ALVO.worker}, D1 ${ALVO.d1Nome}`,
    );
    if (fase === 'B')
      log.registrar(
        fase,
        'faria',
        `Time Travel + ${migracoes().length} migrações (somente as ainda não aplicadas) + seed fictício`,
      );
    if (fase === 'C')
      log.registrar(
        fase,
        'faria',
        `ler o subdomínio da conta e definir ${VARIAVEIS_PERMITIDAS.length} variáveis (ACESSO_ORIGEM calculada)`,
      );
    if (fase === 'D') {
      const p = construirPacote({ raiz });
      log.registrar(fase, 'pacote local montado', JSON.stringify(p.resumo));
    }
    return { simulacao: true };
  }

  // No GitHub Actions o token vem de um segredo do repositório (CLOUDFLARE_API_TOKEN); no ambiente
  // com proxy de credencial ele não é definido e o proxy injeta o cabeçalho.
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const cliente = criarCliente({
    buscar,
    log,
    fase,
    ...(token ? { token, segredos: [token] } : {}),
  });
  let resumo;
  if (fase === 'verificar') resumo = await faseVerificar({ cliente, log });
  else if (fase === 'B')
    resumo = await faseB({
      cliente,
      log,
      migracoes: migracoes(),
      seed: readFileSync(join(raiz, 'apps/api/seed/remoto-teste.sql'), 'utf8'),
    });
  else if (fase === 'C') {
    resumo = await faseC({ cliente, log, doToml, limiteNeurons: args['limite-neurons'] });
    estado.config = { origem: resumo.origem, variaveis: resumo.variaveis };
  } else if (fase === 'D') {
    if (!estado.config?.variaveis) throw new Divergencia('Sem configuração da fase C');
    const pacote = construirPacote({ raiz });
    log.registrar('D', 'pacote', JSON.stringify(pacote.resumo));
    resumo = await faseD({
      cliente,
      log,
      pacote,
      variaveis: estado.config.variaveis,
      origem: estado.config.origem,
      buscarPublico: buscar,
    });
  } else if (fase === 'convite') {
    const ident = typeof args.usuario === 'string' ? args.usuario : 'teste-proprietaria';
    const r = await faseConvite({
      cliente,
      log,
      identificador: ident,
      origem: estado.config.origem,
      minutos: args.minutos ? Number(args.minutos) : 15,
      gerar: () => ({
        token: randomBytes(32).toString('base64url'),
        id: randomUUID(),
        agora: Date.now(),
      }),
    });
    saida(`LINK DO CONVITE (uso único; não é registrado): ${r.link}`);
    resumo = { emitido: true };
  } else if (fase === 'E') resumo = await faseE({ cliente, log });
  else if (fase === 'desativar') resumo = await faseDesativar({ cliente, log });

  if (fase !== 'convite') {
    estado[fase] = { concluidaEm: new Date().toISOString(), resumo };
    gravarEstado(estado);
  }
  return { resumo };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal(process.argv.slice(2)).catch((e) => {
    console.error(`ABORTADO: ${e.message}`);
    process.exit(e instanceof Divergencia ? 3 : 1);
  });
}
