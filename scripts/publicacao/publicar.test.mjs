import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  FASES,
  CODIGO_AUTORIZACAO,
  PRE_REQUISITOS,
  AGENDA_CRON,
  EXECUCOES_POR_DIA,
  ALVO,
  Divergencia,
  migracaoAditiva,
  diagnosticoDeResposta,
  OPERACOES,
  checarPortoes,
  criarCliente,
  criarLog,
  dividirSql,
  faseB,
  faseC,
  conferirFundadoraIntacta,
  fundadoraConsistente,
  lerFundadora,
  SQL_FUNDADORA,
  faseD,
  faseDesativar,
  faseEstado,
  EstadoIncompleto,
  somenteLeitura,
  consumirAutorizacaoD,
  faseE,
  faseVerificar,
  lerVariaveisDoToml,
  montarMetadados,
  montarVariaveis,
  redigir,
  validarAlvoDeclarado,
  validarFormatoDoToken,
  fumaca,
  gravarEstadoFase,
  lerEstadoFase,
  exigirPreRequisitos,
  validarContexto,
  validarRegistro,
  hashJson,
  BRANCH_AUTORIZADA,
  VALIDADE_ESTADO_MS,
  criarCliente as criarClienteDireto,
  criarLog as criarLogDireto,
} from './nucleo.mjs';
import { principal, lerArgumentos } from './publicar.mjs';
import { gerarManifesto, lerCabecalhos } from './construir.mjs';

const TOKEN = 'cfat_ABCDEFGHIJKLMNOPQRSTUVWX0123456789';
const resp = (json, status = 200) =>
  new Response(JSON.stringify(json), { status, headers: { 'content-type': 'application/json' } });
const ok = (result) => resp({ success: true, errors: [], result });

/** Cloudflare simulada: registra as chamadas e mantém um "D1" mínimo em memória. */
function cloudflareFalsa(opcoes = {}) {
  const chamadas = [];
  const d1 = {
    tabelas: new Set(opcoes.tabelas ?? []),
    migracoes: [],
    empresas: opcoes.empresas ?? [],
    estado: new Map(),
  };
  const buscar = async (url, init = {}) => {
    const u = new URL(url);
    chamadas.push({
      metodo: init.method ?? 'GET',
      host: u.host,
      caminho: u.pathname,
      corpo: init.body,
      cab: init.headers,
    });
    const p = u.pathname.replace('/client/v4', '');
    const m = init.method ?? 'GET';
    const sobrescrita = opcoes.sobrescrever?.(p, m);
    if (sobrescrita) return sobrescrita;
    if (p.endsWith('/tokens/verify'))
      return ok({ id: 'x', status: opcoes.tokenInativo ? 'disabled' : 'active' });
    if (p === `/accounts/${ALVO.conta}`)
      return ok({ id: opcoes.contaId ?? ALVO.conta, name: 'Conta' });
    if (p.endsWith(`/d1/database/${ALVO.d1Id}`))
      return ok({
        uuid: opcoes.d1Uuid ?? ALVO.d1Id,
        name: opcoes.d1Nome ?? ALVO.d1Nome,
        file_size: 0,
      });
    if (p.endsWith('/time_travel/bookmark'))
      return opcoes.semBookmark
        ? resp({ success: false, errors: [{ code: 1, message: 'x' }] }, 500)
        : ok({ bookmark: 'bm-123' });
    if (p.endsWith('/query')) {
      const { sql, params } = JSON.parse(init.body);
      if (opcoes.falharEm && sql.includes(opcoes.falharEm))
        return resp({ success: false, errors: [{ message: 'boom' }] }, 400);
      if (/FROM sqlite_master/.test(sql) && /SELECT name/.test(sql))
        return ok([{ success: true, results: [...d1.tabelas].map((name) => ({ name })) }]);
      if (/count\(\*\) AS n FROM sqlite_master/.test(sql))
        return ok([{ success: true, results: [{ n: d1.tabelas.size }] }]);
      if (/CREATE TABLE IF NOT EXISTS publicacao_estado/.test(sql)) {
        d1.tabelas.add('publicacao_estado');
        return ok([{ success: true, results: [] }]);
      }
      if (/FROM publicacao_estado/.test(sql) && /SELECT/.test(sql)) {
        if (!d1.tabelas.has('publicacao_estado'))
          return resp({ success: false, errors: [{ message: 'no such table' }] }, 400);
        const r = d1.estado.get(params[0]);
        return ok([{ success: true, results: r ? [r] : [] }]);
      }
      if (/DELETE FROM publicacao_estado/.test(sql)) {
        d1.estado.delete(params[0]);
        return ok([{ success: true, results: [] }]);
      }
      if (/^INSERT INTO publicacao_estado/.test(sql)) {
        // Chave única: segunda inserção da mesma fase falha (UNIQUE), como no D1 real.
        if (d1.estado.has(params[0]))
          return resp({ success: false, errors: [{ message: 'UNIQUE constraint failed' }] }, 400);
        d1.estado.set(params[0], {
          fase: params[0],
          branch: params[1],
          commit_sha: params[2],
          conta: params[3],
          worker: params[4],
          d1_id: params[5],
          run_id: params[6],
          entradas_hash: params[7],
          resumo_hash: params[8],
          concluida_em: params[9],
        });
        return ok([{ success: true, results: [] }]);
      }
      if (/INSERT OR REPLACE INTO publicacao_estado/.test(sql)) {
        const [
          fase,
          branch,
          commit_sha,
          conta,
          worker,
          d1_id,
          run_id,
          entradas_hash,
          resumo_hash,
          concluida_em,
        ] = params;
        d1.estado.set(fase, {
          fase,
          branch,
          commit_sha,
          conta,
          worker,
          d1_id,
          run_id,
          entradas_hash,
          resumo_hash,
          concluida_em,
        });
        return ok([{ success: true, results: [] }]);
      }
      if (/CREATE TABLE IF NOT EXISTS d1_migrations/.test(sql)) {
        d1.tabelas.add('d1_migrations');
        return ok([{ success: true, results: [] }]);
      }
      if (/SELECT name FROM d1_migrations/.test(sql))
        return ok([{ success: true, results: d1.migracoes.map((name) => ({ name })) }]);
      if (/INSERT INTO d1_migrations/.test(sql)) {
        d1.migracoes.push(params[0]);
        return ok([{ success: true, results: [] }]);
      }
      if (/^CREATE TABLE (\w+)/.test(sql)) {
        d1.tabelas.add(sql.match(/^CREATE TABLE (\w+)/)[1]);
        return ok([{ success: true, results: [] }]);
      }
      if (/INSERT OR IGNORE INTO empresas/.test(sql)) {
        d1.empresas = [{ id: 'emp-teste', ficticia: 1 }];
        return ok([{ success: true, results: [] }]);
      }
      if (/SELECT id, ficticia FROM empresas/.test(sql))
        return ok([{ success: true, results: d1.empresas }]);
      if (/count\(\*\) AS n FROM usuarios/.test(sql))
        return ok([{ success: true, results: [{ n: 4 }] }]);
      if (/AS designadas/.test(sql))
        return ok([{ success: true, results: [opcoes.fundadora ?? FUNDADORA_OK] }]);
      return ok([{ success: true, results: [] }]);
    }
    if (p.endsWith('/workers/subdomain'))
      return ok({ subdomain: opcoes.subdominio ?? 'conta-teste' });
    if (p.endsWith('/settings') && m === 'GET')
      return opcoes.workerExiste
        ? ok({ bindings: opcoes.bindings ?? [{ type: 'd1', name: 'DB' }] })
        : resp({ success: false, errors: [{ code: 10007, message: 'script not found' }] }, 404);
    if (p === `/accounts/${ALVO.conta}/workers/scripts/${ALVO.worker}` && m === 'PUT')
      return ok({ id: opcoes.workerRetornado ?? ALVO.worker });
    if (p.endsWith('/subdomain') && m === 'POST')
      return ok({ enabled: !opcoes.workersDevDesligado, previews_enabled: false });
    if (p.endsWith('/subdomain') && m === 'GET') {
      // Consistência eventual: as primeiras leituras ainda devolvem o estado anterior.
      if (opcoes.leiturasAtrasadas > 0) {
        opcoes.leiturasAtrasadas -= 1;
        return ok({ enabled: false, previews_enabled: false });
      }
      return ok({
        enabled: !opcoes.workersDevDesligado,
        previews_enabled: opcoes.previsoesLigadas ?? false,
      });
    }
    if (p.endsWith('/secrets') && m === 'GET')
      return ok((opcoes.segredos ?? []).map((name) => ({ name, type: 'secret_text' })));
    if (p.endsWith('/schedules')) return ok({ schedules: [] });
    if (p.includes('/ai/run/'))
      return opcoes.iaLimite
        ? resp({ success: false, errors: [{ code: 4006, message: 'limit' }] }, 429)
        : ok({ response: 'ok' });
    return resp({ success: false, errors: [{ message: 'rota inesperada ' + p }] }, 404);
  };
  return { buscar, chamadas, d1 };
}
const FUNDADORA_OK = Object.freeze({
  designadas: 1,
  usuarios: 4,
  empresas: 2,
  senhas: 3,
  usuario: 'usr-fundadora',
  empresa: 'emp-real',
  ativa: 1,
  perfil: 'proprietaria',
  senha_definida_em: 1_700_000_000_000,
  empresa_ficticia: 0,
});
const preparar = (opcoes, fase = 'T') => {
  const f = cloudflareFalsa(opcoes);
  const log = criarLog({ segredos: [TOKEN] });
  return { ...f, log, cliente: criarCliente({ buscar: f.buscar, log, fase }) };
};
const migracoesFalsas = [
  {
    nome: '0001_a.sql',
    sql: 'CREATE TABLE empresas (id TEXT);\nCREATE TABLE usuarios (id TEXT);\n',
  },
  { nome: '0002_b.sql', sql: 'CREATE TABLE outra (id TEXT);\n' },
];
const seedFalso = "INSERT OR IGNORE INTO empresas (id) VALUES ('emp-teste');";

