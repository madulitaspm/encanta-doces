/**
 * Núcleo da publicação do ambiente REMOTO DE TESTES da Encanta Doces (Cloudflare, API REST).
 *
 * Regras de segurança (todas testadas em scripts/publicacao/publicar.test.mjs):
 *  - ALVO fixo: uma conta, um Worker (`encanta-doces`) e um D1 (`encanta-doces-test`). Qualquer divergência aborta.
 *  - O cliente só monta URLs a partir do ALVO e de uma lista fechada de operações; nunca lista nem toca em outros
 *    recursos da conta (outros Workers, bancos, zonas).
 *  - Sem `--executar` + autorização da fase, NADA é enviado à rede (simulação).
 *  - O token nunca é lido: o proxy do ambiente injeta o `Authorization`. O log é redigido (padrões de token).
 */
import { createHash } from 'node:crypto';

export const ALVO = Object.freeze({
  conta: '217e9660ddf1641ce5d3c495ac9b0ecf',
  worker: 'encanta-doces',
  d1Id: '05c31b44-c748-426e-a47a-3d6591482aaa',
  d1Nome: 'encanta-doces-test',
  empresa: 'emp-teste',
});
export const BASE_API = 'https://api.cloudflare.com/client/v4';
/** A IA remota só começa na nova franquia diária (03/12 UTC), por decisão da proprietária. */
/**
 * Agenda do Cron do Worker (plano gratuito: até 5 gatilhos por conta). A cada 2 minutos são 720
 * execuções por dia, cerca de 0,7% das 100.000 requisições diárias gratuitas. O Cron só executa
 * trabalho já enfileirado (sem tarefa pendente não há chamada de IA) e respeita os limites internos.
 */
export const AGENDA_CRON = '*/2 * * * *';
export const EXECUCOES_POR_DIA = 720;

export const E_NAO_ANTES_DE = '2026-12-03T00:00:00Z';
export const FASES = ['verificar', 'estado', 'B', 'C', 'D', 'E', 'desativar'];
export const CODIGO_AUTORIZACAO = Object.freeze({
  verificar: 'AUTORIZADO-LEITURA',
  estado: 'AUTORIZADO-LEITURA',
  B: 'AUTORIZADO-B',
  C: 'AUTORIZADO-C',
  D: 'AUTORIZADO-D',
  E: 'AUTORIZADO-E',
  desativar: 'AUTORIZADO-DESATIVAR',
});
/**
 * A fase só roda se as anteriores tiverem REGISTRO VÁLIDO no estado persistente (tabela do próprio D1 de
 * teste, sem segredos). `verificar` é uma leitura ao vivo que a própria fase B refaz; não há arquivo local.
 */
export const PRE_REQUISITOS = Object.freeze({
  verificar: [],
  estado: [],
  B: [],
  C: ['B'],
  D: ['C'],
  E: ['D'],
  desativar: [],
});

export class Divergencia extends Error {
  constructor(mensagem) {
    super(mensagem);
    this.name = 'Divergencia';
  }
}

