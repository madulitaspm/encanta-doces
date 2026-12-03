/**
 * Núcleo da publicação do ambiente REMOTO DE TESTES da Encanta Doces (Cloudflare, API REST).
 *
 * Regras de segurança (todas testadas em scripts/publicacao/publicar.test.mjs):
 *  - ALVO fixo: uma conta, um Worker (`encanta-doces-teste`) e um D1 (`encanta-doces-test`). Qualquer divergência aborta.
 *  - O cliente só monta URLs a partir do ALVO e de uma lista fechada de operações; nunca lista nem toca em outros
 *    recursos da conta (outros Workers, bancos, zonas).
 *  - Sem `--executar` + autorização da fase, NADA é enviado à rede (simulação).
 *  - O token nunca é lido: o proxy do ambiente injeta o `Authorization`. O log é redigido (padrões de token).
 */
import { createHash } from 'node:crypto';

export const ALVO = Object.freeze({
  conta: '217e9660ddf1641ce5d3c495ac9b0ecf',
  worker: 'encanta-doces-teste',
  d1Id: '05c31b44-c748-426e-a47a-3d6591482aaa',
  d1Nome: 'encanta-doces-test',
  empresa: 'emp-teste',
});
export const BASE_API = 'https://api.cloudflare.com/client/v4';
/** A IA remota só começa na nova franquia diária (03/12 UTC), por decisão da proprietária. */
export const E_NAO_ANTES_DE = '2026-12-03T00:00:00Z';
export const FASES = ['verificar', 'B', 'C', 'D', 'convite', 'E', 'desativar'];
export const CODIGO_AUTORIZACAO = Object.freeze({
  verificar: 'AUTORIZADO-LEITURA',
  B: 'AUTORIZADO-B',
  C: 'AUTORIZADO-C',
  D: 'AUTORIZADO-D',
  convite: 'AUTORIZADO-C-CONVITE',
  E: 'AUTORIZADO-E',
  desativar: 'AUTORIZADO-DESATIVAR',
});
/** A fase só roda se as anteriores constarem no estado (arquivo local, sem segredos). */
export const PRE_REQUISITOS = Object.freeze({
  verificar: [],
  B: ['verificar'],
  C: ['B'],
  D: ['C'],
  convite: ['D'],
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
      if (t === 'END;') {
        out.push(atual.trim());
        atual = '';
        trigger = false;
      }
    } else if (t.endsWith(';')) {
      out.push(atual.trim());
      atual = '';
    }
  }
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
  if (!temControle)
    await consulta(
      cliente,
      'CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)',
    );
  const aplicadas = new Set(
    (await consulta(cliente, 'SELECT name FROM d1_migrations')).map((l) => l.name),
  );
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
  if (seed) {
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
  const fora = emp.filter((e) => e.id !== ALVO.empresa || Number(e.ficticia) !== 1);
  if (fora.length)
    throw new Divergencia(
      'Há empresa que não é a de teste fictícia no D1: investigar antes de continuar',
    );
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
export function montarMetadados({ variaveis, compatibilityDate }) {
  const bindings = [
    { type: 'd1', name: 'DB', id: ALVO.d1Id },
    { type: 'ai', name: 'AI' },
    ...Object.entries(variaveis).map(([name, text]) => ({ type: 'plain_text', name, text })),
  ];
  return {
    main_module: 'worker.js',
    compatibility_date: compatibilityDate,
    bindings,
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

export async function faseD({ cliente, log, pacote, variaveis, origem, buscarPublico = fetch }) {
  await verificarIdentidade(cliente, log, 'D');
  const metadados = montarMetadados({ variaveis, compatibilityDate: pacote.compatibilityDate });
  const form = montarFormulario({ metadados, modulos: pacote.modulos });
  const envio = await cliente.chamar('workerEnviar', { corpo: form });
  const nome = envio.json?.result?.id ?? envio.json?.result?.script?.id;
  if (!envio.ok) throw new Error(`Envio do Worker falhou (HTTP ${envio.status})`);
  if (nome && nome !== ALVO.worker)
    throw new Divergencia('A API respondeu por outro Worker: abortado');
  const sub = await cliente.chamar('workerSubdominio', {
    json: { enabled: true, previews_enabled: false },
  });
  if (!sub.ok) throw new Error(`Habilitar workers.dev falhou (HTTP ${sub.status})`);
  const agenda = await cliente.chamar('workerAgenda', { json: [{ cron: '*/10 * * * *' }] });
  if (!agenda.ok) throw new Error(`Agendamento falhou (HTTP ${agenda.status})`);
  const conferencia = await cliente.chamar('workerSubdominioLer');
  const resumo = {
    enviado: true,
    workersDev: conferencia.json?.result?.enabled === true,
    previsoes: conferencia.json?.result?.previews_enabled === true,
    origem,
  };
  if (resumo.previsoes)
    throw new Divergencia(
      'As URLs de pré-visualização ficaram ligadas: desligar antes de continuar',
    );
  // Verificação pública (fora da API Cloudflare): só a origem acordada.
  resumo.fumaca = await fumaca({ buscarPublico, origem, log });
  log.registrar('D', 'resumo', JSON.stringify(resumo));
  return resumo;
}

/** Verificações públicas mínimas: /api/saude e uma rota de dados sem sessão (deve ser 401). Só na origem acordada. */
export async function fumaca({ buscarPublico, origem, log }) {
  if (!/^https:\/\/encanta-doces-teste\.[a-z0-9-]+\.workers\.dev$/.test(origem))
    throw new Divergencia('Origem da verificação pública fora do acordado');
  const res = {};
  for (const [chave, caminho] of [
    ['saude', '/api/saude'],
    ['semSessao', '/api/pedidos'],
    ['front', '/'],
  ]) {
    try {
      const r = await buscarPublico(origem + caminho, { redirect: 'manual' });
      res[chave] = r.status;
      if (chave === 'saude') res.saudeTexto = (await r.text()).slice(0, 200);
    } catch (e) {
      res[chave] = `indisponível (${String(e.message).slice(0, 80)})`;
    }
    log.registrar('D', `verificação pública ${caminho}`, String(res[chave]));
  }
  return res;
}

/* ---------- Convite (operador) ---------- */
export function sqlDeConvite({ identificador, minutos = 15, agora, token, id }) {
  if (!/^[\w.-]{1,64}$/.test(identificador)) throw new Divergencia('Identificador inválido');
  if (!Number.isInteger(minutos) || minutos < 1 || minutos > 60)
    throw new Divergencia('Validade de 1 a 60 minutos');
  const hash = createHash('sha256').update(token).digest('base64url');
  const q = (s) => `'${s.replace(/'/g, "''")}'`;
  return (
    `INSERT INTO convites_acesso (id, usuario_id, perfil_na_emissao, token_hash, criado_por, criado_em, expira_em) ` +
    `SELECT ${q(id)}, u.id, u.perfil, ${q(hash)}, 'operador', ${agora}, ${agora + minutos * 60_000} ` +
    `FROM usuarios u WHERE u.identificador = ${q(identificador)} AND u.ativo = 1 AND u.empresa_id = ${q(ALVO.empresa)}`
  );
}
export async function faseConvite({ cliente, log, identificador, origem, minutos, gerar }) {
  await verificarIdentidade(cliente, log, 'convite');
  const { token, id, agora } = gerar();
  const sql = sqlDeConvite({ identificador, minutos, agora, token, id });
  const r = await cliente.chamar('d1Consulta', { json: { sql } });
  const alteracoes = r.json?.result?.[0]?.meta?.changes;
  if (!r.ok || alteracoes !== 1)
    throw new Error('Convite não gravado (usuário inexistente ou inativo?)');
  log.registrar(
    'convite',
    'convite gravado (somente o hash)',
    `usuário=${identificador} validade=${minutos ?? 15} min`,
  );
  return { link: `${origem}/convite#${token}` }; // o link só é impresso na tela, nunca registrado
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

/* ---------- Portões: autorização, estado, relógio ---------- */
export function checarPortoes({ fase, executar, autorizacao, estado = {}, agora = new Date() }) {
  if (!FASES.includes(fase)) throw new Divergencia(`Fase desconhecida: ${fase}`);
  if (!executar) return { executar: false };
  if (autorizacao !== CODIGO_AUTORIZACAO[fase])
    throw new Divergencia(
      `Operação remota exige autorização explícita da fase ${fase} (--autorizacao=${CODIGO_AUTORIZACAO[fase]})`,
    );
  for (const pre of PRE_REQUISITOS[fase])
    if (!estado[pre]?.concluidaEm)
      throw new Divergencia(`Pré-requisito não concluído: fase ${pre}`);
  if (fase === 'E' && agora < new Date(E_NAO_ANTES_DE))
    throw new Divergencia(`Fase E só a partir de ${E_NAO_ANTES_DE}`);
  return { executar: true };
}
export { SOMENTE_LEITURA };