describe('alvo fixo e divergências', () => {
  it('aceita somente a conta, o Worker e o D1 acordados', () => {
    expect(() =>
      validarAlvoDeclarado({ conta: ALVO.conta, worker: ALVO.worker, d1Id: ALVO.d1Id }),
    ).not.toThrow();
    for (const [campo, valor] of [
      ['conta', 'outra'],
      ['worker', 'encanta-doces-teste'],
      ['d1Id', '00000000-0000-0000-0000-000000000000'],
    ])
      expect(() =>
        validarAlvoDeclarado({
          conta: ALVO.conta,
          worker: ALVO.worker,
          d1Id: ALVO.d1Id,
          [campo]: valor,
        }),
      ).toThrow(Divergencia);
    expect(() => validarAlvoDeclarado({})).toThrow(Divergencia);
  });
  it('todas as operações apontam para a conta, o Worker e o D1 acordados — nada de listagens', () => {
    for (const [, caminho] of Object.values(OPERACOES)) {
      expect(caminho).toContain(ALVO.conta);
      expect(caminho).not.toMatch(/\/workers\/scripts$|\/d1\/database$|\/zones|\/access/);
      if (caminho.includes('/workers/scripts/'))
        expect(caminho).toContain(`/workers/scripts/${ALVO.worker}`);
      if (caminho.includes('/d1/database/')) expect(caminho).toContain(ALVO.d1Id);
    }
  });
  it('o cliente recusa operação fora da lista e nunca envia Authorization', async () => {
    const f = preparar();
    await expect(f.cliente.chamar('listarWorkers')).rejects.toThrow(Divergencia);
    await f.cliente.chamar('conta');
    expect(
      f.chamadas.every(
        (c) =>
          c.host === 'api.cloudflare.com' &&
          !JSON.stringify(c.cab).toLowerCase().includes('authorization'),
      ),
    ).toBe(true);
  });
  it('aborta se a API devolver outra conta, outro D1, outro nome ou token inativo', async () => {
    for (const o of [
      { contaId: 'x' },
      { d1Uuid: 'x' },
      { d1Nome: 'encanta-doces' },
      { tokenInativo: true },
    ]) {
      const f = preparar(o);
      await expect(faseVerificar({ cliente: f.cliente, log: f.log })).rejects.toThrow(Divergencia);
    }
  });
});

describe('fase "verificar" (leitura)', () => {
  it('só faz GET e relata subdomínio, Worker e D1', async () => {
    const f = preparar();
    const r = await faseVerificar({ cliente: f.cliente, log: f.log });
    expect(r).toMatchObject({ subdominio: 'conta-teste', workerExiste: false });
    expect(f.chamadas.filter((c) => c.metodo !== 'GET' && !c.caminho.endsWith('/query'))).toEqual(
      [],
    );
    for (const c of f.chamadas.filter((c) => c.caminho.endsWith('/query')))
      expect(c.corpo).toMatch(/SELECT/);
  });
});

describe('fase B (backup, migrações, seed)', () => {
  it('registra o ponto de restauração ANTES de alterar, aplica na ordem, é idempotente e confere a empresa fictícia', async () => {
    const f = preparar();
    const r = await faseB({
      cliente: f.cliente,
      log: f.log,
      migracoes: migracoesFalsas,
      seed: seedFalso,
    });
    expect(r).toMatchObject({
      migracoesNovas: 2,
      empresas: ['emp-teste:ficticia=1'],
      usuarios: 4,
      bookmark: 'bm-123',
    });
    const ordem = f.chamadas.map((c) => c.caminho.split('/').pop());
    expect(ordem.indexOf('bookmark')).toBeLessThan(ordem.indexOf('query'));
    expect(f.d1.migracoes).toEqual(['0001_a.sql', '0002_b.sql']);
    const outra = await faseB({
      cliente: f.cliente,
      log: f.log,
      migracoes: migracoesFalsas,
      seed: seedFalso,
    });
    expect(outra.migracoesNovas).toBe(0);
  });
  it('sem ponto de restauração, nada é alterado', async () => {
    const f = preparar({ semBookmark: true });
    await expect(
      faseB({ cliente: f.cliente, log: f.log, migracoes: migracoesFalsas, seed: seedFalso }),
    ).rejects.toThrow(/restauração/);
    expect(f.chamadas.some((c) => c.caminho.endsWith('/query'))).toBe(false);
  });
  it('banco que não é o vazio acordado (tabelas sem controle de migrações) aborta', async () => {
    const f = preparar({ tabelas: ['clientes_reais'] });
    await expect(
      faseB({ cliente: f.cliente, log: f.log, migracoes: migracoesFalsas, seed: seedFalso }),
    ).rejects.toThrow(Divergencia);
    expect(f.d1.migracoes).toEqual([]);
  });
  it('com dados reais (empresa oficial): só migrações aditivas, sem seed fictício e com ponto de restauração', async () => {
    const f = preparar({
      empresas: [
        { id: 'emp-teste', ficticia: 1 },
        { id: 'emp-real', ficticia: 0 },
      ],
      tabelas: ['empresas', 'usuarios', 'd1_migrations'],
    });
    const r = await faseB({
      cliente: f.cliente,
      log: f.log,
      migracoes: migracoesFalsas,
      seed: seedFalso,
    });
    expect(r).toMatchObject({ seedAplicado: false, bookmark: 'bm-123' });
    expect(f.d1.empresas.map((e) => e.id)).toEqual(['emp-teste', 'emp-real']);
  });
  it('com dados reais, migração que apaga ou altera dados aborta ANTES de qualquer escrita', async () => {
    const f = preparar({
      empresas: [{ id: 'emp-real', ficticia: 0 }],
      tabelas: ['empresas', 'd1_migrations'],
    });
    for (const sql of [
      'DROP TABLE usuarios;',
      'DELETE FROM empresas;',
      'UPDATE usuarios SET ativo = 0;',
      'ALTER TABLE usuarios DROP COLUMN perfil;',
    ])
      await expect(
        faseB({
          cliente: f.cliente,
          log: f.log,
          migracoes: [{ nome: '0001_x.sql', sql }],
          seed: seedFalso,
        }),
      ).rejects.toThrow(Divergencia);
    expect(f.d1.migracoes).toEqual([]);
    const escritas = f.chamadas
      .filter((c) => c.caminho.endsWith('/query'))
      .filter((c) => !/^SELECT /i.test(JSON.parse(c.corpo).sql));
    expect(escritas).toHaveLength(0);
  });
  it('classifica migrações: criar é aditivo; apagar/alterar dados não; comentários não enganam', () => {
    expect(migracaoAditiva('CREATE TABLE a (x TEXT); CREATE INDEX i ON a (x);')).toBe(true);
    expect(migracaoAditiva('-- DROP TABLE x\nCREATE TABLE a (x TEXT);')).toBe(true);
    expect(migracaoAditiva('DROP VIEW v; CREATE VIEW v AS SELECT 1;')).toBe(true);
    expect(migracaoAditiva('drop table a;')).toBe(false);
    expect(migracaoAditiva('INSERT OR REPLACE INTO a VALUES (1);')).toBe(false);
  });
  it('falha numa instrução interrompe e informa o ponto de restauração', async () => {
    const f = preparar({ falharEm: 'CREATE TABLE usuarios' });
    await expect(
      faseB({ cliente: f.cliente, log: f.log, migracoes: migracoesFalsas, seed: seedFalso }),
    ).rejects.toThrow(/bm-123/);
    expect(f.d1.migracoes).toEqual([]);
  });
  it('preserva todo o esquema ao preparar cada instrução das migrações separadamente', () => {
    const diretorio = new URL('../../apps/api/migrations/', import.meta.url);
    const inteiro = new DatabaseSync(':memory:');
    const separado = new DatabaseSync(':memory:');
    try {
      for (const arquivo of readdirSync(diretorio)
        .filter((n) => /^\d{4}_.+\.sql$/.test(n))
        .sort()) {
        const sql = readFileSync(new URL(arquivo, diretorio), 'utf8');
        inteiro.exec(sql);
        for (const instrucao of dividirSql(sql)) separado.prepare(instrucao).run();
      }
      const esquema = (db) =>
        db
          .prepare('SELECT name, type, sql FROM sqlite_master ORDER BY name')
          .all()
          .map((x) => ({
            ...x,
            sql:
              x.sql
                ?.split('\n')
                .filter((linha) => !linha.trim().startsWith('--'))
                .join('\n')
                .replace(/\s+/g, ' ')
                .trim() ?? null,
          }));
      expect(esquema(separado)).toEqual(esquema(inteiro));
    } finally {
      separado.close();
      inteiro.close();
    }
  });
  it('divide SQL respeitando triggers e comentários (migrações reais)', () => {
    const t = readFileSync(
      new URL('../../apps/api/migrations/0017_acesso_passkey.sql', import.meta.url),
      'utf8',
    );
    expect(dividirSql(t).length).toBeGreaterThan(3);
    const pesquisa = readFileSync(
      new URL('../../apps/api/migrations/0033_pesquisa_cache_fontes.sql', import.meta.url),
      'utf8',
    );
    const triggers = dividirSql(pesquisa).filter((sql) => /^CREATE TRIGGER/i.test(sql));
    expect(triggers).toHaveLength(2);
    expect(triggers[0]).not.toContain('pesquisa_fontes_sem_apagar');
    expect(triggers[1]).toContain('pesquisa_fontes_sem_apagar');
    expect(
      dividirSql('-- c\nCREATE TRIGGER x AFTER INSERT ON a BEGIN\n SELECT 1;\nEND;\nSELECT 2;')
        .length,
    ).toBe(2);
  });
});