/* ---------- log sem segredos ---------- */
const PADROES_SEGREDO = [
  /\bcf(?:at|ut|k)_[A-Za-z0-9_-]{8,}/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /\b(?:token|secret|senha|password|authorization)\s*[:=]\s*["']?[^\s"',;]{6,}/gi,
  /\bconvite#[A-Za-z0-9_-]{10,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g,
];
export function redigir(texto, segredos = []) {
  let s = String(texto);
  for (const seg of segredos) if (seg && seg.length >= 6) s = s.split(seg).join('[redigido]');
  for (const p of PADROES_SEGREDO) s = s.replace(p, '[redigido]');
  return s;
}
export function criarLog({
  saida = () => {},
  segredos = [],
  relogio = () => new Date().toISOString(),
}) {
  const linhas = [];
  return {
    linhas,
    registrar(fase, evento, detalhe = '') {
      const l = redigir(
        `${relogio()} [${fase}] ${evento}${detalhe ? ' — ' + detalhe : ''}`,
        segredos,
      );
      linhas.push(l);
      saida(l);
    },
  };
}

/* ---------- validação do alvo declarado ---------- */
/** `declarado` vem de flags/ambiente; precisa ser IDÊNTICO ao ALVO (campos ausentes também abortam). */
export function validarAlvoDeclarado(declarado) {
  const faltando = [];
  for (const campo of ['conta', 'worker', 'd1Id']) {
    if (declarado?.[campo] !== ALVO[campo]) faltando.push(campo);
  }
  if (faltando.length)
    throw new Divergencia(
      `Alvo divergente do acordado (${faltando.join(', ')}). Aceito somente a conta, o Worker e o D1 acordados.`,
    );
}

/* ---------- operações permitidas (lista fechada) ---------- */
const C = `/accounts/${ALVO.conta}`;
const W = `${C}/workers/scripts/${ALVO.worker}`;
const D = `${C}/d1/database/${ALVO.d1Id}`;
export const OPERACOES = Object.freeze({
  tokenVerify: ['GET', `${C}/tokens/verify`],
  conta: ['GET', `${C}`],
  subdominioConta: ['GET', `${C}/workers/subdomain`],
  d1Info: ['GET', `${D}`],
  d1Consulta: ['POST', `${D}/query`],
  d1Bookmark: ['GET', `${D}/time_travel/bookmark`],
  workerConfiguracoes: ['GET', `${W}/settings`],
  workerSegredos: ['GET', `${W}/secrets`],
  workerEnviar: ['PUT', `${W}`],
  workerSubdominioLer: ['GET', `${W}/subdomain`],
  workerSubdominio: ['POST', `${W}/subdomain`],
  workerAgenda: ['PUT', `${W}/schedules`],
  workerAgendaLer: ['GET', `${W}/schedules`],
  iaRodar: ['POST', `${C}/ai/run/@cf/openai/gpt-oss-120b`],
});
const SOMENTE_LEITURA = new Set(['GET']);

/**
 * Cliente da API Cloudflare. NÃO aceita caminho livre: apenas o nome de uma operação da lista fechada.
 * `buscar` é injetável (testes). Respostas devolvem {status, json}; o corpo nunca é registrado no log.
 */
/**
 * Formato do token de API da Cloudflare (o erro 6111 = cabeçalho Authorization em formato inválido,
 * tipicamente por espaço/quebra de linha/aspas coladas no segredo). A checagem é LOCAL, nunca
 * imprime o valor e roda antes de qualquer chamada.
 */
export function validarFormatoDoToken(bruto) {
  const t = String(bruto ?? '');
  if (t !== t.trim() || /[\s"'`]/.test(t))
    throw new Divergencia(
      'O segredo CLOUDFLARE_API_TOKEN tem espaço, quebra de linha ou aspas: cole só o texto do token.',
    );
  if (!/^[A-Za-z0-9_-]{30,100}$/.test(t))
    throw new Divergencia('O segredo CLOUDFLARE_API_TOKEN não tem o formato de um token de API.');
  return t;
}

export function criarCliente({ buscar = fetch, log, fase, segredos = [], token }) {
  const autorizacao = token === undefined ? null : `Bearer ${validarFormatoDoToken(token)}`;
  return {
    async chamar(operacao, { json, corpo, tipoCorpo } = {}) {
      const def = OPERACOES[operacao];
      if (!def) throw new Divergencia(`Operação fora da lista permitida: ${operacao}`);
      const [metodo, caminho] = def;
      const url = BASE_API + caminho;
      if (!url.startsWith(`${BASE_API}/accounts/${ALVO.conta}`))
        throw new Divergencia('URL fora da conta acordada');
      const init = { method: metodo, headers: { Accept: 'application/json' } };
      if (autorizacao) init.headers.Authorization = autorizacao;
      if (json !== undefined) {
        init.body = JSON.stringify(json);
        init.headers['Content-Type'] = 'application/json';
      } else if (corpo !== undefined) {
        init.body = corpo;
        if (tipoCorpo) init.headers['Content-Type'] = tipoCorpo;
      }
      log.registrar(fase, `${metodo} ${operacao}`);
      const res = await buscar(url, init);
      let dados = null;
      try {
        dados = await res.json();
      } catch {
        dados = null;
      }
      const ok = res.status >= 200 && res.status < 300 && dados?.success !== false;
      log.registrar(
        fase,
        `← ${res.status}`,
        ok ? 'ok' : redigir(JSON.stringify(dados?.errors ?? []), segredos).slice(0, 300),
      );
      return { status: res.status, ok, json: dados };
    },
  };
}

/* ---------- SQL ---------- */
/** Divide um arquivo SQL em instruções, respeitando blocos BEGIN ... END de triggers. */
export function dividirSql(sql) {
  const limpo = sql
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n');
  const out = [];
  let atual = '';
  let trigger = false;
  for (const linha of limpo.split('\n')) {
    atual += linha + '\n';
    const t = linha.trim().toUpperCase();
    if (t.startsWith('CREATE TRIGGER')) trigger = true;
    if (trigger) {
      if (/^(?:BEGIN\b.*;\s*)?END;$/.test(t)) {
        out.push(atual.trim());
        atual = '';
        trigger = false;
      }
    } else if (t.endsWith(';')) {
      out.push(atual.trim());
      atual = '';
    }
  }
  if (trigger) throw new Divergencia('Trigger sem encerramento reconhecido; migração recusada');
  if (atual.trim()) out.push(atual.trim());
  return out;
}
export const hashSql = (texto) => createHash('sha256').update(texto).digest('hex').slice(0, 16);

/** Nome do .sql sem diretório (padrão do wrangler: `0001_xxx.sql`). */
export function nomeMigracao(caminho) {
  return caminho.slice(caminho.lastIndexOf('/') + 1);
}

/* ---------- verificações de identidade ---------- */
async function consulta(cliente, sql, params) {
  const r = await cliente.chamar('d1Consulta', { json: params ? { sql, params } : { sql } });
  if (!r.ok) throw new Error(`Consulta ao D1 falhou (HTTP ${r.status})`);
  const bloco = r.json?.result?.[0];
  if (bloco && bloco.success === false) throw new Error('Consulta ao D1 recusada');
  return bloco?.results ?? [];
}

/** Confere token, conta e D1 pelo identificador devolvido pela própria API. Aborta em qualquer divergência. */
export async function verificarIdentidade(cliente, log, fase) {
  const t = await cliente.chamar('tokenVerify');
  if (!t.ok || t.json?.result?.status !== 'active')
    throw new Divergencia('Token inativo ou inválido');
  const c = await cliente.chamar('conta');
  if (!c.ok || c.json?.result?.id !== ALVO.conta)
    throw new Divergencia('A conta devolvida não é a acordada (ou o token não a enxerga)');
  const d = await cliente.chamar('d1Info');
  const info = d.json?.result;
  if (!d.ok || info?.uuid !== ALVO.d1Id || info?.name !== ALVO.d1Nome)
    throw new Divergencia('O D1 devolvido não é o acordado (ID/nome divergem)');
  log.registrar(fase, 'identidade confirmada', `conta=${ALVO.conta} d1=${info.name}`);
  return { d1: info };
}

/* ---------- Fase 2: leitura ---------- */
export async function faseVerificar({ cliente, log }) {
  const { d1 } = await verificarIdentidade(cliente, log, 'verificar');
  const sub = await cliente.chamar('subdominioConta');
  const subdominio = sub.json?.result?.subdomain ?? null;
  if (!sub.ok || !subdominio || !/^[a-z0-9-]{1,63}$/.test(subdominio))
    throw new Error(
      'Subdomínio workers.dev da conta indisponível (o token precisa de Account Settings: Ler)',
    );
  const w = await cliente.chamar('workerConfiguracoes');
  const workerExiste = w.status === 200;
  if (!workerExiste && w.status !== 404)
    throw new Error(`Leitura do Worker falhou (HTTP ${w.status})`);
  const tabelas = await consulta(
    cliente,
    "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '_cf_%'",
  );
  const resumo = {
    subdominio,
    workerExiste,
    tabelasNoD1: Number(tabelas[0]?.n ?? 0),
    tamanhoD1: d1.file_size ?? null,
  };
  log.registrar('verificar', 'resumo', JSON.stringify(resumo));
  return resumo;
}

/* ---------- Fase estado: consulta independente, SOMENTE LEITURA ---------- */
/** Cliente que recusa qualquer operação que não seja GET (defesa além da fase). */
export function somenteLeitura(cliente) {
  return {
    chamar(operacao, opcoes) {
      const def = OPERACOES[operacao];
      if (!def || !SOMENTE_LEITURA.has(def[0]))
        throw new Divergencia(`A fase estado só admite leitura (GET): ${operacao} recusada`);
      return cliente.chamar(operacao, opcoes);
    },
  };
}

/** Erro da fase estado quando alguma leitura não pôde ser CONFIRMADA (resposta incompleta). */
export class EstadoIncompleto extends Divergencia {
  constructor(mensagem) {
    super(mensagem);
    this.name = 'EstadoIncompleto';
  }
}
/** Código da Cloudflare para "Worker não encontrado": só ele confirma a inexistência. */
export const CF_WORKER_INEXISTENTE = 10007;

const confirmado = (valor) => ({ situacao: 'confirmado', valor });
const inconclusivo = (motivo) => ({ situacao: 'inconclusivo', valor: null, motivo });
/** Resposta só conta como confirmação com HTTP 2xx, `success === true` e `result` presente. */
function lerResultado(r) {
  if (!(r.status >= 200 && r.status < 300)) return { motivo: `HTTP ${r.status}` };
  if (r.json?.success !== true) return { motivo: 'resposta sem success=true' };
  if (r.json.result === undefined || r.json.result === null)
    return { motivo: 'resposta sem result' };
  return { result: r.json.result };
}
const temCodigo = (r, codigo) =>
  Array.isArray(r.json?.errors) && r.json.errors.some((e) => Number(e?.code) === codigo);
const listaDeTextos = (v, campo) =>
  Array.isArray(v) && v.every((x) => typeof x?.[campo] === 'string')
    ? v.map((x) => x[campo])
    : null;

/**
 * Retrata o estado REAL do Worker na Cloudflare: identidade, workers.dev, prévias, agendas de cron,
 * NOMES dos segredos (nunca valores) e tipos de bindings. Só GET; não escreve nada e não consulta o D1.
 * Cada item é `confirmado` (resposta completa e no formato esperado) ou `inconclusivo` (HTTP de erro,
 * success ausente, campo faltando ou de outro tipo). Ausência de resposta NUNCA vira "desligado".
 */
export async function faseEstado({ cliente, log }) {
  const c = somenteLeitura(cliente);
  await verificarIdentidade(c, log, 'estado');
  const config = await c.chamar('workerConfiguracoes');
  const sub = await c.chamar('workerSubdominioLer');
  const agenda = await c.chamar('workerAgendaLer');
  const segredos = await c.chamar('workerSegredos');

  const itens = {};
  const lidoConfig = lerResultado(config);
  if (lidoConfig.result) itens.workerExiste = confirmado(true);
  else if (config.status === 404 && temCodigo(config, CF_WORKER_INEXISTENTE))
    itens.workerExiste = confirmado(false);
  else itens.workerExiste = inconclusivo(lidoConfig.motivo);

  if (itens.workerExiste.valor === false) {
    // Inexistência confirmada pela própria API: não há o que ler nos demais itens.
    for (const k of ['workersDev', 'previews', 'crons', 'segredos', 'bindings'])
      itens[k] = confirmado(null);
  } else {
    const s = lerResultado(sub);
    for (const [k, campo] of [
      ['workersDev', 'enabled'],
      ['previews', 'previews_enabled'],
    ])
      itens[k] = !s.result
        ? inconclusivo(s.motivo)
        : typeof s.result[campo] === 'boolean'
          ? confirmado(s.result[campo])
          : inconclusivo(`campo ${campo} ausente ou não booleano`);
    const a = lerResultado(agenda);
    const crons = a.result ? listaDeTextos(a.result.schedules, 'cron') : null;
    itens.crons = crons
      ? confirmado(crons)
      : inconclusivo(a.motivo ?? 'schedules em formato inesperado');
    const g = lerResultado(segredos);
    const nomes = g.result ? listaDeTextos(g.result, 'name') : null;
    itens.segredos = nomes
      ? confirmado([...nomes].sort())
      : inconclusivo(g.motivo ?? 'lista de segredos em formato inesperado');
    const b = lidoConfig.result?.bindings;
    itens.bindings =
      Array.isArray(b) && b.every((x) => typeof x?.type === 'string' && typeof x?.name === 'string')
        ? confirmado(b.map((x) => `${x.type}:${x.name}`).sort())
        : inconclusivo(lidoConfig.motivo ?? 'bindings ausentes ou em formato inesperado');
  }
  const pendencias = Object.keys(itens).filter((k) => itens[k].situacao !== 'confirmado');
  const resumo = {
    worker: ALVO.worker,
    d1: ALVO.d1Nome,
    conclusao: pendencias.length ? 'INCOMPLETO' : 'CONFIRMADO',
    pendencias,
    itens,
  };
  log.registrar('estado', 'resumo', JSON.stringify(resumo));
  log.registrar(
    'estado',
    'conclusão',
    pendencias.length
      ? `ESTADO INCOMPLETO — sem confirmação: ${pendencias.join(', ')}`
      : `ESTADO CONFIRMADO — ${Object.keys(itens).length} itens confirmados pela API`,
  );
  return resumo;
}

/**
 * Autorização da fase D de USO ÚNICO por commit: é consumida (INSERT sem REPLACE, chave única) antes
 * de qualquer escrita. Reexecutar o mesmo commit — ou rodar a D de novo com a mesma variável — aborta.
 */
export async function consumirAutorizacaoD(cliente, ctx, agora = new Date()) {
  validarContexto(ctx);
  await garantirTabelaEstado(cliente);
  const chave = `D_AUTORIZACAO:${ctx.commit}`;
  const jaExiste = async () => (await lerEstadoFase(cliente, chave)) !== null;
  const consumida = () =>
    new Divergencia(
      'A autorização da fase D já foi consumida para este commit: gere um novo commit de disparo e uma nova ENCANTA_FASE_D_AUTORIZADA',
    );
  if (await jaExiste()) throw consumida();
  try {
    await consulta(
      cliente,
      `INSERT INTO ${TABELA_ESTADO} (fase, branch, commit_sha, conta, worker, d1_id, run_id, entradas_hash, resumo_hash, concluida_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        chave,
        ctx.branch,
        ctx.commit,
        ALVO.conta,
        ALVO.worker,
        ALVO.d1Id,
        ctx.runId ?? null,
        hashJson({ autorizacao: 'D' }),
        hashJson({ consumida: true }),
        agora.toISOString(),
      ],
    );
  } catch (erro) {
    if (await jaExiste()) throw consumida(); // corrida: outra execução consumiu primeiro
    throw erro;
  }
}

/** Aditiva = só cria (tabelas, índices, colunas, views); nunca apaga nem altera dados existentes. */
export function migracaoAditiva(sql) {
  const semComentarios = sql.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  return !/\b(DROP\s+(TABLE|COLUMN|INDEX|TRIGGER)|DELETE\s+FROM|TRUNCATE|UPDATE\s+\w+\s+SET|ALTER\s+TABLE\s+\w+\s+(DROP|RENAME)|REPLACE\s+INTO|INSERT\s+OR\s+REPLACE)\b/i.test(
    semComentarios,
  );
}

/* ---------- Fase B: backup + migrações + seed ---------- */
export async function faseB({ cliente, log, migracoes, seed }) {
  await verificarIdentidade(cliente, log, 'B');
  const marcador = await cliente.chamar('d1Bookmark');
  const bookmark = marcador.json?.result?.bookmark;
  if (!marcador.ok || !bookmark)
    throw new Error('Sem ponto de restauração (Time Travel): abortado antes de qualquer alteração');
  log.registrar('B', 'ponto de restauração (Time Travel) registrado', bookmark);

  const existentes = await consulta(
    cliente,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '_cf_%' AND name <> 'sqlite_sequence'",
  );
  const nomes = new Set(existentes.map((l) => l.name));
  const temControle = nomes.has('d1_migrations');
  if (nomes.size > 0 && !temControle)
    throw new Divergencia(
      'O D1 já tem tabelas sem controle de migrações: não é o banco vazio acordado. Abortado.',
    );
  // Dados reais (cadastros oficiais): a publicação só segue se as migrações pendentes forem ADITIVAS
  // (nada de apagar/alterar dados) e o seed fictício deixa de ser aplicado. O ponto de restauração
  // (Time Travel) já foi registrado acima e continua obrigatório.
  const empresasAtuais = nomes.has('empresas')
    ? await consulta(cliente, 'SELECT id, ficticia FROM empresas')
    : [];
  const dadosReais = empresasAtuais.some((e) => e.id !== ALVO.empresa || Number(e.ficticia) !== 1);
  if (temControle && !nomes.has('empresas') && nomes.size > 1)
    throw new Divergencia(
      'D1 parcialmente inicializado e sem tabela de empresas: revisar antes de alterar',
    );
  if (!temControle)
    await consulta(
      cliente,
      'CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)',
    );
  const aplicadas = new Set(
    (await consulta(cliente, 'SELECT name FROM d1_migrations')).map((l) => l.name),
  );
  const esperadas = migracoes.map(({ nome }) => nome);
  const prefixo = esperadas.slice(0, aplicadas.size);
  if (prefixo.length !== aplicadas.size || prefixo.some((nome) => !aplicadas.has(nome)))
    throw new Divergencia(
      'Histórico de migrações diverge da branch autorizada; não aplicar novas migrações',
    );
  if (dadosReais) {
    const naoAditiva = migracoes.find(
      ({ nome, sql }) => !aplicadas.has(nome) && !migracaoAditiva(sql),
    );
    if (naoAditiva)
      throw new Divergencia(
        `Há dados reais no D1 e a migração ${naoAditiva.nome} não é aditiva (apaga ou altera dados): abortado antes de alterar`,
      );
  }
  let novas = 0;
  for (const { nome, sql } of migracoes) {
    if (aplicadas.has(nome)) continue;
    const instrucoes = dividirSql(sql);
    log.registrar('B', `migração ${nome}`, `${instrucoes.length} instruções`);
    for (const [i, instr] of instrucoes.entries()) {
      try {
        await consulta(cliente, instr);
      } catch (e) {
        throw new Error(
          `Migração ${nome} falhou na instrução ${i + 1}/${instrucoes.length}: ${e.message}. Restaurar com o ponto ${bookmark} se necessário.`,
        );
      }
    }
    await consulta(cliente, 'INSERT INTO d1_migrations (name) VALUES (?)', [nome]);
    novas += 1;
  }
  let seedAplicado = false;
  if (seed && !dadosReais) {
    for (const instr of dividirSql(seed)) await consulta(cliente, instr);
    seedAplicado = true;
  }
  const emp = await consulta(cliente, 'SELECT id, ficticia FROM empresas');
  const usu = await consulta(cliente, 'SELECT count(*) AS n FROM usuarios');
  const tab = await consulta(
    cliente,
    "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '_cf_%'",
  );
  const resumo = {
    migracoesNovas: novas,
    migracoesTotal: migracoes.length,
    tabelas: Number(tab[0]?.n ?? 0),
    empresas: emp.map((e) => `${e.id}:ficticia=${e.ficticia}`),
    usuarios: Number(usu[0]?.n ?? 0),
    seedAplicado,
    bookmark,
  };
  log.registrar('B', 'resumo', JSON.stringify(resumo));
  return resumo;
}

/* ---------- Fase C: configuração (somente leitura remota + arquivo local) ---------- */
export const VARIAVEIS_PERMITIDAS = Object.freeze([
  'APP_ENV',
  'AUTH_MODE',
  'AMBIENTE_TESTE_REMOTO',
  'AI_PROVIDER',
  'IA_MODELO',
  'IA_CONFIRMA_PLANO_GRATUITO',
  'IA_LIMITE_NEURONS_DIA',
  'IA_LIMITE_CHAMADAS_DIA',
  'IA_NEURONS_ENTRADA_POR_MILHAO',
  'IA_NEURONS_SAIDA_POR_MILHAO',
  'IA_FORMATO',
  'PROCESSAR_NA_REQUISICAO',
  'LIMITE_CONSULTAS_D1',
  'ACESSO_ORIGEM',
  // Identificação PÚBLICA da versão publicada (SHA do commit); nunca segredo.
  'APP_COMMIT',
]);

/** Extrai `vars = { ... }` do bloco [env.remoto-teste] do wrangler.toml (formato de linha única). */
export function lerVariaveisDoToml(toml) {
  const ini = toml.indexOf('[env.remoto-teste]');
  if (ini < 0) throw new Error('Bloco [env.remoto-teste] não encontrado');
  const bloco = toml.slice(ini);
  const m = bloco.match(/^vars = \{(.*)\}\s*$/m);
  if (!m) throw new Error('vars do ambiente remoto não encontradas');
  const out = {};
  for (const par of m[1].matchAll(/([A-Z0-9_]+)\s*=\s*"([^"]*)"/g)) out[par[1]] = par[2];
  return out;
}

export function montarVariaveis({ doToml, subdominio, limiteNeurons }) {
  const v = { ...doToml };
  v.ACESSO_ORIGEM = `https://${ALVO.worker}.${subdominio}.workers.dev`;
  if (limiteNeurons !== undefined) {
    const n = Number(limiteNeurons);
    if (!Number.isInteger(n) || n < 0 || n > Number(doToml.IA_LIMITE_NEURONS_DIA))
      throw new Divergencia(
        'O limite de neurons só pode ser REDUZIDO em relação ao do wrangler.toml',
      );
    v.IA_LIMITE_NEURONS_DIA = String(n);
  }
  for (const k of Object.keys(v))
    if (!VARIAVEIS_PERMITIDAS.includes(k))
      throw new Divergencia(`Variável fora da lista permitida: ${k}`);
  if (v.AUTH_MODE !== 'sessao' || v.APP_ENV !== 'staging' || v.AMBIENTE_TESTE_REMOTO !== '1')
    throw new Divergencia('Variáveis de segurança do ambiente remoto divergem do acordado');
  return v;
}

export async function faseC({ cliente, log, doToml, limiteNeurons }) {
  await verificarIdentidade(cliente, log, 'C');
  const sub = await cliente.chamar('subdominioConta');
  const subdominio = sub.json?.result?.subdomain;
  if (!sub.ok || !/^[a-z0-9-]{1,63}$/.test(subdominio ?? ''))
    throw new Error('Subdomínio da conta indisponível');
  const variaveis = montarVariaveis({ doToml, subdominio, limiteNeurons });
  log.registrar('C', 'origem definida', variaveis.ACESSO_ORIGEM);
  return { subdominio, variaveis, origem: variaveis.ACESSO_ORIGEM };
}

/* ---------- Fase D: deploy ---------- */
/** Únicos segredos aceitos no Worker (cadastrados pela proprietária no painel; nunca lidos pelo script). */
export const SEGREDOS_PERMITIDOS = Object.freeze([
  'CODIGO_PRIMEIRO_ACESSO',
  'CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE',
  'CODIGO_FUNDADORA',
  // Id interno da empresa Encanta Doces existente (destino único do vínculo da Fundadora); segredo para sobreviver aos deploys.
  'ENCANTA_EMPRESA_ID',
  // Login com Google: só o cliente OAuth da proprietária; sem eles a rota do Google não existe.
  'GOOGLE_ID',
  'GOOGLE_SECRET',
  // Hotmart (comercialização): Hottok do webhook e chaves de liga/desliga, cadastradas pela proprietária no painel.
  // Cadastradas como segredo, sobrevivem aos deploys; ausentes = integração desligada (404).
  // E-mail transacional (Resend, plano gratuito): remetente de domínio verificado e chave, cadastrados pela proprietária.
  'EMAIL_TRANSPORTE',
  'EMAIL_REMETENTE',
  'RESEND_API_KEY',
  'HOTMART_HOTTOK',
  'HOTMART_WEBHOOK_ATIVO',
  'HOTMART_MODO_TESTE',
  'HOTMART_CADASTRO_OBRIGATORIO',
  'HOTMART_PRODUTO_ID',
  // Login pela identidade individual do Cloudflare Access (aditivo). Cadastradas no painel; sobrevivem aos deploys.
  'ACCESS_IDENTIDADE',
  'ACCESS_TEAM_DOMAIN',
  'ACCESS_AUD',
  'ACESSO_FALLBACK_LEGADO',
]);
export function montarMetadados({ variaveis, compatibilityDate }) {
  const bindings = [
    { type: 'd1', name: 'DB', id: ALVO.d1Id },
    ...(variaveis.AI_PROVIDER === 'workers-ai' ? [{ type: 'ai', name: 'AI' }] : []),
    ...Object.entries(variaveis).map(([name, text]) => ({ type: 'plain_text', name, text })),
  ];
  return {
    main_module: 'worker.js',
    compatibility_date: compatibilityDate,
    bindings,
    // Preserva os SEGREDOS cadastrados no painel da Cloudflare (ex.: código de primeiro acesso); o script nunca os lê nem os grava.
    keep_bindings: ['secret_text'],
    // Sem rotas, sem domínios próprios: apenas workers.dev (habilitado em seguida, sem pré-visualização).
    observability: { enabled: false },
  };
}

export function montarFormulario({ metadados, modulos }) {
  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadados)], { type: 'application/json' }),
    'metadata.json',
  );
  for (const m of modulos) {
    if (!/^[\w./-]+\.js$/.test(m.nome) || m.nome.includes('..'))
      throw new Divergencia(`Módulo recusado: ${m.nome}`);
    form.append(m.nome, new Blob([m.conteudo], { type: 'application/javascript+module' }), m.nome);
  }
  return form;
}

export async function faseD({
  cliente,
  log,
  pacote,
  variaveis,
  origem,
  buscarPublico = fetch,
  esperar,
  esperaMs,
  accessOrigem,
  passkey = false,
}) {
  await verificarIdentidade(cliente, log, 'D');
  if (accessOrigem) {
    const anterior = await cliente.chamar('workerSubdominioLer');
    if (
      !anterior.ok ||
      anterior.json?.result?.enabled !== true ||
      anterior.json?.result?.previews_enabled !== false
    )
      throw new Divergencia(
        'Worker privado ainda não preparado: confirme workers.dev protegido e prévias desligadas',
      );
    await fumacaPrivada({ buscarPublico, origem, accessOrigem });
  }
  if (passkey && variaveis.AUTH_MODE !== 'sessao')
    throw new Divergencia('Publicação Passkey exige sessão autenticada');
  // IA real só no plano gratuito confirmado, com o modelo e o teto diário (≤ 8.000 neurons) acordados.
  if ((variaveis.AI_PROVIDER ?? 'nenhum') !== 'nenhum') {
    const ok =
      variaveis.AI_PROVIDER === 'workers-ai' &&
      variaveis.IA_MODELO === '@cf/openai/gpt-oss-120b' &&
      variaveis.IA_CONFIRMA_PLANO_GRATUITO === '1' &&
      Number.isInteger(Number(variaveis.IA_LIMITE_NEURONS_DIA)) &&
      Number(variaveis.IA_LIMITE_NEURONS_DIA) > 0 &&
      Number(variaveis.IA_LIMITE_NEURONS_DIA) <= 8000;
    if (!ok)
      throw new Divergencia(
        'IA fora do acordado: workers-ai gpt-oss-120b, plano gratuito, ≤ 8.000/dia',
      );
  }
  // Como os segredos do painel são preservados, nenhum segredo de integração (Meta, WhatsApp, Tavily, R2…)
  // pode existir no Worker: confere os NOMES antes de enviar (404 = Worker ainda não existe).
  const segredos = await cliente.chamar('workerSegredos');
  if (segredos.status !== 404) {
    if (!segredos.ok) throw new Divergencia('Não foi possível conferir os segredos do Worker');
    const extras = (segredos.json?.result ?? [])
      .map((x) => String(x?.name))
      .filter((n) => !SEGREDOS_PERMITIDOS.includes(n));
    if (extras.length)
      throw new Divergencia(
        `Segredos não autorizados no Worker (${extras.join(', ')}): remova-os no painel antes de publicar`,
      );
  }
  const metadados = montarMetadados({ variaveis, compatibilityDate: pacote.compatibilityDate });
  const form = montarFormulario({ metadados, modulos: pacote.modulos });
  const envio = await cliente.chamar('workerEnviar', { corpo: form });
  const nome = envio.json?.result?.id ?? envio.json?.result?.script?.id;
  if (!envio.ok) throw new Error(`Envio do Worker falhou (HTTP ${envio.status})`);
  if (nome && nome !== ALVO.worker)
    throw new Divergencia('A API respondeu por outro Worker: abortado');
  // A validação privada reaproveita o hostname já protegido; não o habilita por conta própria.
  if (!accessOrigem) {
    const sub = await cliente.chamar('workerSubdominio', {
      json: { enabled: true, previews_enabled: false },
    });
    if (!sub.ok) throw new Error(`Habilitar workers.dev falhou (HTTP ${sub.status})`);
  }

  const resumo = { enviado: true, workersDev: false, previsoes: false, origem };
  try {
    // A leitura logo após o POST pode devolver o estado anterior (consistência eventual da API).
    // Relê por uma janela curta; o estado final exigido continua sendo "habilitado": sem isso reprova.
    const espera = esperar ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    let conferencia;
    for (let t = 1; t <= 6; t += 1) {
      conferencia = await cliente.chamar('workerSubdominioLer');
      resumo.workersDev = conferencia.json?.result?.enabled === true;
      resumo.previsoes = conferencia.json?.result?.previews_enabled === true;
      if (conferencia.ok && resumo.workersDev) break;
      log.registrar(
        'D',
        'workers.dev',
        `leitura ${t}/6: HTTP ${conferencia.status}, enabled=${String(conferencia.json?.result?.enabled)}`,
      );
      if (t < 6) await espera(esperaMs ?? 5000);
    }
    if (!conferencia.ok || !resumo.workersDev)
      throw new Divergencia('workers.dev NÃO está habilitado para o Worker: publicação reprovada');
    if (
      resumo.previsoes ||
      ((accessOrigem || passkey) && conferencia.json?.result?.previews_enabled !== false)
    )
      throw new Divergencia('As URLs de pré-visualização não estão comprovadamente desligadas');
    // Nenhuma credencial vai ao smoke da origem fixa.
    resumo.fumaca = accessOrigem
      ? await fumacaPrivada({ buscarPublico, origem, accessOrigem })
      : passkey
        ? await fumacaPasskey({
            buscarPublico,
            origem,
            log,
            esperar,
            esperaMs,
            iaDeclarada: variaveis.AI_PROVIDER ?? 'nenhum',
            ...(variaveis.APP_COMMIT ? { commitEsperado: variaveis.APP_COMMIT } : {}),
          })
        : await fumaca({ buscarPublico, origem, log, esperar, esperaMs });
  } catch (erro) {
    if (passkey) {
      const fechada = await cliente.chamar('workerSubdominio', {
        json: { enabled: false, previews_enabled: false },
      });
      if (!fechada.ok)
        throw new Divergencia('Falha ao fechar o hostname de validação; verificar imediatamente');
    }
    throw erro;
  }
  const agenda = await cliente.chamar('workerAgenda', { json: [{ cron: AGENDA_CRON }] });
  if (!agenda.ok) throw new Error(`Agendamento falhou (HTTP ${agenda.status})`);
  log.registrar('D', 'resumo', JSON.stringify(resumo));
  return resumo;
}

/** Smoke da política Passkey: a tela de entrada é pública; os registros não. */
/** O que `/api/saude` deve informar para cada provedor de IA declarado (nunca aceita outro). */
export const IA_NA_SAUDE = Object.freeze({
  nenhum: 'DESATIVADA',
  'workers-ai': 'REAL (WORKERS AI, PLANO GRATUITO)',
});
export async function fumacaPasskey({
  buscarPublico,
  origem,
  log,
  esperar,
  esperaMs,
  iaDeclarada = 'nenhum',
  commitEsperado,
}) {
  const basico = await fumaca({ buscarPublico, origem, log, esperar, esperaMs });
  const requisitar = (caminho) =>
    buscarPublico(origem + caminho, {
      redirect: 'manual',
      // eslint-disable-next-line no-undef -- global do Node 20+
      signal: AbortSignal.timeout(10_000),
    });
  const saude = await requisitar('/api/saude');
  const cfg = await saude.json().catch(() => null);
  // A sessão autenticada vale para Passkey e para e-mail/senha; a IA publicada tem de ser exatamente a declarada
  // (e já validada na fase D: só Workers AI gratuito acordado ou desligada).
  const iaEsperada = IA_NA_SAUDE[iaDeclarada];
  if (
    saude.status !== 200 ||
    cfg?.autenticacao !== 'SESSAO (TESTES)' ||
    iaEsperada === undefined ||
    cfg?.ia !== iaEsperada ||
    // Versão publicada: o commit informado pelo próprio Worker precisa ser o commit autorizado.
    (commitEsperado !== undefined && cfg?.versao !== commitEsperado.slice(0, 12))
  )
    throw new Divergencia(
      `Validação REPROVADA: sessão autenticada e IA "${iaDeclarada}" não confirmadas na publicação`,
    );
  for (const caminho of [
    '/api/sessao',
    '/api/clientes',
    '/api/financeiro/contas',
    '/api/estoque',
    '/api/conversas',
    '/api/auditoria',
    '/api/acesso/aparelhos',
  ]) {
    const r = await requisitar(caminho);
    const corpo = await r.json().catch(() => null);
    if (
      r.status !== 401 ||
      corpo?.erro !== 'NAO_AUTENTICADO' ||
      Object.keys(corpo).length !== 1 ||
      !r.headers.get('cache-control')?.includes('no-store')
    )
      throw new Divergencia(
        `Validação REPROVADA: ${caminho} não negou o acesso anônimo sem dados — ${diagnosticoDeResposta(r, corpo)}`,
      );
  }
  if ((await requisitar('/webhooks/whatsapp')).status !== 404)
    throw new Divergencia('Validação REPROVADA: webhook de WhatsApp não está desativado');
  // Hotmart: desligado = 404; ligado = 405 para GET (só aceita POST com Hottok). Nunca a página do site (200).
  if (![404, 405].includes((await requisitar('/webhooks/hotmart')).status))
    throw new Divergencia(
      'Validação REPROVADA: o webhook da Hotmart não respondeu como rota própria',
    );
  log.registrar(
    'D',
    'privacidade da sessão',
    `sessão obrigatória, IA conforme declarada (${iaDeclarada}) e webhook desligado`,
  );
  return { ...basico, passkey: true };
}

/**
 * Diagnóstico SEGURO de uma resposta reprovada: só status, nomes de cabeçalhos técnicos e a FORMA do corpo
 * (tipo, quantidade e nomes de chaves em minúsculas). Nunca valores do corpo, cookies ou dados de clientes.
 */
export function diagnosticoDeResposta(r, corpo) {
  const cab = (nome) => {
    const v = r.headers.get(nome);
    return v === null
      ? 'ausente'
      : String(v)
          .replace(/[^\x20-\x7e]/g, '?')
          .slice(0, 60);
  };
  const forma =
    corpo === null || corpo === undefined
      ? 'corpo=nao-json'
      : Array.isArray(corpo)
        ? `corpo=lista(${corpo.length})`
        : typeof corpo === 'object'
          ? `corpo=objeto(chaves=${Object.keys(corpo)
              .slice(0, 8)
              .map((k) =>
                String(k)
                  .replace(/[^a-z0-9_]/gi, '?')
                  .slice(0, 24),
              )
              .join(',')};erro=${
              typeof corpo.erro === 'string' && /^[A-Z_]{1,40}$/.test(corpo.erro)
                ? corpo.erro
                : typeof corpo.erro
            })`
          : `corpo=${typeof corpo}`;
  return `status=${r.status}; cache-control=${cab('cache-control')}; content-type=${cab('content-type')}; x-encanta-aplicacao=${cab('x-encanta-aplicacao')}; server=${cab('server')}; cf-ray=${r.headers.get('cf-ray') ? 'presente' : 'ausente'}; ${forma}`;
}

/** Confere o controle externo sem credenciais, sem seguir redirecionamentos e sem registrar tokens. */
export async function fumacaPrivada({ buscarPublico, origem, accessOrigem }) {
  if (
    !new RegExp(`^https://${ALVO.worker}\\.[a-z0-9-]{1,63}\\.workers\\.dev$`).test(origem) ||
    !/^https:\/\/[a-z0-9-]{1,63}\.cloudflareaccess\.com$/.test(accessOrigem ?? '')
  )
    throw new Divergencia(
      'Informe as origens HTTPS exatas do Worker e da equipe Cloudflare Access',
    );
  const resultados = {};
  for (const caminho of ['/', '/api/saude', '/api/pedidos']) {
    let r;
    try {
      r = await buscarPublico(origem + caminho, {
        redirect: 'manual',
        // eslint-disable-next-line no-undef -- global do Node 20+
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new Divergencia('Proteção privada não confirmada: origem indisponível');
    }
    const loc = r.headers.get('location');
    let destino;
    try {
      destino = new URL(loc ?? '');
    } catch {
      /* Sem redirecionamento autenticável. */
    }
    if (
      ![302, 303, 307, 308].includes(r.status) ||
      destino?.origin !== accessOrigem ||
      !destino.pathname.startsWith('/cdn-cgi/access/login/')
    )
      throw new Divergencia(
        `Proteção privada REPROVADA em ${caminho}: não publicar/validar sem Access confirmado`,
      );
    resultados[caminho] = r.status;
  }
  return resultados;
}

/**
 * Verificações públicas OBRIGATÓRIAS (B02), só na origem acordada. Cada uma precisa passar:
 *  - `/api/saude` → HTTP 200 com JSON `{"status":"ok"}`;
 *  - `/api/pedidos` SEM sessão → HTTP 401 (rota de dados fechada);
 *  - `/` → HTTP 200 com HTML.
 * Falha de conexão, tempo esgotado, redirecionamento, código diferente ou corpo inválido REPROVAM.
 * Só conexão recusada/404/5xx (propagação do deploy) é tentada de novo, no máximo `tentativas` vezes.
 */
export async function fumaca({
  buscarPublico,
  origem,
  log,
  // Propagação do deploy/hostname: ~1 min no total (a de 15 s já reprovou uma publicação correta).
  tentativas = 8,
  esperar = (ms) => new Promise((r) => setTimeout(r, ms)),
  esperaMs = 8000,
}) {
  if (!/^https:\/\/encanta-doces\.[a-z0-9-]+\.workers\.dev$/.test(origem))
    throw new Divergencia('Origem da verificação pública fora do acordado');
  const exigencias = [
    {
      chave: 'saude',
      caminho: '/api/saude',
      status: 200,
      corpo: (t) => {
        try {
          return JSON.parse(t)?.status === 'ok';
        } catch {
          return false;
        }
      },
    },
    { chave: 'semSessao', caminho: '/api/pedidos', status: 401 },
    {
      chave: 'front',
      caminho: '/',
      status: 200,
      tipo: /^text\/html/i,
    },
  ];
  const res = {};
  const reprovacoes = [];
  for (const e of exigencias) {
    let motivo = 'sem resposta';
    for (let t = 1; t <= tentativas; t += 1) {
      let r;
      try {
        r = await buscarPublico(origem + e.caminho, {
          redirect: 'manual',
          // eslint-disable-next-line no-undef -- global do Node 20+
          signal: AbortSignal.timeout(10_000),
        });
      } catch (erro) {
        motivo = `falha de conexão (${String(erro?.message ?? erro).slice(0, 60)})`;
        if (t < tentativas) await esperar(esperaMs);
        continue;
      }
      res[e.chave] = r.status;
      if (r.status >= 300 && r.status < 400) {
        motivo = `redirecionamento inesperado (HTTP ${r.status})`;
        break;
      }
      if (r.status !== e.status) {
        motivo = `HTTP ${r.status} (esperado ${e.status})`;
        // Resposta DA APLICAÇÃO (o Worker marca todas com x-encanta-aplicacao; HSTS não serve: os estáticos
        // e as falhas da borda não o garantem) é definitiva: 404/5xx dela é defeito real e reprova na hora.
        // A resposta SEM a marca NÃO prova propagação (pode ser falha antes do código): só ganha uma janela limitada
        // de novas tentativas e, se persistir, reprova com a causa declarada como não determinada.
        const daAplicacao = r.headers?.get?.('x-encanta-aplicacao') === '1';
        motivo += daAplicacao
          ? ' [resposta da aplicação]'
          : ' [sem a marca da aplicação: o código do Worker não respondeu; causa não determinada (propagação, falha antes da execução ou outra)]';
        if ((r.status === 404 || r.status >= 500) && !daAplicacao && t < tentativas) {
          await esperar(esperaMs);
          continue;
        }
        break;
      }
      const texto = await r.text().catch(() => null);
      if (e.corpo && (texto === null || !e.corpo(texto))) {
        motivo = 'resposta inválida (corpo fora do contrato)';
        break;
      }
      if (e.tipo && !e.tipo.test(r.headers?.get?.('content-type') ?? '')) {
        motivo = 'resposta inválida (tipo de conteúdo)';
        break;
      }
      motivo = null;
      break;
    }
    log.registrar('D', `verificação pública ${e.caminho}`, motivo ?? `OK (HTTP ${e.status})`);
    if (motivo) reprovacoes.push(`${e.caminho}: ${motivo}`);
  }
  if (reprovacoes.length)
    throw new Divergencia(`Verificação pública REPROVADA — ${reprovacoes.join('; ')}`);
  return res;
}

/* ---------- Convite (operador) ---------- */
export const EMAIL_PROPRIETARIA = /^[a-z0-9._+%-]{1,64}@[a-z0-9.-]{1,180}\.[a-z]{2,20}$/i;

/**
 * Fundadora: VERIFICAÇÃO SOMENTE DE LEITURA. A publicação não emite convite nem chave de acesso e nunca altera
 * contas, senhas ou vínculos (o login é e-mail + senha). Antes e depois do deploy o script confere, sem expor
 * e-mail nem hash, que a conta da Fundadora, a senha cadastrada e o vínculo com a empresa continuam IGUAIS.
 */
export const SQL_FUNDADORA = `SELECT
  (SELECT COUNT(*) FROM fundadora) AS designadas,
  (SELECT COUNT(*) FROM usuarios) AS usuarios,
  (SELECT COUNT(*) FROM empresas) AS empresas,
  (SELECT COUNT(*) FROM credenciais_senha) AS senhas,
  (SELECT f.usuario_id FROM fundadora f LIMIT 1) AS usuario,
  (SELECT u.empresa_id FROM fundadora f JOIN usuarios u ON u.id = f.usuario_id LIMIT 1) AS empresa,
  (SELECT u.ativo FROM fundadora f JOIN usuarios u ON u.id = f.usuario_id LIMIT 1) AS ativa,
  (SELECT u.perfil FROM fundadora f JOIN usuarios u ON u.id = f.usuario_id LIMIT 1) AS perfil,
  (SELECT s.definida_em FROM fundadora f JOIN credenciais_senha s ON s.usuario_id = f.usuario_id LIMIT 1) AS senha_definida_em,
  (SELECT e.ficticia FROM fundadora f JOIN usuarios u ON u.id = f.usuario_id JOIN empresas e ON e.id = u.empresa_id LIMIT 1) AS empresa_ficticia`;

export async function lerFundadora({ cliente }) {
  const r = await cliente.chamar('d1Consulta', { json: { sql: SQL_FUNDADORA, params: [] } });
  const l = r.json?.result?.[0]?.results?.[0];
  if (!r.ok || !l)
    throw new Divergencia('Não foi possível conferir a conta da Fundadora (leitura)');
  return l;
}

/** Consistência interna: se há Fundadora designada, ela precisa estar ativa, com senha e empresa real. */
export function fundadoraConsistente(f) {
  if (Number(f.designadas) === 0) return true; // ainda não designada: o código de Fundadora continua sendo o caminho
  return (
    Number(f.designadas) === 1 &&
    Number(f.ativa) === 1 &&
    f.perfil === 'proprietaria' &&
    f.senha_definida_em !== null &&
    f.senha_definida_em !== undefined &&
    f.empresa !== null &&
    Number(f.empresa_ficticia) === 0
  );
}

/** Compara antes × depois: nada da Fundadora pode mudar e as contagens nunca podem diminuir. */
export function conferirFundadoraIntacta(antes, depois) {
  const igual = ['designadas', 'usuario', 'empresa', 'ativa', 'perfil', 'senha_definida_em'].every(
    (k) => (antes[k] ?? null) === (depois[k] ?? null),
  );
  const naoDiminuiu = ['usuarios', 'empresas', 'senhas'].every(
    (k) => Number(depois[k]) >= Number(antes[k]),
  );
  if (!igual || !naoDiminuiu || !fundadoraConsistente(depois))
    throw new Divergencia(
      'A conta da Fundadora (ou contagens de contas/empresas/senhas) mudou durante a publicação: verificar imediatamente',
    );
}

/* ---------- Fase E: sonda da IA ---------- */
export async function faseE({ cliente, log, agora = new Date() }) {
  if (agora < new Date(E_NAO_ANTES_DE))
    throw new Divergencia(`A fase E só pode começar em ${E_NAO_ANTES_DE} (nova franquia diária)`);
  await verificarIdentidade(cliente, log, 'E');
  const r = await cliente.chamar('iaRodar', {
    json: { messages: [{ role: 'user', content: 'ok?' }], max_tokens: 60 },
  });
  const limite = r.status === 429 || (r.json?.errors ?? []).some((e) => e.code === 4006);
  const resumo = { sondaOk: r.ok, limiteDoProvedor: limite, status: r.status };
  if (!r.ok)
    throw new Error(
      `Sonda da IA falhou (HTTP ${r.status}${limite ? ', franquia esgotada' : ''}): NÃO liberar a IA`,
    );
  log.registrar('E', 'sonda da IA ok', 'franquia disponível neste instante (não é garantia)');
  return resumo;
}

/* ---------- Desativação ---------- */
export async function faseDesativar({ cliente, log }) {
  await verificarIdentidade(cliente, log, 'desativar');
  const a = await cliente.chamar('workerSubdominio', {
    json: { enabled: false, previews_enabled: false },
  });
  const b = await cliente.chamar('workerAgenda', { json: [] });
  const resumo = { workersDevDesligado: a.ok, agendaRemovida: b.ok };
  if (!a.ok || !b.ok) throw new Error('Desativação incompleta: ver o log');
  log.registrar('desativar', 'resumo', JSON.stringify(resumo));
  return resumo;
}

/* ---------- Estado persistente das fases (B01) ---------- */
/**
 * DECISÃO (B01): o estado das fases fica numa tabela do PRÓPRIO D1 de teste (`publicacao_estado`).
 * Motivos: (1) sobrevive entre execuções independentes do GitHub Actions sem artefatos nem commits;
 * (2) fica naturalmente ligado ao ambiente certo (só existe no D1 acordado, cuja identidade é
 * confirmada antes de ler); (3) não exige permissão nova no GitHub; (4) cada registro carrega
 * branch, commit, alvo, execução e hashes, e vale por 24 h. Não guarda token, credencial nem link de
 * convite: só metadados e hashes. Regravar uma fase apaga as dependentes (nunca sobra estado velho).
 * Limite honesto: quem tem o token do D1 pode editar a tabela; é o mesmo nível de confiança do token.
 */
export const BRANCH_AUTORIZADA = 'claude/conclusao-integral';
export const REPOSITORIO = 'madulitaspm/encanta-doces';
export const VALIDADE_ESTADO_MS = 24 * 60 * 60 * 1000;
export const TABELA_ESTADO = 'publicacao_estado';
const DEPENDENTES = Object.freeze({ B: ['C', 'D'], C: ['D'] });

export function validarContexto(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new Divergencia('Contexto de execução ausente');
  if (ctx.branch !== BRANCH_AUTORIZADA)
    throw new Divergencia(`Execução remota só na branch ${BRANCH_AUTORIZADA}`);
  if (!/^[0-9a-f]{40}$/.test(String(ctx.commit ?? '')))
    throw new Divergencia('Commit da execução ausente ou inválido');
  if (ctx.repositorio !== undefined && ctx.repositorio !== REPOSITORIO)
    throw new Divergencia('Repositório diferente do acordado');
  return ctx;
}

const ordenar = (v) =>
  Array.isArray(v)
    ? v.map(ordenar)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, ordenar(v[k])]),
        )
      : v;
