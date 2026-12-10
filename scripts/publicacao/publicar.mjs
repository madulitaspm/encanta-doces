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
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALVO,
  Divergencia,
  EstadoIncompleto,
  FASES,
  checarPortoes,
  criarCliente,
  criarLog,
  exigirPreRequisitos,
  faseB,
  faseC,
  faseConvite,
  faseD,
  faseDesativar,
  faseE,
  faseEstado,
  faseVerificar,
  consumirAutorizacaoD,
  fumacaPrivada,
  EMAIL_PROPRIETARIA,
  vincularProprietariaDeValidacao,
  gravarEstadoFase,
  hashJson,
  lerEstadoFase,
  validarContexto,
  verificarIdentidade,
  validarRegistro,
  lerVariaveisDoToml,
  validarAlvoDeclarado,
  VARIAVEIS_PERMITIDAS,
} from './nucleo.mjs';
import { construirPacote } from './construir.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dirEstado = join(raiz, '.publicacao');

export function lerArgumentos(argv) {
  const a = { _: [] };
  for (const v of argv) {
    const m = v.match(/^--([\w-]+)(?:=(.*))?$/);
    if (m) a[m[1]] = m[2] ?? true;
    else a._.push(v);
  }
  return a;
}
/**
 * Contexto da execução (branch, commit, execução). No GitHub Actions vem do próprio runner; localmente
 * vem do git e exige árvore limpa (o commit precisa representar o código que será publicado).
 */
export function contextoDeExecucao(env = process.env) {
  if (env.GITHUB_ACTIONS === 'true') {
    if (env.GITHUB_REF !== `refs/heads/${env.GITHUB_REF_NAME}`)
      throw new Divergencia('A execução não parte de uma branch (tag/PR não são aceitos)');
    return {
      branch: env.GITHUB_REF_NAME,
      commit: env.GITHUB_SHA,
      runId: env.GITHUB_RUN_ID,
      repositorio: env.GITHUB_REPOSITORY,
    };
  }
  const git = (...a) => execFileSync('git', a, { cwd: raiz, encoding: 'utf8' }).trim();
  if (git('status', '--porcelain') !== '')
    throw new Divergencia('Árvore de trabalho suja: faça commit antes de executar fases remotas');
  return {
    branch: git('rev-parse', '--abbrev-ref', 'HEAD'),
    commit: git('rev-parse', 'HEAD'),
    runId: 'local',
  };
}

function migracoes() {
  const dir = join(raiz, 'apps/api/migrations');
  return readdirSync(dir)
    .filter((n) => /^\d{4}_.+\.sql$/.test(n))
    .sort()
    .map((nome) => ({ nome, sql: readFileSync(join(dir, nome), 'utf8') }));
}

