/** Hotmart: webhook autenticado, idempotente, tolerante a ordem; cadastro por compra; bloqueio por assinatura. DADOS FICTÍCIOS. */
import { afterEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/http/app';
import type { Env } from '../src/config';
import {
  CAMINHO_WEBHOOK_HOTMART,
  CARENCIA_ATRASO_MS,
  resumoComercial,
  tratarWebhookHotmart,
} from '../src/hotmart/webhook';
import { criarBancoSemeado, type BancoTeste } from './d1';

const ORIGEM = 'https://encanta.exemplo.workers.dev';
const HOTTOK = 'hottok-ficticio-de-teste-123';
const T0 = 1_800_000_000_000;
const DIA = 86_400_000;
const SENHA = 'abc123xyz';
const URL_ = `https://exemplo.test${CAMINHO_WEBHOOK_HOTMART}`;

let banco: BancoTeste | undefined;
afterEach(async () => {
  await banco?.fechar();
  banco = undefined;
});

async function montar(extra: Partial<Env> = {}) {
  banco = await criarBancoSemeado();
  const db = banco.db;
  const hot = { DB: db, HOTMART_WEBHOOK_ATIVO: '1', HOTMART_HOTTOK: HOTTOK };
  const env: Env = {
    DB: db,
    APP_ENV: 'test',
    AUTH_MODE: 'sessao',
    ACESSO_ORIGEM: ORIGEM,
    AI_PROVIDER: 'nenhum',
    HOTMART_CADASTRO_OBRIGATORIO: '1',
    ...extra,
  };
  let agora = T0;
  const app = criarApp(() => agora);
  const enviar = (
    corpo: unknown,
    opc: {
      hottok?: string | null;
      ambiente?: Record<string, unknown>;
      metodo?: string;
      ip?: string;
    } = {},
  ) =>
    tratarWebhookHotmart(
      new Request(URL_, {
        method: opc.metodo ?? 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': opc.ip ?? '198.51.100.1',
          ...(opc.hottok === null ? {} : { 'x-hotmart-hottok': opc.hottok ?? HOTTOK }),
        },
        ...((opc.metodo ?? 'POST') === 'POST' ? { body: JSON.stringify(corpo) } : {}),
      }),
      { ...hot, ...(opc.ambiente ?? {}) },
      agora,
    );
  const post = (caminho: string, corpo: unknown, cookie?: string, ip = '203.0.113.7') =>
    Promise.resolve(
      app.request(
        caminho,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: ORIGEM,
            'cf-connecting-ip': ip,
            ...(cookie ? { cookie } : {}),
          },
          body: JSON.stringify(corpo),
        },
        env,
      ),
    );
  const ler = (caminho: string, cookie: string) =>
    Promise.resolve(app.request(caminho, { headers: { cookie } }, env));
  const cookieDe = (r: Response) => (r.headers.get('set-cookie') ?? '').split(';')[0]!;
  return {
    db,
    enviar,
    post,
    ler,
    cookieDe,
    relogio: (t: number) => {
      agora = t;
    },
  };
}

let seq = 0;
const evento = (
  nome: string,
  quando: number,
  dados: Record<string, unknown>,
  id = `ev-${++seq}`,
) => ({ id, creation_date: quando, event: nome, version: '2.0.0', data: dados });
const compra = (transacao = 'HP-1', extra: Record<string, unknown> = {}) => ({
  product: { id: 777, name: 'Grimorium' },
  buyer: { email: 'Ana@Exemplo.com', name: 'Ana Souza' },
  purchase: {
    transaction: transacao,
    price: { value: 49.9, currency_value: 'BRL' },
    recurrence_number: 1,
    date_next_charge: T0 + 30 * DIA,
    ...extra,
  },
  subscription: { subscriber: { code: 'SUB-1' }, status: 'ACTIVE' },
});
const estado = async (db: D1Database) =>
  db
    .prepare(`SELECT estado, acesso_ate, empresa_id FROM hotmart_compras WHERE transacao = 'HP-1'`)
    .first<{ estado: string; acesso_ate: number | null; empresa_id: string | null }>();