describe('fase C (configuração) e variáveis', () => {
  const toml = readFileSync(new URL('../../apps/api/wrangler.toml', import.meta.url), 'utf8');
  const doToml = lerVariaveisDoToml(toml);
  it('lê as variáveis do ambiente remoto e calcula a origem exata', async () => {
    expect(doToml).toMatchObject({
      APP_ENV: 'staging',
      AUTH_MODE: 'sessao',
      AMBIENTE_TESTE_REMOTO: '1',
      LIMITE_CONSULTAS_D1: '45',
    });
    const f = preparar();
    const r = await faseC({ cliente: f.cliente, log: f.log, doToml });
    expect(r.origem).toBe('https://encanta-doces.conta-teste.workers.dev');
    expect(r.variaveis.ACESSO_ORIGEM).toBe(r.origem);
    expect(f.chamadas.every((c) => c.metodo === 'GET')).toBe(true);
  });
  it('limite de neurons só pode ser reduzido; segredos e variáveis estranhas são recusados', () => {
    expect(
      montarVariaveis({
        doToml: { ...doToml, IA_LIMITE_NEURONS_DIA: '8000' },
        subdominio: 'a',
        limiteNeurons: '4000',
      }).IA_LIMITE_NEURONS_DIA,
    ).toBe('4000');
    expect(() =>
      montarVariaveis({
        doToml: { ...doToml, IA_LIMITE_NEURONS_DIA: '8000' },
        subdominio: 'a',
        limiteNeurons: '9000',
      }),
    ).toThrow(Divergencia);
    expect(() =>
      montarVariaveis({ doToml: { ...doToml, CODIGO_ACESSO_TESTE: 'x' }, subdominio: 'a' }),
    ).toThrow(Divergencia);
    expect(() =>
      montarVariaveis({ doToml: { ...doToml, AUTH_MODE: 'dev' }, subdominio: 'a' }),
    ).toThrow(Divergencia);
  });
  it('metadados: apenas D1 no ambiente de validação, sem IA, rotas ou segredos', () => {
    const m = montarMetadados({
      variaveis: { ...doToml, ACESSO_ORIGEM: 'https://encanta-doces.a.workers.dev' },
      compatibilityDate: '2025-10-01',
    });
    expect(m.bindings.find((b) => b.type === 'd1')).toEqual({
      type: 'd1',
      name: 'DB',
      id: ALVO.d1Id,
    });
    // IA real acordada: Workers AI, gpt-oss-120b, plano gratuito confirmado, teto diário ≤ 8.000.
    expect(m.bindings.find((b) => b.type === 'ai')).toEqual({ type: 'ai', name: 'AI' });
    expect(doToml).toMatchObject({
      AI_PROVIDER: 'workers-ai',
      IA_MODELO: '@cf/openai/gpt-oss-120b',
      IA_CONFIRMA_PLANO_GRATUITO: '1',
    });
    expect(Number(doToml.IA_LIMITE_NEURONS_DIA)).toBeLessThanOrEqual(8000);
    expect(JSON.stringify(m)).not.toMatch(/routes|cfat_/);
    // Segredos do painel são preservados, nunca definidos pelo script.
    expect(m.keep_bindings).toEqual(['secret_text']);
    expect(m.bindings.some((b) => b.type === 'secret_text')).toBe(false);
  });
});