export async function principal(
  argv,
  {
    buscar = fetch,
    saida = console.log,
    contexto,
    agora = () => new Date(),
    esperar,
    empacotar = construirPacote,
    ambiente = process.env,
  } = {},
) {
  const args = lerArgumentos(argv);
  const fase = args._[0];
  const emailProprietaria = ambiente.ENCANTA_PROPRIETARIA_EMAIL;
  const log = criarLog({
    segredos: [
      ambiente.CLOUDFLARE_API_TOKEN,
      ambiente.CLOUDFLARE_API_TOKEN_LEITURA,
      emailProprietaria,
    ].filter(Boolean),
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
  if (executar && ambiente.GITHUB_ACTIONS === 'true' && ['convite', 'E'].includes(fase))
    throw new Divergencia('Convite e IA real não são permitidos no workflow de validação');
  checarPortoes({ fase, executar, autorizacao: args.autorizacao, agora: agora() });

  // Alvo: na execução é obrigatório declará-lo; na simulação, se declarado, também precisa conferir.
  if (executar || args.conta || args.worker || args['d1-id'])
    validarAlvoDeclarado({ conta: args.conta, worker: args.worker, d1Id: args['d1-id'] });
  if (ambiente.CLOUDFLARE_ACCOUNT_ID && ambiente.CLOUDFLARE_ACCOUNT_ID !== ALVO.conta)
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
      const p = empacotar({ raiz });
      log.registrar(fase, 'pacote local montado', JSON.stringify(p.resumo));
    }
    return { simulacao: true };
  }

  // No GitHub Actions o token vem de um segredo do ambiente protegido; no ambiente com proxy de
  // credencial ele não é definido e o proxy injeta o cabeçalho. A fase estado PREFERE o token
  // dedicado de leitura (CLOUDFLARE_API_TOKEN_LEITURA); as demais fases nunca o usam.
  const tokenLeitura = fase === 'estado' ? ambiente.CLOUDFLARE_API_TOKEN_LEITURA : undefined;
  const token = tokenLeitura || ambiente.CLOUDFLARE_API_TOKEN;
  if (fase === 'estado')
    log.registrar(
      fase,
      'token',
      tokenLeitura
        ? 'dedicado de leitura (CLOUDFLARE_API_TOKEN_LEITURA)'
        : token
          ? 'geral (sem token de leitura cadastrado; a proteção é o cliente somente GET)'
          : 'injetado pelo proxy do ambiente',
    );
  const cliente = criarCliente({
    buscar,
    log,
    fase,
    ...(token ? { token } : {}),
    segredos: [token, emailProprietaria].filter(Boolean),
  });
  // Estado persistente (B01): só as fases B, C e D (e as que dependem delas) usam o contexto.
  const usaEstado = ['B', 'C', 'D', 'convite', 'E'].includes(fase);
  const ctx = usaEstado ? validarContexto(contexto ?? contextoDeExecucao(ambiente)) : null;
  const instante = agora();
  if (['C', 'D', 'convite', 'E'].includes(fase)) {
    // Confirma o ambiente ANTES de ler o estado (o estado mora no D1 acordado).
    await verificarIdentidade(cliente, log, fase);
    await exigirPreRequisitos(cliente, ctx, fase, instante);
  }
  /** Reconstrói a configuração (somente leitura) e confere com o hash gravado pela fase C. */
  const configurarConferindo = async () => {
    const c = await faseC({ cliente, log, doToml, limiteNeurons: args['limite-neurons'] });
    const registro = validarRegistro(await lerEstadoFase(cliente, 'C'), ctx, 'C', instante);
    if (registro.entradas_hash !== hashJson(c.variaveis))
      throw new Divergencia(
        'A configuração mudou desde a fase C (subdomínio, variáveis ou limite): refaça a fase C',
      );
    return c;
  };
  let resumo;
  if (fase === 'verificar') resumo = await faseVerificar({ cliente, log });
  else if (fase === 'estado') {
    resumo = await faseEstado({ cliente, log });
    if (resumo.conclusao !== 'CONFIRMADO')
      throw new EstadoIncompleto(
        `Estado incompleto: não confirmado pela API — ${resumo.pendencias.join(', ')}`,
      );
  } else if (fase === 'B') {
    const accessOrigem = args['access-origem'];
    if (args.privacidade !== 'passkey' && (accessOrigem || ambiente.GITHUB_ACTIONS === 'true')) {
      const { subdominio, workerExiste } = await faseVerificar({ cliente, log });
      if (!workerExiste)
        throw new Divergencia('Worker de validação protegido ainda não disponível');
      await fumacaPrivada({
        buscarPublico: buscar,
        origem: `https://${ALVO.worker}.${subdominio}.workers.dev`,
        accessOrigem,
      });
    }
    const migs = migracoes();
    const seed = readFileSync(join(raiz, 'apps/api/seed/remoto-teste.sql'), 'utf8');
    resumo = await faseB({ cliente, log, migracoes: migs, seed });
    await gravarEstadoFase(cliente, ctx, 'B', {
      entradas: { migracoes: migs.map((m) => m.nome), seed: hashJson(seed) },
      resumo,
      agora: instante,
    });
  } else if (fase === 'C') {
    resumo = await faseC({ cliente, log, doToml, limiteNeurons: args['limite-neurons'] });
    await gravarEstadoFase(cliente, ctx, 'C', {
      entradas: resumo.variaveis,
      resumo: { origem: resumo.origem },
      agora: instante,
    });
  } else if (fase === 'D') {
    // Trava técnica: no Actions a D só roda se a variável do repositório for EXATAMENTE este commit.
    if (ambiente.GITHUB_ACTIONS === 'true' && ambiente.FASE_D_AUTORIZADA !== ctx.commit)
      throw new Divergencia(
        'Fase D sem autorização: ENCANTA_FASE_D_AUTORIZADA ausente, vazia ou diferente do commit',
      );
    const passkey = args.privacidade === 'passkey';
    const accessOrigem = passkey ? undefined : args['access-origem'];
    if (!passkey && !/^https:\/\/[a-z0-9-]{1,63}\.cloudflareaccess\.com$/.test(accessOrigem ?? ''))
      throw new Divergencia(
        'D exige --access-origem com a equipe Cloudflare Access já configurada',
      );
    // O vínculo da proprietária é idempotente e a conta já existe: o e-mail é OPCIONAL. Ausente/vazio =>
    // não vincula. Presente porém malformado (espaço, quebra de linha, aspas) => aborta, nunca vincula errado.
    if (emailProprietaria && !EMAIL_PROPRIETARIA.test(emailProprietaria))
      throw new Divergencia(
        'O segredo ENCANTA_PROPRIETARIA_EMAIL está malformado (espaço, quebra de linha ou aspas): corrija ou apague',
      );
    const c = await configurarConferindo();
    const pacote = empacotar({ raiz });
    log.registrar('D', 'pacote', JSON.stringify(pacote.resumo));
    await consumirAutorizacaoD(cliente, ctx, instante);
    resumo = await faseD({
      cliente,
      log,
      pacote,
      variaveis: c.variaveis,
      origem: c.origem,
      accessOrigem,
      passkey,
      buscarPublico: buscar,
      ...(esperar ? { esperar, esperaMs: 0 } : {}),
    });
    if (!emailProprietaria)
      log.registrar('D', 'vínculo da proprietária', 'dispensado (e-mail não informado)');
    if (emailProprietaria) {
      await vincularProprietariaDeValidacao({ cliente, email: emailProprietaria });
      log.registrar('D', 'proprietária vinculada', 'nenhum convite emitido');
    }
    await gravarEstadoFase(cliente, ctx, 'D', {
      entradas: pacote.resumo,
      resumo,
      agora: instante,
    });
  } else if (fase === 'convite') {
    const c = await configurarConferindo();
    const email =
      typeof args['email-proprietaria'] === 'string' ? args['email-proprietaria'] : undefined;
    if (args['email-proprietaria'] !== undefined && !email)
      throw new Divergencia('Informe o e-mail exato já vinculado à proprietária');
    const ident = email ?? (typeof args.usuario === 'string' ? args.usuario : 'teste-proprietaria');
    const r = await faseConvite({
      cliente,
      log,
      identificador: ident,
      somenteProprietaria: email !== undefined,
      origem: c.origem,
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

  return { resumo };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal(process.argv.slice(2)).catch((e) => {
    console.error(`ABORTADO: ${e.message}`);
    process.exit(e instanceof EstadoIncompleto ? 4 : e instanceof Divergencia ? 3 : 1);
  });
}
