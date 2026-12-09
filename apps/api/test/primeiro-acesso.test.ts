import { afterEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/http/app';
import type { Env } from '../src/config';
import { criarBancoSemeado, type BancoTeste } from './d1';

/** Primeiro acesso por código de ativação (segredo do Worker): só emite convite comum, nunca perfil. */
const ORIGEM = 'http://localhost:5173';
const CODIGO = 'codigo-de-ativacao-com-mais-de-24-caracteres';
const T0 = 1_800_000_000_000;
const DIA = 86_400_000;
const ATE = new Date(T0 + DIA).toISOString();

let banco: BancoTeste | undefined;
afterEach(async () => {
  await banco?.fechar();
  banco = undefined;
});

async function montar(extra: Partial<Env> = {}, unica = true) {
  banco = await criarBancoSemeado();
  // Como no D1 remoto de validação: uma única proprietária ativa.
  if (unica)
    await banco.db
      .prepare(`UPDATE usuarios SET ativo = 0 WHERE perfil = 'proprietaria' AND id <> 'usr-dona'`)
      .run();
  const env: Env = {
    DB: banco.db,
    APP_ENV: 'test',
    AUTH_MODE: 'sessao',
    ACESSO_ORIGEM: ORIGEM,
    AI_PROVIDER: 'nenhum',
    CODIGO_PRIMEIRO_ACESSO: CODIGO,
    CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE: ATE,
    ...extra,
  };
  const app = criarApp(() => T0);
  const ativar = (codigo: unknown, ip = '203.0.113.1') =>
    Promise.resolve(
      app.request(
        '/api/acesso/primeiro-acesso',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: ORIGEM, 'cf-connecting-ip': ip },
          body: JSON.stringify({ codigo }),
        },
        env,
      ),
    );
  return { env, app, ativar, db: banco.db };
}