describe('fase D (deploy)', () => {
  const pacote = {
    compatibilityDate: '2025-10-01',
    modulos: [{ nome: 'worker.js', conteudo: 'export default {}' }],
  };
  const variaveis = {
    APP_ENV: 'staging',
    AUTH_MODE: 'sessao',
    AMBIENTE_TESTE_REMOTO: '1',
    ACESSO_ORIGEM: 'https://encanta-doces.conta-teste.workers.dev',
  };
  const publico = publicoBom;
  it('envia só o Worker acordado, habilita workers.dev sem pré-visualização, agenda o cron e confere', async () => {
    const f = preparar();
    const r = await faseD({
      cliente: f.cliente,
      log: f.log,
      pacote,
      variaveis,
      origem: variaveis.ACESSO_ORIGEM,
      buscarPublico: publico,
    });
    expect(r).toMatchObject({ enviado: true, workersDev: true, previsoes: false });
    expect(r.fumaca).toMatchObject({ saude: 200, semSessao: 401 });
    const escrita = f.chamadas.filter(
      (c) => ['PUT', 'POST'].includes(c.metodo) && !c.caminho.includes('/query'),
    );
    expect(escrita.every((c) => c.caminho.includes(`/workers/scripts/${ALVO.worker}`))).toBe(true);
    expect(escrita.some((c) => c.metodo === 'PUT' && c.caminho.endsWith('/schedules'))).toBe(true);
    // O cron enviado é exatamente a constante revisada (*/2) e cabe no plano gratuito.
    const agenda = escrita.find((c) => c.metodo === 'PUT' && c.caminho.endsWith('/schedules'));
    expect(JSON.parse(agenda.corpo)).toEqual([{ cron: AGENDA_CRON }]);
  });
  it('a agenda do cron é de 2 em 2 minutos: 720 execuções por dia, bem abaixo do limite gratuito', () => {
    expect(AGENDA_CRON).toBe('*/2 * * * *');
    const passo = Number(/^\*\/(\d+) \* \* \* \*$/.exec(AGENDA_CRON)?.[1]);
    expect(Math.floor(1440 / passo)).toBe(EXECUCOES_POR_DIA);
    expect(EXECUCOES_POR_DIA).toBeLessThanOrEqual(1000); // 100.000 requisições/dia no plano gratuito
  });
  const publicoPasskey = async (url) => {
    const caminho = new URL(url).pathname;
    if (caminho === '/api/saude')
      return Response.json({ status: 'ok', autenticacao: 'SESSAO (TESTES)', ia: 'DESATIVADA' });
    if (caminho.startsWith('/api/'))
      return Response.json(
        { erro: 'NAO_AUTENTICADO' },
        { status: 401, headers: { 'cache-control': 'no-store' } },
      );
    if (caminho === '/webhooks/whatsapp' || caminho === '/webhooks/hotmart')
      return new Response(null, { status: 404 });
    return new Response('<html>Entrar</html>', { headers: { 'content-type': 'text/html' } });
  };
  it('modo Passkey tem dados fechados, desativa integrações e não exige Cloudflare Access', async () => {
    const f = preparar();
    const r = await faseD({
      cliente: f.cliente,
      log: f.log,
      pacote,
      passkey: true,
      variaveis: { ...variaveis, AI_PROVIDER: 'nenhum' },
      origem: variaveis.ACESSO_ORIGEM,
      buscarPublico: publicoPasskey,
    });
    expect(r.fumaca.passkey).toBe(true);
  });
  const IA_REAL = {
    AI_PROVIDER: 'workers-ai',
    IA_MODELO: '@cf/openai/gpt-oss-120b',
    IA_CONFIRMA_PLANO_GRATUITO: '1',
    IA_LIMITE_NEURONS_DIA: '8000',
  };
  const saudeCom = (ia) => async (url) =>
    new URL(url).pathname === '/api/saude'
      ? Response.json({ status: 'ok', autenticacao: 'SESSAO (TESTES)', ia })
      : publicoPasskey(url);
  it('IA real acordada: a saúde publicada tem de informar a IA real (sessão autenticada, nunca anônima)', async () => {
    const f = preparar();
    const r = await faseD({
      cliente: f.cliente,
      log: f.log,
      pacote,
      passkey: true,
      variaveis: { ...variaveis, ...IA_REAL },
      origem: variaveis.ACESSO_ORIGEM,
      buscarPublico: saudeCom('REAL (WORKERS AI, PLANO GRATUITO)'),
    });
    expect(r.fumaca.passkey).toBe(true);
  });
  it('versão publicada: o commit informado pelo Worker precisa ser o autorizado (12 caracteres)', async () => {
    const commit = 'b'.repeat(40);
    const servir = (versao) => async (url) =>
      new URL(url).pathname === '/api/saude'
        ? Response.json({
            status: 'ok',
            autenticacao: 'SESSAO (TESTES)',
            ia: 'DESATIVADA',
            ...(versao ? { versao } : {}),
          })
        : publicoPasskey(url);
    const rodar = (versao) => {
      const f = preparar();
      return faseD({
        cliente: f.cliente,
        log: f.log,
        pacote,
        passkey: true,
        variaveis: { ...variaveis, AI_PROVIDER: 'nenhum', APP_COMMIT: commit },
        origem: variaveis.ACESSO_ORIGEM,
        buscarPublico: servir(versao),
      });
    };
    expect((await rodar('b'.repeat(12))).fumaca.passkey).toBe(true);
    await expect(rodar('c'.repeat(12))).rejects.toThrow(Divergencia);
    await expect(rodar(undefined)).rejects.toThrow(Divergencia);
  });
  it('divergência entre a IA declarada e a publicada reprova e fecha o hostname', async () => {
    for (const [declarada, publicada] of [
      [IA_REAL, 'DESATIVADA'],
      [{ AI_PROVIDER: 'nenhum' }, 'REAL (WORKERS AI, PLANO GRATUITO)'],
      [IA_REAL, 'SIMULADA'],
    ]) {
      const f = preparar();
      await expect(
        faseD({
          cliente: f.cliente,
          log: f.log,
          pacote,
          passkey: true,
          variaveis: { ...variaveis, ...declarada },
          origem: variaveis.ACESSO_ORIGEM,
          buscarPublico: saudeCom(publicada),
        }),
      ).rejects.toThrow(/Validação REPROVADA: sessão autenticada e IA/);
      const fechamento = f.chamadas.findLast(
        (c) => c.metodo === 'POST' && c.caminho.endsWith('/subdomain'),
      );
      expect(fechamento.corpo ?? JSON.stringify(fechamento)).toMatch(/false/);
    }
  });
  it('recusa IA fora do acordado (modelo, plano não confirmado ou teto acima de 8.000)', async () => {
    for (const troca of [
      { IA_MODELO: '@cf/outro/modelo' },
      { IA_CONFIRMA_PLANO_GRATUITO: '0' },
      { IA_LIMITE_NEURONS_DIA: '9000' },
      { AI_PROVIDER: 'openai' },
    ]) {
      const f = preparar();
      await expect(
        faseD({
          cliente: f.cliente,
          log: f.log,
          pacote,
          passkey: true,
          variaveis: {
            ...variaveis,
            AI_PROVIDER: 'workers-ai',
            IA_MODELO: '@cf/openai/gpt-oss-120b',
            IA_CONFIRMA_PLANO_GRATUITO: '1',
            IA_LIMITE_NEURONS_DIA: '8000',
            ...troca,
          },
          origem: variaveis.ACESSO_ORIGEM,
          buscarPublico: publicoPasskey,
        }),
      ).rejects.toThrow(/IA fora do acordado/);
    }
  });
  it('fecha o hostname de teste e não agenda cron se uma resposta de negócio for pública', async () => {
    const f = preparar();
    await expect(
      faseD({
        cliente: f.cliente,
        log: f.log,
        pacote,
        passkey: true,
        variaveis: { ...variaveis, AI_PROVIDER: 'nenhum' },
        origem: variaveis.ACESSO_ORIGEM,
        buscarPublico: async (url) =>
          url.endsWith('/api/clientes') ? Response.json({}) : publicoPasskey(url),
      }),
    ).rejects.toThrow(/REPROVADA/);
    const fechamento = f.chamadas.findLast(
      (c) => c.metodo === 'POST' && c.caminho.endsWith('/subdomain'),
    );
    expect(JSON.parse(fechamento.corpo)).toEqual({ enabled: false, previews_enabled: false });
    expect(f.chamadas.some((c) => c.metodo === 'PUT' && c.caminho.endsWith('/schedules'))).toBe(
      false,
    );
  });
  it('qualquer rota empresarial anônima reprovada mostra o diagnóstico seguro e fecha o hostname', async () => {
    const rotas = [
      '/api/sessao',
      '/api/clientes',
      '/api/financeiro/contas',
      '/api/estoque',
      '/api/conversas',
      '/api/auditoria',
      '/api/acesso/aparelhos',
    ];
    const defeitos = [
      () =>
        new Response('{"erro":"NAO_AUTENTICADO"}', {
          status: 401,
          headers: { 'content-type': 'application/json' },
        }),
      () =>
        Response.json(
          { erro: 'NAO_AUTENTICADO', clientes: [{ nome: 'Maria Segredo' }] },
          { status: 401, headers: { 'cache-control': 'no-store' } },
        ),
      () => Response.json({ erro: 'LIMITE', cpf: '123.456.789-00' }, { status: 429 }),
      () => new Response('<html>erro 1101</html>', { status: 500 }),
    ];
    for (const rota of rotas)
      for (const defeito of defeitos) {
        const f = preparar();
        let msg = '';
        try {
          await faseD({
            cliente: f.cliente,
            log: f.log,
            pacote,
            passkey: true,
            variaveis: { ...variaveis, AI_PROVIDER: 'nenhum' },
            origem: variaveis.ACESSO_ORIGEM,
            buscarPublico: async (url) => (url.endsWith(rota) ? defeito() : publicoPasskey(url)),
          });
        } catch (e) {
          msg = String(e.message);
        }
        expect(msg).toMatch(
          new RegExp(`REPROVADA: ${rota} não negou o acesso anônimo sem dados — status=\\d+;`),
        );
        expect(msg).toMatch(/cache-control=.*content-type=.*cf-ray=.*corpo=/);
        expect(msg).not.toMatch(/Maria|Segredo|123\.456|clientes: |html/);
        const fechamento = f.chamadas.findLast(
          (c) => c.metodo === 'POST' && c.caminho.endsWith('/subdomain'),
        );
        expect(JSON.parse(fechamento.corpo)).toEqual({ enabled: false, previews_enabled: false });
      }
  });
  it('diagnosticoDeResposta nunca devolve valores do corpo nem cookies', () => {
    const r = new Response('x', {
      status: 429,
      headers: { 'cache-control': 'no-store', 'set-cookie': 'sessao=SEGREDO', 'cf-ray': 'abc' },
    });
    const d = diagnosticoDeResposta(r, { erro: 'LIMITE', cpf: '123', 'Ch?ve': 1 });
    expect(d).toContain('status=429');
    expect(d).toContain('cache-control=no-store');
    expect(d).toContain('chaves=erro,cpf,');
    expect(d).toContain('erro=LIMITE');
    expect(d).not.toMatch(/SEGREDO|123\b|set-cookie/);
    expect(diagnosticoDeResposta(new Response('x', { status: 500 }), null)).toContain(
      'corpo=nao-json',
    );
  });
  it('aborta se as pré-visualizações ficarem ligadas ou se a API responder por outro Worker', async () => {
    await expect(
      faseD({
        cliente: preparar({ previsoesLigadas: true }).cliente,
        log: criarLog({}),
        pacote,
        variaveis,
        origem: variaveis.ACESSO_ORIGEM,
        buscarPublico: publico,
      }),
    ).rejects.toThrow(Divergencia);
    const f = preparar({ workerRetornado: 'encanta-doces-teste' });
    await expect(
      faseD({
        cliente: f.cliente,
        log: f.log,
        pacote,
        variaveis,
        origem: variaveis.ACESSO_ORIGEM,
        buscarPublico: publico,
      }),
    ).rejects.toThrow(Divergencia);
  });
  it('a verificação pública só aceita a origem acordada', async () => {
    const f = preparar();
    await expect(
      faseD({
        cliente: f.cliente,
        log: f.log,
        pacote,
        variaveis,
        origem: 'https://evil.example.com',
        buscarPublico: publico,
      }),
    ).rejects.toThrow(Divergencia);
  });
  it('recusa módulo com nome suspeito', async () => {
    const f = preparar();
    await expect(
      faseD({
        cliente: f.cliente,
        log: f.log,
        pacote: { ...pacote, modulos: [{ nome: '../x.js', conteudo: '' }] },
        variaveis,
        origem: variaveis.ACESSO_ORIGEM,
        buscarPublico: publico,
      }),
    ).rejects.toThrow(Divergencia);
  });
});

describe('convite, fase E e desativação', () => {
  it('não existe mais emissão de convite nem vínculo de e-mail na publicação', () => {
    expect(FASES).not.toContain('convite');
    expect(CODIGO_AUTORIZACAO).not.toHaveProperty('convite');
    expect(PRE_REQUISITOS).not.toHaveProperty('convite');
  });
  it('Fundadora: leitura somente de SELECT, consistência e comparação antes × depois', async () => {
    expect(SQL_FUNDADORA.trim().toUpperCase().startsWith('SELECT')).toBe(true);
    expect(SQL_FUNDADORA).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|ALTER|REPLACE)\b/i);
    const f = preparar();
    const antes = await lerFundadora({ cliente: f.cliente });
    expect(fundadoraConsistente(antes)).toBe(true);
    expect(() => conferirFundadoraIntacta(antes, { ...antes })).not.toThrow();
    // senha trocada, vínculo mudado, conta inativa ou contagem diminuída: reprova
    for (const mudanca of [
      { senha_definida_em: 999 },
      { empresa: 'outra-empresa' },
      { ativa: 0 },
      { usuario: 'outro-usuario' },
      { senhas: 0 },
      { usuarios: 1 },
      { empresas: 0 },
    ])
      expect(() => conferirFundadoraIntacta(antes, { ...antes, ...mudanca })).toThrow(Divergencia);
  });
  it('Fundadora inconsistente (sem senha, inativa, empresa fictícia) é recusada; sem designação é permitido', () => {
    expect(fundadoraConsistente({ ...FUNDADORA_OK, senha_definida_em: null })).toBe(false);
    expect(fundadoraConsistente({ ...FUNDADORA_OK, ativa: 0 })).toBe(false);
    expect(fundadoraConsistente({ ...FUNDADORA_OK, empresa_ficticia: 1 })).toBe(false);
    expect(fundadoraConsistente({ ...FUNDADORA_OK, designadas: 2 })).toBe(false);
    expect(fundadoraConsistente({ ...FUNDADORA_OK, designadas: 0 })).toBe(true);
  });
  it('a consulta da Fundadora roda de verdade no SQLite e nunca devolve e-mail nem hash', () => {
    const db = new DatabaseSync(':memory:');
    try {
      db.exec(`CREATE TABLE empresas (id TEXT, ficticia INTEGER);
        CREATE TABLE usuarios (id TEXT, empresa_id TEXT, perfil TEXT, ativo INTEGER, identificador TEXT);
        CREATE TABLE credenciais_senha (usuario_id TEXT, hash TEXT, definida_em INTEGER);
        CREATE TABLE fundadora (usuario_id TEXT, unica INTEGER, designada_em INTEGER);
        INSERT INTO empresas VALUES ('emp-real', 0);
        INSERT INTO usuarios VALUES ('u1','emp-real','proprietaria',1,'dona@example.test');
        INSERT INTO credenciais_senha VALUES ('u1','HASH-SECRETO', 123);
        INSERT INTO fundadora VALUES ('u1', 1, 1);`);
      const l = db.prepare(SQL_FUNDADORA).get();
      expect(fundadoraConsistente(l)).toBe(true);
      expect(JSON.stringify(l)).not.toMatch(/HASH-SECRETO|dona@example/);
    } finally {
      db.close();
    }
  });
  it('fase E: recusada antes de 03/12 UTC; depois, sonda; franquia esgotada interrompe', async () => {
    const f = preparar();
    await expect(
      faseE({ cliente: f.cliente, log: f.log, agora: new Date('2026-12-02T23:59:00Z') }),
    ).rejects.toThrow(Divergencia);
    expect(f.chamadas.length).toBe(0);
    const ok = await faseE({
      cliente: f.cliente,
      log: f.log,
      agora: new Date('2026-12-03T00:01:00Z'),
    });
    expect(ok.sondaOk).toBe(true);
    const g = preparar({ iaLimite: true });
    await expect(
      faseE({ cliente: g.cliente, log: g.log, agora: new Date('2026-12-03T00:01:00Z') }),
    ).rejects.toThrow(/franquia esgotada/);
  });
  it('desativação desliga workers.dev e o cron sem apagar nada', async () => {
    const f = preparar();
    const r = await faseDesativar({ cliente: f.cliente, log: f.log });
    expect(r).toEqual({ workersDevDesligado: true, agendaRemovida: true });
    expect(f.chamadas.some((c) => c.metodo === 'DELETE')).toBe(false);
  });
});