describe('webhook: autenticidade e exposição', () => {
  it('desligado por padrão: 404; ligado sem segredo: 503; só POST', async () => {
    const m = await montar();
    expect(
      (
        await m.enviar(evento('PURCHASE_APPROVED', T0, compra()), {
          ambiente: { HOTMART_WEBHOOK_ATIVO: '0' },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await m.enviar(evento('PURCHASE_APPROVED', T0, compra()), {
          ambiente: { HOTMART_HOTTOK: undefined },
        })
      ).status,
    ).toBe(503);
    expect((await m.enviar(null, { metodo: 'GET' })).status).toBe(405);
  });

  it('Hottok ausente ou errado: 401 e nada é gravado; limita falhas repetidas (429)', async () => {
    const m = await montar();
    expect(
      (await m.enviar(evento('PURCHASE_APPROVED', T0, compra()), { hottok: null })).status,
    ).toBe(401);
    expect(
      (await m.enviar(evento('PURCHASE_APPROVED', T0, compra()), { hottok: 'errado' })).status,
    ).toBe(401);
    expect(
      (await m.db.prepare(`SELECT COUNT(*) AS n FROM hotmart_eventos`).first<{ n: number }>())!.n,
    ).toBe(0);
    let ultimo = 401;
    for (let i = 0; i < 25; i++)
      ultimo = (
        await m.enviar(evento('PURCHASE_APPROVED', T0, compra()), {
          hottok: 'x',
          ip: '198.51.100.99',
        })
      ).status;
    expect(ultimo).toBe(429);
  });

  it('corpo inválido: 400; Hottok correto e evento válido: 200', async () => {
    const m = await montar();
    expect((await m.enviar({ qualquer: 1 })).status).toBe(400);
    expect((await m.enviar(evento('PURCHASE_APPROVED', T0, compra()))).status).toBe(200);
  });
});

describe('webhook: ciclo de vida da compra', () => {
  it('aprovação libera; atraso mantém na carência; nova aprovação reativa; cancelamento mantém o período pago; reembolso bloqueia', async () => {
    const m = await montar();
    await m.enviar(evento('PURCHASE_APPROVED', T0, compra()));
    expect(await estado(m.db)).toMatchObject({ estado: 'ativa', acesso_ate: T0 + 30 * DIA });

    await m.enviar(evento('PURCHASE_DELAYED', T0 + 31 * DIA, compra('HP-2')));
    expect((await estado(m.db))!.estado).toBe('atrasada');

    await m.enviar(
      evento(
        'PURCHASE_APPROVED',
        T0 + 32 * DIA,
        compra('HP-3', { date_next_charge: T0 + 60 * DIA }),
      ),
    );
    expect(await estado(m.db)).toMatchObject({ estado: 'ativa', acesso_ate: T0 + 60 * DIA });

    await m.enviar(
      evento('SUBSCRIPTION_CANCELLATION', T0 + 40 * DIA, {
        subscriber: { code: 'SUB-1', email: 'ana@exemplo.com' },
        product: { id: 777 },
        date_next_charge: T0 + 60 * DIA,
      }),
    );
    expect(await estado(m.db)).toMatchObject({ estado: 'cancelada', acesso_ate: T0 + 60 * DIA });

    await m.enviar(evento('PURCHASE_REFUNDED', T0 + 41 * DIA, compra('HP-4')));
    expect(await estado(m.db)).toMatchObject({ estado: 'reembolsada', acesso_ate: null });
  });

  it('contestação suspende; chargeback bloqueia; reativação por nova aprovação', async () => {
    const m = await montar();
    await m.enviar(evento('PURCHASE_APPROVED', T0, compra()));
    await m.enviar(evento('PURCHASE_PROTEST', T0 + DIA, compra('HP-2')));
    expect((await estado(m.db))!.estado).toBe('contestada');
    await m.enviar(evento('PURCHASE_CHARGEBACK', T0 + 2 * DIA, compra('HP-2')));
    expect((await estado(m.db))!.estado).toBe('reembolsada');
    await m.enviar(evento('PURCHASE_APPROVED', T0 + 3 * DIA, compra('HP-5')));
    expect((await estado(m.db))!.estado).toBe('ativa');
  });

  it('troca da data de cobrança só ajusta o fim do período', async () => {
    const m = await montar();
    await m.enviar(evento('PURCHASE_APPROVED', T0, compra()));
    await m.enviar(
      evento('UPDATE_SUBSCRIPTION_CHARGE_DATE', T0 + DIA, {
        subscriber: { code: 'SUB-1', email: 'ana@exemplo.com' },
        subscription: { date_next_charge: T0 + 45 * DIA },
      }),
    );
    expect(await estado(m.db)).toMatchObject({ estado: 'ativa', acesso_ate: T0 + 45 * DIA });
  });

  it('reentrega do mesmo id não reaplica (idempotente)', async () => {
    const m = await montar();
    const e = evento('PURCHASE_APPROVED', T0, compra(), 'ev-fixo');
    expect((await m.enviar(e)).status).toBe(200);
    expect((await m.enviar(e)).status).toBe(200);
    const n = await m.db
      .prepare(`SELECT COUNT(*) AS n FROM hotmart_eventos`)
      .first<{ n: number }>();
    const c = await m.db
      .prepare(`SELECT COUNT(*) AS n FROM hotmart_compras`)
      .first<{ n: number }>();
    expect([n!.n, c!.n]).toEqual([1, 1]);
  });

  it('evento fora de ordem não desfaz o estado mais novo e fica registrado', async () => {
    const m = await montar();
    await m.enviar(evento('PURCHASE_APPROVED', T0, compra()));
    await m.enviar(evento('PURCHASE_REFUNDED', T0 + 5 * DIA, compra('HP-9')));
    const velho = evento('PURCHASE_APPROVED', T0 + 2 * DIA, compra('HP-8'), 'ev-velho');
    expect((await m.enviar(velho)).status).toBe(200);
    expect((await estado(m.db))!.estado).toBe('reembolsada');
    const r = await m.db
      .prepare(`SELECT resultado FROM hotmart_eventos WHERE id = 'ev-velho'`)
      .first<{ resultado: string }>();
    expect(r!.resultado).toBe('fora_de_ordem');
  });

  it('reembolso de compra nunca vista não cria acesso; produto diferente é ignorado', async () => {
    const m = await montar();
    await m.enviar(evento('PURCHASE_REFUNDED', T0, compra('HP-X')));
    expect(
      (await m.db.prepare(`SELECT COUNT(*) AS n FROM hotmart_compras`).first<{ n: number }>())!.n,
    ).toBe(0);
    await m.enviar(evento('PURCHASE_APPROVED', T0 + 1, compra('HP-Y')), {
      ambiente: { HOTMART_PRODUTO_ID: '999' },
    });
    expect(
      (await m.db.prepare(`SELECT COUNT(*) AS n FROM hotmart_compras`).first<{ n: number }>())!.n,
    ).toBe(0);
  });
});

describe('cadastro exige compra válida', () => {
  const cadastrar = (
    m: Awaited<ReturnType<typeof montar>>,
    p: Record<string, unknown>,
    ip?: string,
  ) =>
    m.post(
      '/api/acesso/cadastro',
      { nome: 'Ana Souza', email: 'ana@exemplo.com', senha: SENHA, ...p },
      undefined,
      ip,
    );

  it('sem compra, com outro e-mail ou sem aprovação: 404 uniforme e nenhuma conta criada', async () => {
    const m = await montar();
    expect((await cadastrar(m, {})).status).toBe(404);
    await m.enviar(evento('PURCHASE_APPROVED', T0, compra()));
    expect(
      (await cadastrar(m, { compra: 'HP-1', email: 'outra@exemplo.com' }, '203.0.113.8')).status,
    ).toBe(404);
    expect((await cadastrar(m, { compra: 'HP-INEXISTENTE' }, '203.0.113.9')).status).toBe(404);
    const u = await m.db
      .prepare(`SELECT COUNT(*) AS n FROM usuarios WHERE identificador LIKE '%@exemplo.com'`)
      .first<{ n: number }>();
    expect(u!.n).toBe(0);
  });

  it('compra reembolsada não serve; compra válida cria a empresa e só pode ser usada uma vez', async () => {
    const m = await montar();
    await m.enviar(
      evento('PURCHASE_APPROVED', T0, compra('HP-R', { date_next_charge: T0 + 30 * DIA })),
    );
    await m.enviar(evento('PURCHASE_REFUNDED', T0 + 1, compra('HP-R')));
    expect((await cadastrar(m, { compra: 'HP-R' })).status).toBe(404);

    await m.enviar(
      evento('PURCHASE_APPROVED', T0, {
        ...compra('HP-1'),
        subscription: { subscriber: { code: 'SUB-2' } },
      }),
    );
    const ok = await cadastrar(m, { compra: 'HP-1' }, '203.0.113.10');
    expect(ok.status).toBe(201);
    expect((await estado(m.db))!.empresa_id).not.toBeNull();
    const reuso = await m.post(
      '/api/acesso/cadastro',
      { nome: 'Outra Pessoa', email: 'ana@exemplo.com', senha: SENHA, compra: 'HP-1' },
      undefined,
      '203.0.113.11',
    );
    expect([404, 409]).toContain(reuso.status);
  });

  it('assinatura inativa fecha a empresa da cliente, mas /api/sessao explica o motivo; Encanta Doces não é afetada', async () => {
    const m = await montar();
    await m.enviar(evento('PURCHASE_APPROVED', T0, compra()));
    const r = await cadastrar(m, { compra: 'HP-1' });
    expect(r.status).toBe(201);
    const cookie = m.cookieDe(r);
    expect((await m.ler('/api/pedidos', cookie)).status).toBe(200);
    expect(
      ((await (await m.ler('/api/sessao', cookie)).json()) as { assinatura: string }).assinatura,
    ).toBe('liberado');

    await m.enviar(evento('PURCHASE_REFUNDED', T0 + 1, compra('HP-2')));
    const bloqueada = await m.ler('/api/pedidos', cookie);
    expect(bloqueada.status).toBe(403);
    expect(await bloqueada.json()).toMatchObject({ erro: 'ASSINATURA_INATIVA' });
    const sessao = await m.ler('/api/sessao', cookie);
    expect(sessao.status).toBe(200);
    expect(((await sessao.json()) as { assinatura: string }).assinatura).toBe('bloqueado');

    // reativação devolve o acesso sem tocar nos dados
    await m.enviar(evento('PURCHASE_APPROVED', T0 + 2, compra('HP-3')));
    expect((await m.ler('/api/pedidos', cookie)).status).toBe(200);

    // empresa sem compra vinculada (a Encanta Doces): sem efeito
    const entra = await m.post('/api/acesso/senha/entrar', {
      email: 'ana@exemplo.com',
      senha: SENHA,
    });
    expect(entra.status).toBe(200);
  });

  it('atraso respeita a carência e depois bloqueia; o tempo é o do servidor', async () => {
    const m = await montar();
    await m.enviar(evento('PURCHASE_APPROVED', T0, compra()));
    const cookie = m.cookieDe(await cadastrar(m, { compra: 'HP-1' }));
    await m.enviar(evento('PURCHASE_DELAYED', T0 + 31 * DIA, compra('HP-2')));
    void cookie;
    // O relógio anda ~35 dias: a sessão antiga expira, então entra de novo (login não depende da assinatura).
    const entrar = async () =>
      m.cookieDe(
        await m.post('/api/acesso/senha/entrar', { email: 'ana@exemplo.com', senha: SENHA }),
      );
    m.relogio(T0 + 30 * DIA + CARENCIA_ATRASO_MS - 1000);
    expect((await m.ler('/api/pedidos', await entrar())).status).toBe(200);
    m.relogio(T0 + 30 * DIA + CARENCIA_ATRASO_MS + 1000);
    expect((await m.ler('/api/pedidos', await entrar())).status).toBe(403);
  });

  it('sem a exigência ligada, o cadastro aberto continua igual', async () => {
    const m = await montar({ HOTMART_CADASTRO_OBRIGATORIO: undefined });
    expect((await cadastrar(m, {})).status).toBe(201);
  });
});

describe('painel comercial', () => {
  it('separa teste de real e mascara e-mails; só a Fundadora acessa a rota', async () => {
    const m = await montar();
    await m.enviar(evento('PURCHASE_APPROVED', T0, compra('HP-REAL')));
    await m.enviar(
      evento('PURCHASE_APPROVED', T0, {
        ...compra('HP-TESTE'),
        subscription: { subscriber: { code: 'SUB-T' } },
      }),
      {
        ambiente: { HOTMART_MODO_TESTE: '1' },
      },
    );
    const real = await resumoComercial(m.db, false, T0 + 1);
    const teste = await resumoComercial(m.db, true, T0 + 1);
    expect(real.clientes_ativas).toBe(1);
    expect(teste.clientes_ativas).toBe(1);
    expect(real.receita_recorrente_mensal_centavos).toBe(4990);
    expect(JSON.stringify(real)).not.toContain('ana@exemplo.com');
    expect(real.eventos_recentes.every((e) => !e.teste)).toBe(true);
    expect(teste.eventos_recentes.every((e) => e.teste)).toBe(true);

    const r = await m.post('/api/acesso/cadastro', {
      nome: 'Ana Souza',
      email: 'ana@exemplo.com',
      senha: SENHA,
      compra: 'HP-REAL',
    });
    expect(r.status).toBe(201);
    expect([403, 404]).toContain(
      (await m.ler('/api/administracao/comercial', m.cookieDe(r))).status,
    );
  });
});

describe('versão publicada e Fundadora', () => {
  it('/api/saude identifica o commit publicado (12 caracteres, sem segredo) e some sem APP_COMMIT', async () => {
    const m = await montar({ APP_COMMIT: 'a'.repeat(40) });
    const r = await Promise.resolve(
      criarApp(() => T0).request('/api/saude', {}, {
        DB: m.db,
        APP_ENV: 'test',
        AUTH_MODE: 'sessao',
        ACESSO_ORIGEM: ORIGEM,
        AI_PROVIDER: 'nenhum',
        APP_COMMIT: 'a'.repeat(40),
      } as Env),
    );
    expect(await r.json()).toMatchObject({ status: 'ok', versao: 'a'.repeat(12) });
    const sem = await Promise.resolve(
      criarApp(() => T0).request('/api/saude', {}, {
        DB: m.db,
        APP_ENV: 'test',
        AUTH_MODE: 'sessao',
        ACESSO_ORIGEM: ORIGEM,
        AI_PROVIDER: 'nenhum',
        APP_COMMIT: 'não-é-sha',
      } as Env),
    );
    expect(await sem.json()).not.toHaveProperty('versao');
  });

  it('assinatura nunca afeta a Fundadora/empresa sem compra: reembolso de outra empresa não bloqueia a dona', async () => {
    const m = await montar();
    await m.enviar(evento('PURCHASE_APPROVED', T0, compra()));
    const cad = await m.post('/api/acesso/cadastro', {
      nome: 'Ana Souza',
      email: 'ana@exemplo.com',
      senha: SENHA,
      compra: 'HP-1',
    });
    expect(cad.status).toBe(201);
    await m.enviar(evento('PURCHASE_CHARGEBACK', T0 + 1, compra('HP-9')));
    // a cliente fica bloqueada...
    expect((await m.ler('/api/pedidos', m.cookieDe(cad))).status).toBe(403);
    // ...e a empresa original (sem compra vinculada) segue liberada
    const { situacaoComercial } = await import('../src/hotmart/webhook');
    expect(await situacaoComercial(m.db, 'emp-a', T0)).toBe('sem_compra');
  });
});