describe('primeiro acesso por código de ativação', () => {
  it('código certo emite um convite comum da única proprietária sem Passkey (só o hash no D1)', async () => {
    const { ativar, db } = await montar();
    const r = await ativar(CODIGO);
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-store');
    const j = (await r.json()) as { convite: string };
    expect(j.convite).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const c = await db
      .prepare(
        `SELECT c.perfil_na_emissao AS p, c.criado_por AS por, c.token_hash AS h FROM convites_acesso c`,
      )
      .all<{ p: string; por: string; h: string }>();
    expect(c.results).toHaveLength(1);
    expect(c.results[0]).toMatchObject({ p: 'proprietaria', por: 'primeiro-acesso' });
    expect(c.results[0]!.h).not.toBe(j.convite);
    const aud = await db
      .prepare(`SELECT COUNT(*) AS n FROM auditoria WHERE acao = 'acesso.primeiro_acesso.convite'`)
      .first<{ n: number }>();
    expect(aud!.n).toBe(1);
    expect(JSON.stringify(await db.prepare(`SELECT * FROM auditoria`).all())).not.toContain(CODIGO);
  });

  it('código errado, vazio ou de outro tipo: 403 uniforme e nada é emitido', async () => {
    const { ativar, db } = await montar();
    for (const [i, ruim] of ['errado', '', CODIGO + 'x', 123, null].entries()) {
      const r = await ativar(ruim, `203.0.113.${i + 10}`);
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ erro: 'CODIGO_INVALIDO' });
    }
    const n = await db.prepare(`SELECT COUNT(*) AS n FROM convites_acesso`).first<{ n: number }>();
    expect(n!.n).toBe(0);
  });

  it('sem segredo configurado (ou curto demais) a rota não existe para o público', async () => {
    for (const seg of ['', 'curto']) {
      const { ativar } = await montar({ CODIGO_PRIMEIRO_ACESSO: seg });
      expect((await ativar(seg)).status).toBe(404);
      await banco?.fechar();
      banco = undefined;
    }
    const { env, app } = await montar();
    delete (env as { CODIGO_PRIMEIRO_ACESSO?: string }).CODIGO_PRIMEIRO_ACESSO;
    const r = await Promise.resolve(
      app.request(
        '/api/acesso/primeiro-acesso',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: ORIGEM },
          body: JSON.stringify({ codigo: CODIGO }),
        },
        env,
      ),
    );
    expect(r.status).toBe(404);
  });

  it('com mais de uma proprietária ativa nada é emitido (alvo ambíguo)', async () => {
    const { ativar, db } = await montar({}, false);
    const r = await ativar(CODIGO);
    expect(r.status).toBe(409);
    const n = await db.prepare(`SELECT COUNT(*) AS n FROM convites_acesso`).first<{ n: number }>();
    expect(n!.n).toBe(0);
  });

  it('depois que a proprietária tem uma Passkey ativa, o código deixa de valer', async () => {
    const { ativar, db } = await montar();
    const dona = await db
      .prepare(`SELECT id FROM usuarios WHERE perfil = 'proprietaria' AND ativo = 1`)
      .first<{ id: string }>();
    await db
      .prepare(
        `INSERT INTO credenciais_acesso (id, usuario_id, credential_id, chave_publica, contador, nome, criada_em)
         VALUES ('k1', ?, 'cred-1', 'AAAA', 0, 'Aparelho', ?)`,
      )
      .bind(dona!.id, T0)
      .run();
    const r = await ativar(CODIGO);
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ erro: 'PRIMEIRO_ACESSO_ENCERRADO' });
  });

  it('limita tentativas por origem e nunca concede perfil a outra pessoa', async () => {
    const { ativar, db } = await montar();
    for (let i = 0; i < 5; i++) expect((await ativar('errado')).status).toBe(403);
    expect((await ativar(CODIGO)).status).toBe(429);
    // Outra origem acerta, e o convite continua sendo da proprietária (não de outro perfil).
    const r = await ativar(CODIGO, '198.51.100.9');
    expect(r.status).toBe(200);
    const p = await db
      .prepare(
        `SELECT u.perfil AS perfil FROM convites_acesso c JOIN usuarios u ON u.id = c.usuario_id`,
      )
      .all<{ perfil: string }>();
    expect(p.results.every((x) => x.perfil === 'proprietaria')).toBe(true);
  });

  // Um mundo por caso (cada um monta o banco inteiro): sob carga do CI, juntar tudo num teste estourava 30 s.
  it.each([
    ['ausente', undefined],
    ['vazio', ''],
    ['inválido', 'amanhã'],
    ['vencido', new Date(T0 - 1000).toISOString()],
    ['a mais de 7 dias', new Date(T0 + 8 * DIA).toISOString()],
  ] as [string, string | undefined][])(
    'prazo obrigatório: %s = rota desativada (404)',
    async (_nome, ate) => {
      const { ativar } = await montar({ CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE: ate as string });
      expect((await ativar(CODIGO)).status).toBe(404);
    },
  );

  it('prazo obrigatório: exatamente 7 dias à frente é aceito', async () => {
    const { ativar } = await montar({
      CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE: new Date(T0 + 7 * DIA).toISOString(),
    });
    expect((await ativar(CODIGO)).status).toBe(200);
  });

  it('código fraco (poucos caracteres distintos) é tratado como não configurado', async () => {
    const { ativar } = await montar({ CODIGO_PRIMEIRO_ACESSO: 'a'.repeat(40) });
    expect((await ativar('a'.repeat(40))).status).toBe(404);
  });

  it('pedidos simultâneos: no máximo UM convite de primeiro acesso fica válido', async () => {
    const { ativar, db } = await montar();
    const rs = await Promise.all(
      Array.from({ length: 8 }, (_, i) => ativar(CODIGO, `203.0.113.${100 + i}`)),
    );
    expect(rs.every((r) => r.status === 200)).toBe(true);
    const abertos = await db
      .prepare(
        `SELECT COUNT(*) AS n FROM convites_acesso
          WHERE criado_por = 'primeiro-acesso' AND usado_em IS NULL AND revogado_em IS NULL`,
      )
      .first<{ n: number }>();
    expect(abertos!.n).toBe(1);
  });

  it('revogar a Passkey NÃO reabre o primeiro acesso; convite de primeiro acesso já usado também encerra', async () => {
    const { ativar, db } = await montar();
    const dona = await db
      .prepare(`SELECT id FROM usuarios WHERE perfil = 'proprietaria' AND ativo = 1`)
      .first<{ id: string }>();
    await db
      .prepare(
        `INSERT INTO credenciais_acesso (id, usuario_id, credential_id, chave_publica, contador, nome, criada_em, revogada_em)
         VALUES ('k2', ?, 'cred-2', 'AAAA', 0, 'Aparelho', ?, ?)`,
      )
      .bind(dona!.id, T0 - 1000, T0 - 500)
      .run();
    expect((await ativar(CODIGO)).status).toBe(409);
    await db.prepare(`DELETE FROM credenciais_acesso`).run();
    // Mesmo sem nenhuma credencial na tabela: um convite de primeiro acesso já consumido encerra.
    expect((await ativar(CODIGO, '203.0.113.50')).status).toBe(200);
    await db
      .prepare(`UPDATE convites_acesso SET usado_em = ? WHERE criado_por = 'primeiro-acesso'`)
      .bind(T0)
      .run();
    expect((await ativar(CODIGO, '203.0.113.51')).status).toBe(409);
  });

  it('a resposta só traz o convite (sem dado da empresa, perfil ou identificador)', async () => {
    const { ativar } = await montar();
    const j = (await (await ativar(CODIGO)).json()) as Record<string, unknown>;
    expect(Object.keys(j).sort()).toEqual(['convite', 'expira_em']);
  });
});
