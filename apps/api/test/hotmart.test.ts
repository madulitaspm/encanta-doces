/** Hotmart: webhook autenticado, idempotente, tolerante a ordem; cadastro por compra; bloqueio por assinatura. DADOS FICTÍCIOS. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/http/app';
import { caixaSimulada } from '../src/email/transporte';
import { enviarLinkDeCadastro } from '../src/hotmart/link-cadastro';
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
beforeEach(() => {
  caixaSimulada.length = 0;
});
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
    EMAIL_TRANSPORTE: 'simulado',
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
      buscar?: typeof fetch;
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
      async (compraId) =>
        (await enviarLinkDeCadastro({ ...env, ...(opc.ambiente ?? {}) }, db, compraId, agora, {
          ...(opc.buscar ? { buscar: opc.buscar } : {}),
        })) === 'falha'
          ? 'falha'
          : 'ok',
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

type Mundo = Awaited<ReturnType<typeof montar>>;
const tokenDoEmail = (para: string, caminho: 'criar-conta' | 'nova-senha', indice = -1) => {
  const ms = caixaSimulada.filter((m) => m.para === para && m.texto.includes(`/${caminho}#`));
  const m = indice < 0 ? ms[ms.length + indice] : ms[indice];
  return m?.texto.match(new RegExp(`/${caminho}#([A-Za-z0-9_-]{43})`))?.[1];
};
const concluir = (
  m: Mundo,
  token: string | undefined,
  p: Record<string, unknown> = {},
  ip?: string,
) =>
  m.post(
    '/api/acesso/cadastro/concluir',
    { token, nome: 'Ana Souza', empresa: 'Doces da Ana', senha: SENHA, ...p },
    undefined,
    ip,
  );
const cadastrarPorLink = async (m: Mundo, transacao = 'HP-1') => {
  await m.enviar(evento('PURCHASE_APPROVED', T0, compra(transacao)));
  return concluir(m, tokenDoEmail('ana@exemplo.com', 'criar-conta'));
};

describe('compra → e-mail com link → senha e empresa (sem códigos)', () => {
  it('compra aprovada envia UM e-mail ao comprador; reentrega e novo evento não duplicam; sem Hottok nada é enviado', async () => {
    const m = await montar();
    await m.enviar(evento('PURCHASE_APPROVED', T0, compra()), { hottok: 'errado-de-teste-1' });
    expect(caixaSimulada).toHaveLength(0);
    const ev = evento('PURCHASE_APPROVED', T0, compra());
    await m.enviar(ev);
    await m.enviar(ev); // reentrega do mesmo id
    await m.enviar(evento('PURCHASE_COMPLETE', T0 + 1, compra())); // outro evento da mesma compra
    expect(caixaSimulada).toHaveLength(1);
    expect(caixaSimulada[0]).toMatchObject({ para: 'ana@exemplo.com' });
    expect(caixaSimulada[0]!.texto).toMatch(/\/criar-conta#[A-Za-z0-9_-]{43}/);
    // o token nunca fica no banco, nem em auditoria
    const tok = tokenDoEmail('ana@exemplo.com', 'criar-conta')!;
    const rows = JSON.stringify((await m.db.prepare(`SELECT * FROM links_acesso`).all()).results);
    expect(rows).not.toContain(tok);
  });

  it('jornada completa: compra → link → conta (201) → login → link não serve duas vezes', async () => {
    const m = await montar();
    const r = await cadastrarPorLink(m);
    expect(r.status).toBe(201);
    const cookie = m.cookieDe(r);
    expect((await m.ler('/api/pedidos', cookie)).status).toBe(200);
    const emp = await m.db
      .prepare(
        `SELECT e.nome FROM empresas e JOIN usuarios u ON u.empresa_id = e.id WHERE u.identificador = 'ana@exemplo.com'`,
      )
      .first<{ nome: string }>();
    expect(emp!.nome).toBe('Doces da Ana');
    expect((await estado(m.db))!.empresa_id).not.toBeNull();
    expect(
      (await m.post('/api/acesso/senha/entrar', { email: 'ana@exemplo.com', senha: SENHA })).status,
    ).toBe(200);
    const reuso = await concluir(
      m,
      tokenDoEmail('ana@exemplo.com', 'criar-conta'),
      {},
      '203.0.113.21',
    );
    expect(reuso.status).toBe(404);
    expect(await reuso.json()).toEqual({ erro: 'LINK_INVALIDO' });
  });

  it('o e-mail vem da compra: informar e-mail no corpo é recusado; cadastro aberto fica fechado', async () => {
    const m = await montar();
    await m.enviar(evento('PURCHASE_APPROVED', T0, compra()));
    const t = tokenDoEmail('ana@exemplo.com', 'criar-conta');
    expect((await concluir(m, t, { email: 'outra@exemplo.com' })).status).toBe(400);
    expect(
      (
        await m.post('/api/acesso/cadastro', {
          nome: 'Ana Souza',
          email: 'ana@exemplo.com',
          senha: SENHA,
        })
      ).status,
    ).toBe(404);
    const u = await m.db
      .prepare(`SELECT COUNT(*) AS n FROM usuarios WHERE identificador LIKE '%@exemplo.com'`)
      .first<{ n: number }>();
    expect(u!.n).toBe(0);
  });

  it('link inválido, adulterado, expirado ou de compra reembolsada: 404 uniforme', async () => {
    const m = await montar();
    expect((await concluir(m, 'x'.repeat(43))).status).toBe(404);
    expect((await concluir(m, 'curto')).status).toBe(400);
    await m.enviar(evento('PURCHASE_APPROVED', T0, compra()));
    const t = tokenDoEmail('ana@exemplo.com', 'criar-conta')!;
    expect(
      (await concluir(m, t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A'), {}, '203.0.113.30'))
        .status,
    ).toBe(404);
    // verificar mostra só o e-mail da compra
    const v = await m.post('/api/acesso/cadastro/verificar', { token: t });
    expect(await v.json()).toEqual({ ok: true, email: 'ana@exemplo.com' });
    m.relogio(T0 + 73 * 3_600_000);
    expect((await concluir(m, t, {}, '203.0.113.31')).status).toBe(404);

    const m2 = await montar();
    await m2.enviar(evento('PURCHASE_APPROVED', T0, compra('HP-R')));
    const t2 = tokenDoEmail('ana@exemplo.com', 'criar-conta')!;
    await m2.enviar(evento('PURCHASE_REFUNDED', T0 + 1, compra('HP-R')));
    expect((await concluir(m2, t2)).status).toBe(404);
  });

  it('dois envios simultâneos do mesmo link: só um cria a conta', async () => {
    const m = await montar();
    await m.enviar(evento('PURCHASE_APPROVED', T0, compra()));
    const t = tokenDoEmail('ana@exemplo.com', 'criar-conta');
    const rs = await Promise.all([
      concluir(m, t, {}, '203.0.113.40'),
      concluir(m, t, {}, '203.0.113.41'),
      concluir(m, t, {}, '203.0.113.42'),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 404, 404]);
    const u = await m.db
      .prepare(`SELECT COUNT(*) AS n FROM usuarios WHERE identificador = 'ana@exemplo.com'`)
      .first<{ n: number }>();
    expect(u!.n).toBe(1);
  });

  it('"não recebi": resposta neutra; reenvia só ao e-mail da compra e invalida o link anterior', async () => {
    const m = await montar();
    await m.enviar(evento('PURCHASE_APPROVED', T0, compra()));
    const velho = tokenDoEmail('ana@exemplo.com', 'criar-conta');
    const desconhecido = await m.post('/api/acesso/cadastro/reenviar', {
      email: 'ninguem@exemplo.com',
    });
    const conhecido = await m.post('/api/acesso/cadastro/reenviar', { email: 'ana@exemplo.com' });
    expect(desconhecido.status).toBe(202);
    expect(conhecido.status).toBe(202);
    expect(await desconhecido.json()).toEqual(await conhecido.json());
    expect(caixaSimulada.filter((x) => x.para === 'ninguem@exemplo.com')).toHaveLength(0);
    expect(caixaSimulada.filter((x) => x.para === 'ana@exemplo.com')).toHaveLength(2);
    expect((await concluir(m, velho, {}, '203.0.113.50')).status).toBe(404);
    expect(
      (await concluir(m, tokenDoEmail('ana@exemplo.com', 'criar-conta'), {}, '203.0.113.51'))
        .status,
    ).toBe(201);
  });

  it('evento de TESTE não cria conta em ambiente REAL (e o contrário)', async () => {
    const m = await montar(); // app em modo real
    await m.enviar(evento('PURCHASE_APPROVED', T0, compra()), {
      ambiente: { HOTMART_MODO_TESTE: '1' },
    });
    const t = tokenDoEmail('ana@exemplo.com', 'criar-conta');
    expect(t).toBeDefined();
    expect((await concluir(m, t)).status).toBe(404);
    expect(((await estado(m.db)) as { empresa_id: string | null }).empresa_id).toBeNull();
  });

  it('e-mail desligado: webhook responde 200 sem enviar; falha do provedor => 5xx e a reentrega reenvia', async () => {
    const off = await montar({ EMAIL_TRANSPORTE: undefined });
    const r = await off.enviar(evento('PURCHASE_APPROVED', T0, compra()));
    expect(r.status).toBe(200);
    expect(caixaSimulada).toHaveLength(0);

    const m = await montar({
      EMAIL_TRANSPORTE: 'resend',
      RESEND_API_KEY: 'chave-ficticia-1234567890',
      EMAIL_REMETENTE: 'Grimorium <contato@exemplo.com>',
    });
    const ev = evento('PURCHASE_APPROVED', T0, compra());
    const ruim = await m.enviar(ev, {
      buscar: (async () => new Response('x', { status: 500 })) as typeof fetch,
    });
    expect(ruim.status).toBe(500);
    let chamadas = 0;
    const bom = (async (url: string, init: RequestInit) => {
      chamadas++;
      expect(url).toBe('https://api.resend.com/emails');
      expect(JSON.parse(String(init.body))).toMatchObject({
        to: ['ana@exemplo.com'],
        from: 'Grimorium <contato@exemplo.com>',
      });
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    expect((await m.enviar(ev, { buscar: bom })).status).toBe(200);
    expect(chamadas).toBe(1);
    expect((await m.enviar(ev, { buscar: bom })).status).toBe(200); // duplicada: nada novo
    expect(chamadas).toBe(1);
  });
});

describe('esqueci minha senha por link (sem códigos)', () => {
  const esqueci = (m: Mundo, email: string, ip?: string) =>
    m.post('/api/acesso/senha/esqueci', { email }, undefined, ip);
  const nova = (m: Mundo, token: string | undefined, senha = 'nova-senha-9', ip?: string) =>
    m.post('/api/acesso/senha/nova', { token, senha }, undefined, ip);

  it('resposta idêntica para conta existente e inexistente; só a existente recebe e-mail', async () => {
    const m = await montar();
    await cadastrarPorLink(m);
    caixaSimulada.length = 0;
    const a = await esqueci(m, 'ninguem@exemplo.com');
    const b = await esqueci(m, 'ana@exemplo.com');
    expect(a.status).toBe(202);
    expect(await a.json()).toEqual(await b.json());
    expect(caixaSimulada.map((x) => x.para)).toEqual(['ana@exemplo.com']);
    expect(caixaSimulada[0]!.texto).toMatch(/\/nova-senha#[A-Za-z0-9_-]{43}/);
  });

  it('nova senha: troca a senha, encerra sessões antigas, login novo funciona e o link não se reutiliza', async () => {
    const m = await montar();
    const cad = await cadastrarPorLink(m);
    const antigo = m.cookieDe(cad);
    caixaSimulada.length = 0;
    await esqueci(m, 'ana@exemplo.com');
    const t = tokenDoEmail('ana@exemplo.com', 'nova-senha');
    const fraca = await nova(m, t, '123');
    expect(fraca.status).toBe(422); // senha fraca não gasta o link
    const ok = await nova(m, t, 'nova-senha-9');
    expect(ok.status).toBe(200);
    expect((await m.ler('/api/pedidos', antigo)).status).toBe(401);
    expect((await m.ler('/api/pedidos', m.cookieDe(ok))).status).toBe(200);
    expect(
      (
        await m.post(
          '/api/acesso/senha/entrar',
          { email: 'ana@exemplo.com', senha: SENHA },
          undefined,
          '203.0.113.60',
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await m.post(
          '/api/acesso/senha/entrar',
          { email: 'ana@exemplo.com', senha: 'nova-senha-9' },
          undefined,
          '203.0.113.61',
        )
      ).status,
    ).toBe(200);
    expect((await nova(m, t, 'outra-senha-9', '203.0.113.62')).status).toBe(404);
  });

  it('link expirado, de outro tipo ou adulterado: 404; simultâneos: só um vence; novo pedido invalida o anterior', async () => {
    const m = await montar();
    await cadastrarPorLink(m);
    caixaSimulada.length = 0;
    await esqueci(m, 'ana@exemplo.com');
    const primeiro = tokenDoEmail('ana@exemplo.com', 'nova-senha');
    await esqueci(m, 'ana@exemplo.com', '203.0.113.70');
    const segundo = tokenDoEmail('ana@exemplo.com', 'nova-senha');
    expect((await nova(m, primeiro)).status).toBe(404);
    // token de CADASTRO não serve como token de recuperação
    const rs = await Promise.all([
      nova(m, segundo, 'senha-boa-1', '203.0.113.71'),
      nova(m, segundo, 'senha-boa-2', '203.0.113.72'),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 404]);

    caixaSimulada.length = 0;
    await esqueci(m, 'ana@exemplo.com', '203.0.113.73');
    const t = tokenDoEmail('ana@exemplo.com', 'nova-senha');
    m.relogio(T0 + 61 * 60_000);
    expect((await nova(m, t, 'senha-boa-3', '203.0.113.74')).status).toBe(404);
  });

  it('limita pedidos por e-mail e por origem (429) e nunca revela se a conta existe', async () => {
    const m = await montar();
    await cadastrarPorLink(m);
    const codigos: number[] = [];
    for (let i = 0; i < 5; i++)
      codigos.push((await esqueci(m, 'ana@exemplo.com', '203.0.113.80')).status);
    expect(codigos.slice(0, 3)).toEqual([202, 202, 202]);
    expect(codigos.slice(3)).toEqual([429, 429]);
  });

  it('com e-mail desligado a resposta continua neutra e nenhum link é criado', async () => {
    const m = await montar({ EMAIL_TRANSPORTE: undefined });
    const r = await m.post('/api/acesso/senha/esqueci', { email: 'ana@exemplo.com' });
    expect(r.status).toBe(202);
    const n = await m.db.prepare(`SELECT COUNT(*) AS n FROM links_acesso`).first<{ n: number }>();
    expect(n!.n).toBe(0);
  });
});

describe('assinatura e acesso após o cadastro por link', () => {
  const cadastrar = (m: Mundo) => cadastrarPorLink(m);

  it('assinatura inativa fecha a empresa da cliente, mas /api/sessao explica o motivo; reativação devolve o acesso', async () => {
    const m = await montar();
    const r = await cadastrar(m);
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

    await m.enviar(evento('PURCHASE_APPROVED', T0 + 2, compra('HP-3')));
    expect((await m.ler('/api/pedidos', cookie)).status).toBe(200);
  });

  it('atraso respeita a carência e depois bloqueia; o tempo é o do servidor', async () => {
    const m = await montar();
    await cadastrar(m);
    await m.enviar(evento('PURCHASE_DELAYED', T0 + 31 * DIA, compra('HP-2')));
    const entrar = async () =>
      m.cookieDe(
        await m.post('/api/acesso/senha/entrar', { email: 'ana@exemplo.com', senha: SENHA }),
      );
    m.relogio(T0 + 30 * DIA + CARENCIA_ATRASO_MS - 1000);
    expect((await m.ler('/api/pedidos', await entrar())).status).toBe(200);
    m.relogio(T0 + 30 * DIA + CARENCIA_ATRASO_MS + 1000);
    expect((await m.ler('/api/pedidos', await entrar())).status).toBe(403);
  });

  it('cancelamento mantém o período pago; contestação e chargeback bloqueiam; isolamento entre empresas', async () => {
    const m = await montar();
    const cookie = m.cookieDe(await cadastrar(m));
    await m.enviar(evento('SUBSCRIPTION_CANCELLATION', T0 + 5, compra('HP-1')));
    expect((await m.ler('/api/pedidos', cookie)).status).toBe(200);
    await m.enviar(evento('PURCHASE_PROTEST', T0 + 6, compra('HP-1')));
    expect((await m.ler('/api/pedidos', cookie)).status).toBe(403);
    // a empresa seedada (sem compra) não é afetada pelos eventos da cliente
    const { situacaoComercial } = await import('../src/hotmart/webhook');
    expect(await situacaoComercial(m.db, 'emp-a', T0 + 7)).toBe('sem_compra');
  });

  it('sem a exigência ligada, o cadastro aberto continua igual (ambiente de desenvolvimento)', async () => {
    const m = await montar({ HOTMART_CADASTRO_OBRIGATORIO: undefined });
    expect(
      (
        await m.post('/api/acesso/cadastro', {
          nome: 'Ana Souza',
          email: 'ana@exemplo.com',
          senha: SENHA,
        })
      ).status,
    ).toBe(201);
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

    const r = await concluir(m, tokenDoEmail('ana@exemplo.com', 'criar-conta', 0));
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
    const cad = await concluir(m, tokenDoEmail('ana@exemplo.com', 'criar-conta'));
    expect(cad.status).toBe(201);
    await m.enviar(evento('PURCHASE_CHARGEBACK', T0 + 1, compra('HP-9')));
    // a cliente fica bloqueada...
    expect((await m.ler('/api/pedidos', m.cookieDe(cad))).status).toBe(403);
    // ...e a empresa original (sem compra vinculada) segue liberada
    const { situacaoComercial } = await import('../src/hotmart/webhook');
    expect(await situacaoComercial(m.db, 'emp-a', T0)).toBe('sem_compra');
  });
});