describe('portões: autorização explícita e relógio', () => {
  it('sem --executar não há operação remota; com --executar exige o código exato da fase', () => {
    expect(checarPortoes({ fase: 'B', executar: false })).toEqual({ executar: false });
    expect(() => checarPortoes({ fase: 'B', executar: true })).toThrow(/autorização explícita/);
    expect(() => checarPortoes({ fase: 'B', executar: true, autorizacao: 'AUTORIZADO-D' })).toThrow(
      Divergencia,
    );
    expect(checarPortoes({ fase: 'B', executar: true, autorizacao: 'AUTORIZADO-B' }).executar).toBe(
      true,
    );
  });
  it('E não antes de 03/12 UTC; fase desconhecida é recusada', () => {
    expect(() =>
      checarPortoes({
        fase: 'E',
        executar: true,
        autorizacao: 'AUTORIZADO-E',
        agora: new Date('2026-12-02T10:00:00Z'),
      }),
    ).toThrow(/Fase E só/);
    expect(() => checarPortoes({ fase: 'Z', executar: false })).toThrow(Divergencia);
  });
  it('a CLI em simulação não chama a rede e aceita só o alvo acordado', async () => {
    const f = cloudflareFalsa();
    const linhas = [];
    await principal(['B'], { buscar: f.buscar, saida: (l) => linhas.push(l) });
    expect(f.chamadas.length).toBe(0);
    expect(linhas.join('\n')).toMatch(/SIMULAÇÃO/);
    await expect(
      principal(['B', '--worker=encanta-doces'], { buscar: f.buscar, saida: () => {} }),
    ).rejects.toThrow(Divergencia);
    await expect(
      principal(['B', '--executar', '--autorizacao=AUTORIZADO-B'], {
        buscar: f.buscar,
        saida: () => {},
      }),
    ).rejects.toThrow(/Alvo divergente/);
    expect(f.chamadas.length).toBe(0);
    expect(lerArgumentos(['B', '--executar', '--x=1'])).toMatchObject({
      _: ['B'],
      executar: true,
      x: '1',
    });
  });
});

/* ---------- B02: verificação pública obrigatória ---------- */
const ORIGEM = 'https://encanta-doces.conta-teste.workers.dev';
const html = '<!doctype html><title>x</title>';
function publicoBom(url) {
  if (url.endsWith('/api/saude'))
    return Promise.resolve(
      new Response('{"status":"ok","autenticacao":"SESSAO (TESTES)"}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
  if (url.endsWith('/api/pedidos')) return Promise.resolve(new Response('{}', { status: 401 }));
  return Promise.resolve(
    new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }),
  );
}
const semEspera = async () => {};
const rodarFumaca = (buscarPublico, extra = {}) =>
  fumaca({ buscarPublico, origem: ORIGEM, log: criarLog({}), esperar: semEspera, ...extra });

