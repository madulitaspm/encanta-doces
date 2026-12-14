import { afterEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/http/app';
import type { Env } from '../src/config';
import { criarBancoSemeado, type BancoTeste } from './d1';

const ORIGEM = 'https://encanta.exemplo.workers.dev';
const CODIGO = 'codigo-da-fundadora-com-mais-de-24-caracteres-9X';
const T0 = 1_800_000_000_000;
const SENHA = 'abc123xyz';

let banco: BancoTeste | undefined;
afterEach(async () => {
  await banco?.fechar();
  banco = undefined;
});

async function montar(codigo: string | null = CODIGO, extra: Partial<Env> = {}) {
  banco = await criarBancoSemeado();
  const env: Env = {
    DB: banco.db,
    APP_ENV: 'test',
    AUTH_MODE: 'sessao',
    ACESSO_ORIGEM: ORIGEM,
    AI_PROVIDER: 'nenhum',
    ...(codigo ? { CODIGO_FUNDADORA: codigo } : {}),
    ...extra,
  };
  const app = criarApp(() => T0);
  const req = (caminho: string, corpo?: unknown, cookie?: string, ip = '203.0.113.7') =>
    Promise.resolve(
      app.request(
        caminho,
        {
          method: corpo === undefined ? 'GET' : 'POST',
          headers: {
            'content-type': 'application/json',
            origin: ORIGEM,
            'cf-connecting-ip': ip,
            ...(cookie ? { cookie } : {}),
          },
          ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
        },
        env,
      ),
    );
  const conta = async (email: string, ip?: string) => {
    const r = await req(
      '/api/acesso/cadastro',
      { nome: 'Ana Souza', email, senha: SENHA },
      undefined,
      ip,
    );
    return (r.headers.get('set-cookie') ?? '').split(';')[0]!;
  };
  return { env, req, conta, db: banco.db };
}

describe('Fundadora: designação única, só no servidor, pelo id da conta', () => {
  it('conta comum não é Fundadora e recebe o tema padrão', async () => {
    const m = await montar();
    const ck = await m.conta('ana@exemplo.com');
    const s = (await (await m.req('/api/sessao', undefined, ck)).json()) as {
      fundadora: boolean;
      tema: string;
    };
    expect(s).toMatchObject({ fundadora: false, tema: 'grimorium' });
  });

  it('código certo designa a conta autenticada e audita; o tema da empresa dela NÃO muda sozinho', async () => {
    const m = await montar();
    const ck = await m.conta('maria@exemplo.com');
    const r = await m.req('/api/fundadora/reivindicar', { codigo: CODIGO }, ck);
    expect(r.status).toBe(201);
    const s = (await (await m.req('/api/sessao', undefined, ck)).json()) as {
      fundadora: boolean;
      tema: string;
    };
    expect(s).toMatchObject({ fundadora: true, tema: 'grimorium' });
    const aud = await m.db
      .prepare(`SELECT COUNT(*) AS n FROM auditoria WHERE acao = 'fundadora.designada'`)
      .first<{ n: number }>();
    expect(aud!.n).toBe(1);
  });

  it('código errado é recusado e ninguém vira Fundadora', async () => {
    const m = await montar();
    const ck = await m.conta('maria@exemplo.com');
    const r = await m.req(
      '/api/fundadora/reivindicar',
      { codigo: 'errado-errado-errado-errado-1' },
      ck,
    );
    expect(r.status).toBe(403);
    const n = await m.db.prepare(`SELECT COUNT(*) AS n FROM fundadora`).first<{ n: number }>();
    expect(n!.n).toBe(0);
  });

  it('só existe UMA Fundadora: a segunda tentativa com o código certo falha', async () => {
    const m = await montar();
    const a = await m.conta('maria@exemplo.com');
    const b = await m.conta('outra@exemplo.com', '203.0.113.9');
    expect((await m.req('/api/fundadora/reivindicar', { codigo: CODIGO }, a)).status).toBe(201);
    const r = await m.req('/api/fundadora/reivindicar', { codigo: CODIGO }, b);
    expect(r.status).toBe(409);
    const s = (await (await m.req('/api/sessao', undefined, b)).json()) as { fundadora: boolean };
    expect(s.fundadora).toBe(false);
  });

  it('sem sessão a rota exige autenticação; sem o segredo configurado ela não existe', async () => {
    const m = await montar();
    expect((await m.req('/api/fundadora/reivindicar', { codigo: CODIGO })).status).toBe(401);
    const sem = await montar(null);
    const ck = await sem.conta('maria@exemplo.com');
    expect((await sem.req('/api/fundadora/reivindicar', { codigo: CODIGO }, ck)).status).toBe(404);
  });

  it('segredo fraco (curto) desativa a rota', async () => {
    const m = await montar('curto');
    const ck = await m.conta('maria@exemplo.com');
    expect((await m.req('/api/fundadora/reivindicar', { codigo: 'curto' }, ck)).status).toBe(404);
  });

  it('o e-mail digitado nunca concede o papel', async () => {
    const m = await montar();
    const ck = await m.conta('fundadora@exemplo.com');
    const s = (await (await m.req('/api/sessao', undefined, ck)).json()) as { fundadora: boolean };
    expect(s.fundadora).toBe(false);
  });

  it('tentativas repetidas com código errado são limitadas', async () => {
    const m = await montar();
    const ck = await m.conta('maria@exemplo.com');
    let ultimo = 0;
    for (let i = 0; i < 7; i++)
      ultimo = (
        await m.req(
          '/api/fundadora/reivindicar',
          { codigo: `x-${i}-xxxxxxxxxxxxxxxxxxxxxxxxx` },
          ck,
        )
      ).status;
    expect(ultimo).toBe(429);
  });
});
