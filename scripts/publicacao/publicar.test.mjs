import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  ALVO,
  Divergencia,
  OPERACOES,
  checarPortoes,
  criarCliente,
  criarLog,
  dividirSql,
  faseB,
  faseC,
  faseConvite,
  faseD,
  faseDesativar,
  faseE,
  faseVerificar,
  lerVariaveisDoToml,
  montarMetadados,
  montarVariaveis,
  redigir,
  sqlDeConvite,
  validarAlvoDeclarado,
  validarFormatoDoToken,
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
      if (/INSERT INTO convites_acesso/.test(sql))
        return ok([{ success: true, results: [], meta: { changes: opcoes.semUsuario ? 0 : 1 } }]);
      return ok([{ success: true, results: [] }]);
    }
    if (p.endsWith('/workers/subdomain'))
      return ok({ subdomain: opcoes.subdominio ?? 'conta-teste' });
    if (p.endsWith('/settings') && m === 'GET')
      return opcoes.workerExiste ? ok({}) : resp({ success: false, errors: [] }, 404);
    if (p === `/accounts/${ALVO.conta}/workers/scripts/${ALVO.worker}` && m === 'PUT')
      return ok({ id: opcoes.workerRetornado ?? ALVO.worker });
    if (p.endsWith('/subdomain') && m === 'POST')
      return ok({ enabled: true, previews_enabled: false });
    if (p.endsWith('/subdomain') && m === 'GET')
      return ok({ enabled: true, previews_enabled: opcoes.previsoesLigadas ?? false });
    if (p.endsWith('/schedules')) return ok({ schedules: [] });
    if (p.includes('/ai/run/'))
      return opcoes.iaLimite
        ? resp({ success: false, errors: [{ code: 4006, message: 'limit' }] }, 429)
        : ok({ response: 'ok' });
    return resp({ success: false, errors: [{ message: 'rota inesperada ' + p }] }, 404);
  };
  return { buscar, chamadas, d1 };
}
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
      ['worker', 'encanta-doces'],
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
  it('empresa que não é a fictícia de teste aborta', async () => {
    const f = preparar({ empresas: [{ id: 'emp-real', ficticia: 0 }] });
    await expect(
      faseB({ cliente: f.cliente, log: f.log, migracoes: [], seed: '' }),
    ).rejects.toThrow(Divergencia);
  });
  it('falha numa instrução interrompe e informa o ponto de restauração', async () => {
    const f = preparar({ falharEm: 'CREATE TABLE usuarios' });
    await expect(
      faseB({ cliente: f.cliente, log: f.log, migracoes: migracoesFalsas, seed: seedFalso }),
    ).rejects.toThrow(/bm-123/);
    expect(f.d1.migracoes).toEqual([]);
  });
  it('divide SQL respeitando triggers e comentários (migrações reais)', () => {
    const t = readFileSync(
      new URL('../../apps/api/migrations/0017_acesso_passkey.sql', import.meta.url),
      'utf8',
    );
    expect(dividirSql(t).length).toBeGreaterThan(3);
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
    expect(r.origem).toBe('https://encanta-doces-teste.conta-teste.workers.dev');
    expect(r.variaveis.ACESSO_ORIGEM).toBe(r.origem);
    expect(f.chamadas.every((c) => c.metodo === 'GET')).toBe(true);
  });
  it('limite de neurons só pode ser reduzido; segredos e variáveis estranhas são recusados', () => {
    expect(
      montarVariaveis({ doToml, subdominio: 'a', limiteNeurons: '4000' }).IA_LIMITE_NEURONS_DIA,
    ).toBe('4000');
    expect(() => montarVariaveis({ doToml, subdominio: 'a', limiteNeurons: '9000' })).toThrow(
      Divergencia,
    );
    expect(() =>
      montarVariaveis({ doToml: { ...doToml, CODIGO_ACESSO_TESTE: 'x' }, subdominio: 'a' }),
    ).toThrow(Divergencia);
    expect(() =>
      montarVariaveis({ doToml: { ...doToml, AUTH_MODE: 'dev' }, subdominio: 'a' }),
    ).toThrow(Divergencia);
  });
  it('metadados: D1 e IA por binding, sem rotas, sem segredos', () => {
    const m = montarMetadados({
      variaveis: { ...doToml, ACESSO_ORIGEM: 'https://encanta-doces-teste.a.workers.dev' },
      compatibilityDate: '2025-10-01',
    });
    expect(m.bindings.find((b) => b.type === 'd1')).toEqual({
      type: 'd1',
      name: 'DB',
      id: ALVO.d1Id,
    });
    expect(m.bindings.find((b) => b.type === 'ai')).toBeTruthy();
    expect(JSON.stringify(m)).not.toMatch(/routes|secret_text|cfat_/);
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
    ACESSO_ORIGEM: 'https://encanta-doces-teste.conta-teste.workers.dev',
  };
  const publico = async (url) =>
    new Response(url.endsWith('/api/saude') ? 'SESSAO (TESTES)' : '{}', {
      status: url.endsWith('/api/pedidos') ? 401 : 200,
    });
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
    const f = preparar({ workerRetornado: 'encanta-doces' });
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
  it('convite grava somente o hash, limitado à empresa de teste, e devolve o link', async () => {
    const f = preparar();
    const r = await faseConvite({
      cliente: f.cliente,
      log: f.log,
      identificador: 'teste-proprietaria',
      origem: 'https://encanta-doces-teste.a.workers.dev',
      minutos: 15,
      gerar: () => ({ token: 'T'.repeat(43), id: 'id-1', agora: 1000 }),
    });
    expect(r.link).toBe(`https://encanta-doces-teste.a.workers.dev/convite#${'T'.repeat(43)}`);
    const sql = JSON.parse(f.chamadas.at(-1).corpo).sql;
    expect(sql).not.toContain('T'.repeat(43));
    expect(sql).toContain(`empresa_id = '${ALVO.empresa}'`);
    expect(f.log.linhas.join('\n')).not.toContain('T'.repeat(43));
    expect(() =>
      sqlDeConvite({ identificador: "x'; DROP", agora: 1, token: 't', id: 'i' }),
    ).toThrow(Divergencia);
    await expect(
      faseConvite({
        ...preparar({ semUsuario: true }),
        identificador: 'inexistente',
        origem: 'https://x',
        gerar: () => ({ token: 't', id: 'i', agora: 1 }),
      }),
    ).rejects.toThrow(/não gravado/);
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

describe('portões: autorização explícita, ordem das fases e simulação', () => {
  it('sem --executar não há operação remota; com --executar exige o código exato da fase', () => {
    expect(checarPortoes({ fase: 'B', executar: false })).toEqual({ executar: false });
    expect(() =>
      checarPortoes({ fase: 'B', executar: true, estado: { verificar: { concluidaEm: 'x' } } }),
    ).toThrow(/autorização explícita/);
    expect(() =>
      checarPortoes({
        fase: 'B',
        executar: true,
        autorizacao: 'AUTORIZADO-D',
        estado: { verificar: { concluidaEm: 'x' } },
      }),
    ).toThrow(Divergencia);
    expect(
      checarPortoes({
        fase: 'B',
        executar: true,
        autorizacao: 'AUTORIZADO-B',
        estado: { verificar: { concluidaEm: 'x' } },
      }).executar,
    ).toBe(true);
  });
  it('B só após verificar; C após B; D após C; convite e E após D; E não antes de 03/12 UTC', () => {
    expect(() =>
      checarPortoes({ fase: 'C', executar: true, autorizacao: 'AUTORIZADO-C', estado: {} }),
    ).toThrow(/Pré-requisito/);
    expect(() =>
      checarPortoes({
        fase: 'D',
        executar: true,
        autorizacao: 'AUTORIZADO-D',
        estado: { B: { concluidaEm: 'x' } },
      }),
    ).toThrow(/Pré-requisito/);
    expect(() =>
      checarPortoes({
        fase: 'E',
        executar: true,
        autorizacao: 'AUTORIZADO-E',
        estado: { D: { concluidaEm: 'x' } },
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
    ).rejects.toThrow(/Alvo divergente|Pré-requisito/);
    expect(f.chamadas.length).toBe(0);
    expect(lerArgumentos(['B', '--executar', '--x=1'])).toMatchObject({
      _: ['B'],
      executar: true,
      x: '1',
    });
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