describe('B02 — verificação pública: cada requisito obrigatório reprova sozinho', () => {
  it('aprova só com saúde 200 (JSON ok), /api/pedidos sem sessão 401 e front 200 HTML', async () => {
    expect(await rodarFumaca(publicoBom)).toEqual({ saude: 200, semSessao: 401, front: 200 });
  });
  const variantes = {
    'saúde com 500': (u) => (u.endsWith('/api/saude') ? new Response('x', { status: 500 }) : null),
    'saúde com 503': (u) => (u.endsWith('/api/saude') ? new Response('x', { status: 503 }) : null),
    'saúde 200 mas corpo inválido': (u) =>
      u.endsWith('/api/saude') ? new Response('SESSAO (TESTES)', { status: 200 }) : null,
    'saúde 200 com status diferente de ok': (u) =>
      u.endsWith('/api/saude') ? new Response('{"status":"falha"}', { status: 200 }) : null,
    'pedidos sem sessão devolve 200 (rota ABERTA)': (u) =>
      u.endsWith('/api/pedidos') ? new Response('{}', { status: 200 }) : null,
    'pedidos sem sessão devolve 403': (u) =>
      u.endsWith('/api/pedidos') ? new Response('{}', { status: 403 }) : null,
    'pedidos sem sessão devolve 500': (u) =>
      u.endsWith('/api/pedidos') ? new Response('{}', { status: 500 }) : null,
    'front com 404': (u) =>
      u.endsWith('.workers.dev/') ? new Response(html, { status: 404 }) : null,
    'front 200 mas não é HTML': (u) =>
      u.endsWith('.workers.dev/')
        ? new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
        : null,
    'front redireciona (302)': (u) =>
      u.endsWith('.workers.dev/')
        ? new Response('', { status: 302, headers: { location: 'https://x.com' } })
        : null,
    'saúde redireciona (301)': (u) =>
      u.endsWith('/api/saude')
        ? new Response('', { status: 301, headers: { location: '/x' } })
        : null,
  };
  for (const [nome, alterar] of Object.entries(variantes))
    it(`reprova: ${nome}`, async () => {
      const buscar = async (u, init) => alterar(u) ?? publicoBom(u, init);
      await expect(rodarFumaca(buscar)).rejects.toThrow(/REPROVADA/);
    });
  it('reprova por falha de conexão (depois de tentar de novo) e por tempo esgotado', async () => {
    let n = 0;
    const cai = async (u) => {
      if (u.endsWith('/api/saude')) {
        n += 1;
        throw new Error('ECONNREFUSED');
      }
      return publicoBom(u);
    };
    await expect(rodarFumaca(cai)).rejects.toThrow(/falha de conexão/);
    expect(n).toBe(8);
    const lento = async (u) => {
      if (u.endsWith('/api/pedidos'))
        throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
      return publicoBom(u);
    };
    await expect(rodarFumaca(lento)).rejects.toThrow(/REPROVADA/);
  });
  it('tolera propagação: 404 no começo e depois 200 passa; 401 nunca é repetido', async () => {
    let t = 0;
    const propaga = async (u) => {
      if (u.endsWith('/api/saude') && t++ < 2) return new Response('x', { status: 404 });
      return publicoBom(u);
    };
    expect((await rodarFumaca(propaga)).saude).toBe(200);
  });
  it('regressão (execução 48524496784): 404 da borda por ~1 min de propagação e depois 401 passa; o resultado esperado continua 401', async () => {
    let t = 0;
    const propaga = async (u) => {
      if (u.endsWith('/api/pedidos') && t++ < 6) return new Response('x', { status: 404 });
      return publicoBom(u);
    };
    const r = await rodarFumaca(propaga);
    expect(r.semSessao).toBe(401);
    expect(t).toBe(7);
  });
  it('404 que NÃO some depois da janela reprova (nunca vira aprovado)', async () => {
    const sempre = async (u) =>
      u.endsWith('/api/pedidos') ? new Response('x', { status: 404 }) : publicoBom(u);
    await expect(rodarFumaca(sempre)).rejects.toThrow(
      /\/api\/pedidos: HTTP 404 \(esperado 401\) \[sem a marca da aplicação: .*causa não determinada/,
    );
  });
  it('404 DA APLICAÇÃO (traz a marca x-encanta-aplicacao) é defeito real: reprova na primeira resposta, sem esperar', async () => {
    let chamadas = 0;
    const app404 = async (u) => {
      if (!u.endsWith('/api/pedidos')) return publicoBom(u);
      chamadas += 1;
      return new Response('x', {
        status: 404,
        headers: { 'x-encanta-aplicacao': '1' },
      });
    };
    await expect(rodarFumaca(app404)).rejects.toThrow(/\[resposta da aplicação\]/);
    expect(chamadas).toBe(1);
  });
  it('várias reprovações são todas listadas', async () => {
    const ruim = async () => new Response('x', { status: 500 });
    await expect(rodarFumaca(ruim)).rejects.toThrow(
      /saude.*semSessao|\/api\/saude.*\/api\/pedidos/s,
    );
  });
});

describe('B02 — a fase D só termina bem se TUDO passar (inclusive workers.dev)', () => {
  const pacote = {
    compatibilityDate: '2025-10-01',
    modulos: [{ nome: 'worker.js', conteudo: 'x' }],
  };
  const variaveis = { APP_ENV: 'staging', AUTH_MODE: 'sessao', ACESSO_ORIGEM: ORIGEM };
  const rodarD = (opcoes, buscarPublico = publicoBom) => {
    const f = preparar(opcoes);
    return faseD({
      cliente: f.cliente,
      log: f.log,
      pacote,
      variaveis,
      origem: ORIGEM,
      buscarPublico,
      esperar: semEspera,
    });
  };
  it('segredos: só os do primeiro acesso são aceitos; qualquer outro (integração) bloqueia ANTES do envio', async () => {
    const ok = await rodarD({
      segredos: ['CODIGO_PRIMEIRO_ACESSO', 'CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE'],
    });
    expect(ok).toMatchObject({ enviado: true });
    for (const extra of [
      'TAVILY_API_KEY',
      'WHATSAPP_APP_SECRET',
      'R2_CHAVE_SECRETA',
      'META_TOKEN',
    ]) {
      const f = preparar({ segredos: ['CODIGO_PRIMEIRO_ACESSO', extra] });
      await expect(
        faseD({
          cliente: f.cliente,
          log: f.log,
          pacote,
          variaveis,
          origem: ORIGEM,
          buscarPublico: publicoBom,
          esperar: semEspera,
        }),
      ).rejects.toThrow(/Segredos não autorizados/);
      expect(f.chamadas.some((c) => c.metodo === 'PUT' && !c.caminho.includes('/schedules'))).toBe(
        false,
      );
    }
  });
  it('aprova o caminho feliz', async () => {
    expect(await rodarD({})).toMatchObject({ enviado: true, workersDev: true, previsoes: false });
  });
  it('leitura do workers.dev atrasada (consistência eventual) é relida e aprova só quando habilitado', async () => {
    expect(await rodarD({ leiturasAtrasadas: 3 })).toMatchObject({
      enviado: true,
      workersDev: true,
    });
  });
  it('workers.dev que não habilita dentro da janela reprova (nunca vira aprovado)', async () => {
    await expect(rodarD({ leiturasAtrasadas: 99 })).rejects.toThrow(/workers\.dev NÃO está/);
  });
  it('workers.dev desabilitado reprova', async () => {
    await expect(rodarD({ workersDevDesligado: true })).rejects.toThrow(/workers\.dev/);
  });
  it('pré-visualizações ligadas reprovam', async () => {
    await expect(rodarD({ previsoesLigadas: true })).rejects.toThrow(/pré-visualização/);
  });
  it('qualquer falha pública reprova a fase D inteira (saúde, rota fechada, front, conexão)', async () => {
    const quebra = (alvo, resposta) => async (u) => (u.endsWith(alvo) ? resposta() : publicoBom(u));
    for (const buscar of [
      quebra('/api/saude', () => new Response('x', { status: 500 })),
      quebra('/api/pedidos', () => new Response('{}', { status: 200 })),
      quebra('.workers.dev/', () => new Response(html, { status: 500 })),
      quebra('/api/saude', () => {
        throw new Error('rede');
      }),
    ])
      await expect(rodarD({}, buscar)).rejects.toThrow(/REPROVADA/);
  });
});

/* ---------- B01: estado persistente, vinculado a branch, commit e ambiente ---------- */
const SHA = 'a'.repeat(40);
const OUTRO_SHA = 'b'.repeat(40);
const ctx = (extra = {}) => ({ branch: BRANCH_AUTORIZADA, commit: SHA, runId: '1', ...extra });
const depois = (ms) => new Date(Date.now() + ms);

describe('B01 — contexto da execução', () => {
  it('aceita só a branch autorizada, commit completo e o repositório acordado', () => {
    expect(validarContexto(ctx())).toBeTruthy();
    expect(() => validarContexto(ctx({ branch: 'main' }))).toThrow(/só na branch/);
    expect(() => validarContexto(ctx({ branch: 'claude/outra' }))).toThrow(Divergencia);
    expect(() => validarContexto(ctx({ commit: 'abc' }))).toThrow(/Commit/);
    expect(() => validarContexto(ctx({ commit: undefined }))).toThrow(/Commit/);
    expect(() => validarContexto(ctx({ repositorio: 'outro/repo' }))).toThrow(/Repositório/);
    expect(() => validarContexto(undefined)).toThrow(Divergencia);
  });
});

describe('B01 — estado persistente entre execuções independentes', () => {
  it('sobrevive a "execuções" diferentes: B grava, outro cliente/log lê o mesmo D1 em C e D', async () => {
    const f = cloudflareFalsa();
    const novoCliente = () => criarCliente({ buscar: f.buscar, log: criarLog({}), fase: 'T' }); // simula outra execução (sem arquivo local)
    await gravarEstadoFase(novoCliente(), ctx(), 'B', { entradas: { a: 1 }, resumo: { ok: true } });
    const aposB = await exigirPreRequisitos(novoCliente(), ctx(), 'C');
    expect(aposB.B).toMatchObject({ fase: 'B', commit_sha: SHA, branch: BRANCH_AUTORIZADA });
    await gravarEstadoFase(novoCliente(), ctx(), 'C', { entradas: { v: 1 }, resumo: {} });
    expect((await exigirPreRequisitos(novoCliente(), ctx(), 'D')).C.fase).toBe('C');
  });
  it('a fase só continua com a anterior válida (C sem B, D sem C, E sem D)', async () => {
    const f = cloudflareFalsa();
    const c = () => criarCliente({ buscar: f.buscar, log: criarLog({}), fase: 'T' });
    await expect(exigirPreRequisitos(c(), ctx(), 'C')).rejects.toThrow(/ausente/);
    await expect(exigirPreRequisitos(c(), ctx(), 'D')).rejects.toThrow(/ausente/);
    await expect(exigirPreRequisitos(c(), ctx(), 'E')).rejects.toThrow(/ausente/);
    await gravarEstadoFase(c(), ctx(), 'B', { entradas: 1, resumo: 1 });
    await expect(exigirPreRequisitos(c(), ctx(), 'D')).rejects.toThrow(/ausente/); // B não basta para D
  });
  it('estado de OUTRO commit ou de outra branch é recusado', async () => {
    const f = cloudflareFalsa();
    const c = () => criarCliente({ buscar: f.buscar, log: criarLog({}), fase: 'T' });
    await gravarEstadoFase(c(), ctx(), 'B', { entradas: 1, resumo: 1 });
    await expect(exigirPreRequisitos(c(), ctx({ commit: OUTRO_SHA }), 'C')).rejects.toThrow(
      /outro commit/,
    );
    const reg = await lerEstadoFase(c(), 'B');
    expect(() => validarRegistro({ ...reg, branch: 'main' }, ctx(), 'B')).toThrow(/outra branch/);
  });
  it('estado de outro ambiente (conta, Worker ou D1) é recusado', async () => {
    const f = cloudflareFalsa();
    const c = criarCliente({ buscar: f.buscar, log: criarLog({}), fase: 'T' });
    await gravarEstadoFase(c, ctx(), 'B', { entradas: 1, resumo: 1 });
    const reg = await lerEstadoFase(c, 'B');
    for (const campo of ['conta', 'worker', 'd1_id'])
      expect(() => validarRegistro({ ...reg, [campo]: 'outro' }, ctx(), 'B')).toThrow(
        /outro ambiente/,
      );
    expect(() => validarRegistro({ ...reg, fase: 'C' }, ctx(), 'B')).toThrow(/outra fase/);
  });
  it('estado vencido, com data inválida, no futuro ou com hash corrompido é recusado', async () => {
    const f = cloudflareFalsa();
    const c = criarCliente({ buscar: f.buscar, log: criarLog({}), fase: 'T' });
    await gravarEstadoFase(c, ctx(), 'B', { entradas: 1, resumo: 1 });
    const reg = await lerEstadoFase(c, 'B');
    expect(() => validarRegistro(reg, ctx(), 'B', depois(VALIDADE_ESTADO_MS + 60_000))).toThrow(
      /vencido/,
    );
    expect(() => validarRegistro({ ...reg, concluida_em: 'lixo' }, ctx(), 'B')).toThrow(/data/);
    expect(() =>
      validarRegistro({ ...reg, concluida_em: depois(3_600_000).toISOString() }, ctx(), 'B'),
    ).toThrow(/futuro/);
    expect(() => validarRegistro({ ...reg, entradas_hash: 'xyz' }, ctx(), 'B')).toThrow(/hash/);
    expect(() => validarRegistro(null, ctx(), 'B')).toThrow(/ausente/);
  });
  it('refazer B apaga C e D (nunca sobra estado velho de fase dependente)', async () => {
    const f = cloudflareFalsa();
    const c = () => criarCliente({ buscar: f.buscar, log: criarLog({}), fase: 'T' });
    for (const fase of ['B', 'C', 'D'])
      await gravarEstadoFase(c(), ctx(), fase, { entradas: 1, resumo: 1 });
    await gravarEstadoFase(c(), ctx(), 'B', { entradas: 2, resumo: 2 });
    expect(await lerEstadoFase(c(), 'C')).toBeNull();
    expect(await lerEstadoFase(c(), 'D')).toBeNull();
  });
  it('o registro guarda só metadados e hashes: nunca token, credencial nem corpo do resumo', async () => {
    const f = cloudflareFalsa();
    const log = criarLog({ segredos: [TOKEN] });
    const c = criarCliente({ buscar: f.buscar, log, fase: 'T', token: TOKEN, segredos: [TOKEN] });
    await gravarEstadoFase(c, ctx(), 'B', {
      entradas: { variavel: 'x' },
      resumo: { segredoDeTeste: TOKEN },
    });
    const gravado = JSON.stringify([...f.d1.estado.values()]);
    expect(gravado).not.toContain(TOKEN);
    expect(gravado).not.toContain('segredoDeTeste');
    expect(Object.keys([...f.d1.estado.values()][0]).sort()).toEqual(
      [
        'branch',
        'commit_sha',
        'concluida_em',
        'conta',
        'd1_id',
        'entradas_hash',
        'resumo_hash',
        'run_id',
        'fase',
        'worker',
      ].sort(),
    );
    expect(hashJson({ b: 1, a: 2 })).toBe(hashJson({ a: 2, b: 1 }));
  });
});

describe('B01 — a CLI recupera o estado entre execuções (B → C → D)', () => {
  const comAutorizacao = (fase) => [
    fase,
    '--executar',
    `--autorizacao=${CODIGO[fase]}`,
    `--conta=${ALVO.conta}`,
    `--worker=${ALVO.worker}`,
    `--d1-id=${ALVO.d1Id}`,
    '--access-origem=https://encanta-validacao.cloudflareaccess.com',
  ];
  const CODIGO = {
    B: 'AUTORIZADO-B',
    C: 'AUTORIZADO-C',
    D: 'AUTORIZADO-D',
  };
  const privado = () =>
    new Response(null, {
      status: 302,
      headers: {
        location: 'https://encanta-validacao.cloudflareaccess.com/cdn-cgi/access/login/validacao',
      },
    });
  const roteador = (f) => async (url, init) =>
    url.startsWith('https://api.cloudflare.com') ? f.buscar(url, init) : privado();
  // A orquestração não depende do build: o pacote real é verificado em uma simulação D separada.
  const pacoteFalso = () => ({
    compatibilityDate: '2025-10-01',
    modulos: [{ nome: 'worker.js', conteudo: 'export default {}' }],
    resumo: { sha256: 'fake' },
  });
  const rodar = (f, fase, contexto, extra = {}) =>
    principal(comAutorizacao(fase), {
      buscar: roteador(f),
      saida: () => {},
      contexto,
      esperar: semEspera,
      empacotar: pacoteFalso,
      ambiente: {},
      ...extra,
    });

  it('a fase convite não existe mais e a IA real não roda em Actions', async () => {
    const f = cloudflareFalsa();
    await expect(rodar(f, 'convite', ctx())).rejects.toThrow(/Uso:/);
    await expect(rodar(f, 'E', ctx(), { ambiente: { GITHUB_ACTIONS: 'true' } })).rejects.toThrow(
      /não é permitida/,
    );
    expect(f.chamadas).toHaveLength(0);
  });
  it('cada fase roda como execução nova (sem arquivo local) e só avança com a anterior', async () => {
    const f = cloudflareFalsa({ workerExiste: true });
    await expect(rodar(f, 'C', ctx())).rejects.toThrow(/ausente/);
    await rodar(f, 'B', ctx());
    await expect(rodar(f, 'D', ctx())).rejects.toThrow(/ausente/);
    await rodar(f, 'C', ctx());
    await rodar(f, 'D', ctx());
    expect([...f.d1.estado.keys()].sort()).toEqual([
      'B',
      'C',
      'D',
      `D_AUTORIZACAO:${ctx().commit}`,
    ]);
  });
  it('commit diferente entre B e C aborta; a configuração alterada entre C e D aborta', async () => {
    const f = cloudflareFalsa({ workerExiste: true });
    await rodar(f, 'B', ctx());
    await expect(rodar(f, 'C', ctx({ commit: OUTRO_SHA }))).rejects.toThrow(/outro commit/);
    await rodar(f, 'C', ctx());
    const g = cloudflareFalsa({ subdominio: 'outra-conta' });
    g.d1.tabelas = f.d1.tabelas;
    g.d1.estado = f.d1.estado;
    g.d1.migracoes = f.d1.migracoes;
    g.d1.empresas = f.d1.empresas;
    await expect(rodar(g, 'D', ctx())).rejects.toThrow(/configuração mudou/);
  });
  it('branch errada ou commit ausente interrompe antes de qualquer chamada de escrita', async () => {
    const f = cloudflareFalsa({ workerExiste: true });
    await expect(rodar(f, 'B', ctx({ branch: 'main' }))).rejects.toThrow(/só na branch/);
    await expect(rodar(f, 'B', ctx({ commit: '' }))).rejects.toThrow(/Commit/);
    expect(f.chamadas.length).toBe(0);
  });
  it('a fase B sem proteção privada para antes de migrar o banco de validação', async () => {
    const f = cloudflareFalsa({ workerExiste: true });
    await expect(
      rodar(f, 'B', ctx(), {
        buscar: (url, init) =>
          url.startsWith('https://api.cloudflare.com') ? f.buscar(url, init) : publicoBom(url),
      }),
    ).rejects.toThrow(/Proteção privada REPROVADA/);
    expect(f.d1.migracoes).toEqual([]);
    expect(f.d1.estado.size).toBe(0);
  });
  it('a fase D sem proteção privada NÃO publica nem grava estado (a fase E continua bloqueada)', async () => {
    const f = cloudflareFalsa({ workerExiste: true });
    await rodar(f, 'B', ctx());
    await rodar(f, 'C', ctx());
    const falha = async (url, init) =>
      url.startsWith('https://api.cloudflare.com')
        ? f.buscar(url, init)
        : new Response('x', { status: 500 });
    await expect(
      principal(comAutorizacao('D'), {
        buscar: falha,
        saida: () => {},
        contexto: ctx(),
        esperar: semEspera,
        empacotar: pacoteFalso,
        ambiente: {},
      }),
    ).rejects.toThrow(/REPROVADA/);
    expect(f.d1.estado.has('D')).toBe(false);
    expect(f.chamadas.some((c) => c.metodo === 'PUT' && c.caminho.includes('/workers/'))).toBe(
      false,
    );
  });
});

describe('trava da fase D e fase estado', () => {
  const ambienteActions = (extra = {}) => ({ GITHUB_ACTIONS: 'true', ...extra });
  it('estado: só GET, retrata workers.dev, prévias, crons e NOMES de segredos (nunca valores)', async () => {
    const f = preparar({ workerExiste: true, segredos: ['CODIGO_PRIMEIRO_ACESSO'] });
    const r = await faseEstado({ cliente: f.cliente, log: f.log });
    expect(r).toMatchObject({ worker: ALVO.worker, conclusao: 'CONFIRMADO', pendencias: [] });
    expect(r.itens).toEqual({
      workerExiste: { situacao: 'confirmado', valor: true },
      workersDev: { situacao: 'confirmado', valor: true },
      previews: { situacao: 'confirmado', valor: false },
      crons: { situacao: 'confirmado', valor: [] },
      segredos: { situacao: 'confirmado', valor: ['CODIGO_PRIMEIRO_ACESSO'] },
      bindings: { situacao: 'confirmado', valor: ['d1:DB'] },
    });
    expect(f.chamadas.every((c) => c.metodo === 'GET')).toBe(true);
    expect(f.chamadas.some((c) => /\/query$/.test(c.caminho))).toBe(false);
    expect(JSON.stringify(r)).not.toContain(ALVO.conta);
  });
  it('estado: resposta incompleta NUNCA vira confirmação (erro, success ausente, campo faltando)', async () => {
    const casos = [
      ['/subdomain', () => resp({ success: false, errors: [] }, 500), ['workersDev', 'previews']],
      [
        '/subdomain',
        () => resp({ result: { enabled: true, previews_enabled: false } }),
        ['workersDev', 'previews'],
      ],
      ['/subdomain', () => ok({ enabled: 'sim' }), ['workersDev', 'previews']],
      ['/schedules', () => ok({}), ['crons']],
      ['/secrets', () => resp({ success: true, errors: [] }), ['segredos']],
      ['/secrets', () => resp({}, 403), ['segredos']],
      ['/settings', () => ok({}), ['bindings']],
    ];
    for (const [sufixo, resposta, esperadas] of casos) {
      const f = preparar({
        workerExiste: true,
        sobrescrever: (p, m) => (m === 'GET' && p.endsWith(sufixo) ? resposta() : undefined),
      });
      const r = await faseEstado({ cliente: f.cliente, log: f.log });
      expect(r.conclusao).toBe('INCOMPLETO');
      expect(r.pendencias).toEqual(esperadas);
      for (const k of esperadas)
        expect(r.itens[k]).toMatchObject({ situacao: 'inconclusivo', valor: null });
      expect(f.log.linhas.join('\n')).toMatch(/ESTADO INCOMPLETO/);
    }
  });
  it('estado: Worker inexistente só é confirmado pelo código 10007; outro 404 é inconclusivo', async () => {
    const f = preparar({ workerExiste: false });
    const r = await faseEstado({ cliente: f.cliente, log: f.log });
    expect(r.conclusao).toBe('CONFIRMADO');
    expect(r.itens.workerExiste).toEqual({ situacao: 'confirmado', valor: false });
    const g = preparar({
      sobrescrever: (p, m) =>
        m === 'GET' && p.endsWith('/settings')
          ? resp({ success: false, errors: [] }, 404)
          : undefined,
    });
    const r2 = await faseEstado({ cliente: g.cliente, log: g.log });
    expect(r2.conclusao).toBe('INCOMPLETO');
    expect(r2.itens.workerExiste).toMatchObject({ situacao: 'inconclusivo', motivo: 'HTTP 404' });
  });
  it('CLI estado: confirmado termina bem; incompleto aborta com EstadoIncompleto; nada além de GET', async () => {
    const args = [
      'estado',
      '--executar',
      '--autorizacao=AUTORIZADO-LEITURA',
      `--conta=${ALVO.conta}`,
      `--worker=${ALVO.worker}`,
      `--d1-id=${ALVO.d1Id}`,
    ];
    const bom = cloudflareFalsa({ workerExiste: true });
    const r = await principal(args, { buscar: bom.buscar, saida: () => {}, ambiente: {} });
    expect(r.resumo.conclusao).toBe('CONFIRMADO');
    const ruim = cloudflareFalsa({
      workerExiste: true,
      sobrescrever: (p, m) => (m === 'GET' && p.endsWith('/schedules') ? resp({}, 502) : undefined),
    });
    await expect(
      principal(args, { buscar: ruim.buscar, saida: () => {}, ambiente: {} }),
    ).rejects.toBeInstanceOf(EstadoIncompleto);
    for (const f of [bom, ruim]) expect(f.chamadas.every((c) => c.metodo === 'GET')).toBe(true);
  });
  it('CLI estado prefere o token de leitura; sem ele usa o geral; outras fases nunca usam o de leitura', async () => {
    const LEITURA = 'cfut_LEITURA0123456789abcdefghijklmnop';
    const args = (fase, cod) => [
      fase,
      '--executar',
      `--autorizacao=${cod}`,
      `--conta=${ALVO.conta}`,
      `--worker=${ALVO.worker}`,
      `--d1-id=${ALVO.d1Id}`,
    ];
    const rodar = async (fase, cod, ambiente) => {
      const f = cloudflareFalsa({ workerExiste: true });
      const linhas = [];
      await principal(args(fase, cod), {
        buscar: f.buscar,
        saida: (l) => linhas.push(l),
        ambiente,
      });
      return { auth: f.chamadas.map((c) => c.cab.Authorization), log: linhas.join('\n') };
    };
    const ambos = { CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_API_TOKEN_LEITURA: LEITURA };
    const e1 = await rodar('estado', 'AUTORIZADO-LEITURA', ambos);
    expect(new Set(e1.auth)).toEqual(new Set([`Bearer ${LEITURA}`]));
    expect(e1.log).toMatch(/token — dedicado de leitura/);
    expect(e1.log).not.toContain(LEITURA);
    const e2 = await rodar('estado', 'AUTORIZADO-LEITURA', { CLOUDFLARE_API_TOKEN: TOKEN });
    expect(new Set(e2.auth)).toEqual(new Set([`Bearer ${TOKEN}`]));
    expect(e2.log).toMatch(/token — geral/);
    const v = await rodar('verificar', 'AUTORIZADO-LEITURA', ambos);
    expect(new Set(v.auth)).toEqual(new Set([`Bearer ${TOKEN}`]));
  });
  it('estado recusa qualquer operação de escrita (cliente somente leitura)', () => {
    const f = preparar();
    const c = somenteLeitura(f.cliente);
    for (const op of ['workerEnviar', 'workerSubdominio', 'workerAgenda', 'd1Consulta'])
      expect(() => c.chamar(op)).toThrow(/só admite leitura/);
    expect(f.chamadas).toHaveLength(0);
  });
  it('a fase estado exige o código de leitura e está na lista de fases', () => {
    expect(
      checarPortoes({ fase: 'estado', executar: true, autorizacao: 'AUTORIZADO-LEITURA' }),
    ).toEqual({ executar: true });
    expect(() =>
      checarPortoes({ fase: 'estado', executar: true, autorizacao: 'AUTORIZADO-D' }),
    ).toThrow(Divergencia);
  });
  it('a autorização da D é de uso único por commit (corrida e repetição abortam)', async () => {
    const f = preparar();
    const ctxD = { branch: 'claude/conclusao-integral', commit: 'a'.repeat(40), runId: '1' };
    await consumirAutorizacaoD(f.cliente, ctxD);
    await expect(consumirAutorizacaoD(f.cliente, ctxD)).rejects.toThrow(/já foi consumida/);
    // outro commit tem a sua própria autorização
    await consumirAutorizacaoD(f.cliente, { ...ctxD, commit: 'b'.repeat(40) });
  });
  it('no Actions, a D sem variável, vazia ou divergente aborta ANTES de qualquer escrita', async () => {
    for (const valor of [undefined, '', 'f'.repeat(40)]) {
      const f = cloudflareFalsa({ workerExiste: true });
      const ctxD = { branch: 'claude/conclusao-integral', commit: 'a'.repeat(40), runId: '1' };
      await expect(
        principal(
          [
            'D',
            '--executar',
            '--autorizacao=AUTORIZADO-D',
            `--conta=${ALVO.conta}`,
            `--worker=${ALVO.worker}`,
            `--d1-id=${ALVO.d1Id}`,
            '--privacidade=passkey',
          ],
          {
            buscar: f.buscar,
            saida: () => {},
            contexto: ctxD,
            esperar: semEspera,
            ambiente: ambienteActions(valor === undefined ? {} : { FASE_D_AUTORIZADA: valor }),
          },
        ),
      ).rejects.toThrow(/Fase D sem autorização|ausente/);
      expect(f.chamadas.some((c) => c.metodo === 'PUT')).toBe(false);
    }
  });
});

describe('Fundadora na fase D (somente leitura)', () => {
  it('Fundadora inconsistente aborta antes de qualquer escrita da D; segredo de e-mail antigo é ignorado', async () => {
    const f = cloudflareFalsa({
      workerExiste: true,
      fundadora: { ...FUNDADORA_OK, senha_definida_em: null },
    });
    const contexto = { branch: 'claude/conclusao-integral', commit: 'a'.repeat(40), runId: '1' };
    const rodarFase = (fase, ambiente = {}) =>
      principal(
        [
          fase,
          '--executar',
          `--autorizacao=AUTORIZADO-${fase}`,
          `--conta=${ALVO.conta}`,
          `--worker=${ALVO.worker}`,
          `--d1-id=${ALVO.d1Id}`,
          '--privacidade=passkey',
        ],
        {
          buscar: f.buscar,
          saida: () => {},
          contexto,
          esperar: semEspera,
          ambiente,
          empacotar: () => ({
            compatibilityDate: '2025-10-01',
            modulos: [{ nome: 'worker.js', conteudo: 'export default {}' }],
            resumo: { sha256: 'fake' },
          }),
        },
      );
    await rodarFase('B');
    await rodarFase('C');
    const antes = f.chamadas.length;
    await expect(
      rodarFase('D', { ENCANTA_PROPRIETARIA_EMAIL: 'maria @example.com\n' }),
    ).rejects.toThrow(/Fundadora está inconsistente/);
    expect(f.chamadas.slice(antes).some((c) => c.metodo === 'PUT')).toBe(false);
  });
});

describe('log sem segredos', () => {
  it('redige tokens, Bearer, JWT e links de convite', () => {
    const jwt = 'eyJabcdefghijk.eyJabcdefghijk.abcdefghij';
    const t = redigir(
      `x ${TOKEN} Bearer abcdefghijklmnop ${jwt} https://a/convite#${'a'.repeat(30)} token=segredo123`,
      ['segredo123'],
    );
    for (const s of [TOKEN, 'abcdefghijklmnop', jwt, 'a'.repeat(30), 'segredo123'])
      expect(t).not.toContain(s);
  });
  it('o cliente não registra corpos de resposta nem o corpo do envio', async () => {
    const f = preparar();
    await f.cliente.chamar('d1Consulta', { json: { sql: `SELECT '${TOKEN}'` } });
    expect(f.log.linhas.join('\n')).not.toContain('SELECT');
  });
});

describe('manifesto do front-end embutido', () => {
  it('lê os cabeçalhos de segurança e recusa tipo desconhecido', () => {
    const c = lerCabecalhos(
      readFileSync(new URL('../../apps/web/public/_headers', import.meta.url), 'utf8'),
    );
    expect(c['Content-Security-Policy']).toContain("default-src 'self'");
    expect(c['X-Frame-Options']).toBe('DENY');
    expect(() => gerarManifesto('/caminho/inexistente')).toThrow(/não compilado/);
  });
});

describe('token por segredo do GitHub (alternativa ao erro 6111)', () => {
  it('recusa formato inválido SEM imprimir o valor', () => {
    for (const ruim of [
      'cfat_ABCDEFGHIJKLMNOPQRSTUVWX0123456789\n',
      ' ' + TOKEN,
      `"${TOKEN}"`,
      'curto',
      `Bearer ${TOKEN}`,
    ]) {
      let msg = '';
      try {
        validarFormatoDoToken(ruim);
      } catch (e) {
        msg = String(e.message);
      }
      expect(msg).not.toBe('');
      expect(msg).not.toContain('ABCDEFGHIJ');
    }
    expect(validarFormatoDoToken(TOKEN)).toBe(TOKEN);
  });
  it('envia Authorization: Bearer correto e o log nunca mostra o token', async () => {
    const cab = [];
    const log = criarLogDireto({ segredos: [TOKEN] });
    const c = criarClienteDireto({
      log,
      fase: 'verificar',
      token: TOKEN,
      segredos: [TOKEN],
      buscar: async (_u, init) => {
        cab.push(init.headers.Authorization);
        return ok({ id: 'x', status: 'active' });
      },
    });
    await c.chamar('tokenVerify');
    expect(cab).toEqual([`Bearer ${TOKEN}`]);
    expect(log.linhas.join('\n')).not.toContain(TOKEN);
  });
});