export const hashJson = (v) =>
  createHash('sha256')
    .update(JSON.stringify(ordenar(v ?? null)))
    .digest('hex');

async function garantirTabelaEstado(cliente) {
  await consulta(
    cliente,
    `CREATE TABLE IF NOT EXISTS ${TABELA_ESTADO} (fase TEXT PRIMARY KEY, branch TEXT NOT NULL, commit_sha TEXT NOT NULL, conta TEXT NOT NULL, worker TEXT NOT NULL, d1_id TEXT NOT NULL, run_id TEXT, entradas_hash TEXT NOT NULL, resumo_hash TEXT NOT NULL, concluida_em TEXT NOT NULL)`,
  );
}

export async function gravarEstadoFase(
  cliente,
  ctx,
  fase,
  { entradas, resumo, agora = new Date() },
) {
  validarContexto(ctx);
  await garantirTabelaEstado(cliente);
  for (const dep of DEPENDENTES[fase] ?? [])
    await consulta(cliente, `DELETE FROM ${TABELA_ESTADO} WHERE fase = ?`, [dep]);
  await consulta(
    cliente,
    `INSERT OR REPLACE INTO ${TABELA_ESTADO} (fase, branch, commit_sha, conta, worker, d1_id, run_id, entradas_hash, resumo_hash, concluida_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      fase,
      ctx.branch,
      ctx.commit,
      ALVO.conta,
      ALVO.worker,
      ALVO.d1Id,
      ctx.runId ?? null,
      hashJson(entradas),
      hashJson(resumo),
      agora.toISOString(),
    ],
  );
}

export async function lerEstadoFase(cliente, fase) {
  try {
    const l = await consulta(cliente, `SELECT * FROM ${TABELA_ESTADO} WHERE fase = ?`, [fase]);
    return l[0] ?? null;
  } catch {
    return null; // tabela inexistente ou consulta recusada: tratado como AUSENTE (falha fechada)
  }
}

/** Valida UM registro contra o contexto atual. Qualquer divergência interrompe. */
export function validarRegistro(reg, ctx, fase, agora = new Date()) {
  const falha = (m) => {
    throw new Divergencia(`Estado da fase ${fase} ${m}: refaça a fase ${fase} neste commit`);
  };
  if (!reg) return falha('ausente');
  if (reg.fase !== fase) return falha('de outra fase');
  if (reg.branch !== ctx.branch) return falha('de outra branch');
  if (reg.commit_sha !== ctx.commit) return falha('de outro commit');
  if (reg.conta !== ALVO.conta || reg.worker !== ALVO.worker || reg.d1_id !== ALVO.d1Id)
    return falha('de outro ambiente');
  const t = Date.parse(String(reg.concluida_em));
  if (!Number.isFinite(t)) return falha('inválido (data)');
  if (t > agora.getTime() + 5 * 60 * 1000) return falha('inválido (data no futuro)');
  if (agora.getTime() - t > VALIDADE_ESTADO_MS) return falha('vencido (mais de 24 h)');
  for (const h of [reg.entradas_hash, reg.resumo_hash])
    if (!/^[0-9a-f]{64}$/.test(String(h ?? ''))) return falha('inválido (hash)');
  return reg;
}

export async function exigirPreRequisitos(cliente, ctx, fase, agora = new Date()) {
  validarContexto(ctx);
  const achados = {};
  for (const pre of PRE_REQUISITOS[fase] ?? [])
    achados[pre] = validarRegistro(await lerEstadoFase(cliente, pre), ctx, pre, agora);
  return achados;
}

/** Portões que não dependem de rede: autorização explícita da fase e relógio da fase E. */
export function checarPortoes({ fase, executar, autorizacao, agora = new Date() }) {
  if (!FASES.includes(fase)) throw new Divergencia(`Fase desconhecida: ${fase}`);
  if (!executar) return { executar: false };
  if (autorizacao !== CODIGO_AUTORIZACAO[fase])
    throw new Divergencia(
      `Operação remota exige autorização explícita da fase ${fase} (--autorizacao=${CODIGO_AUTORIZACAO[fase]})`,
    );
  if (fase === 'E' && agora < new Date(E_NAO_ANTES_DE))
    throw new Divergencia(`Fase E só a partir de ${E_NAO_ANTES_DE}`);
  return { executar: true };
}
export { SOMENTE_LEITURA };
