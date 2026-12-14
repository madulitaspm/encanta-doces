import { afterEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/http/app';
import type { Env } from '../src/config';
import { criarBancoSemeado, type BancoTeste } from './d1';

const ORIGEM = 'https://encanta.exemplo.workers.dev';
const T0 = 1_800_000_000_000;
const SENHA = 'abc123xyz';
const NOVA = 'nova-senha-forte-77';
const CONFERIDO = { verificacao: 'contato_conhecido', observacao: 'conferido por telefone' };

let banco: BancoTeste | undefined;
afterEach(async () => {
  await banco?.fechar();
  banco = undefined;
});

async function montar() {
  banco = await criarBancoSemeado();
  const db = banco.db;
  const env: Env = {
    DB: db,
    APP_ENV: 'test',
    AUTH_MODE: 'sessao',
    ACESSO_ORIGEM: ORIGEM,
    AI_PROVIDER: 'nenhum',
  };
  let agora = T0;
  let ip = 10;
  const app = criarApp(() => agora);
  const req = (caminho: string, corpo?: unknown, cookie?: string) =>
    Promise.resolve(
      app.request(
        caminho,
        {
          method: corpo === undefined ? 'GET' : 'POST',
          headers: {
            'content-type': 'application/json',
            origin: ORIGEM,
            'cf-connecting-ip': `198.51.100.${ip++}`,
            ...(cookie ? { cookie } : {}),
          },
          ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
        },
        env,
      ),
    );
  const conta = async (email: string) => {
    const r = await req('/api/acesso/cadastro', { nome: 'Pessoa Teste', email, senha: SENHA });
    return (r.headers.get('set-cookie') ?? '').split(';')[0]!;
  };
  const idDe = async (email: string) =>
    (
      await db
        .prepare(`SELECT id FROM usuarios WHERE identificador = ?`)
        .bind(email)
        .first<{ id: string }>()
    )?.id as string;
  return {
    req,
    conta,
    idDe,
    db,
    avancar: (ms: number) => (agora += ms),
    entrar: (email: string, senha: string) => req('/api/acesso/senha/entrar', { email, senha }),
  };
}

describe('redefinição de senha de uma cliente comum (sem painel e sem e-mail)', () => {
  it('pedido → código → nova senha → login; antiga bloqueada; dados e permissões preservados', async () => {
    const m = await montar();
    const cliente = await m.conta('cliente@exemplo.com');
    const fund = await m.conta('fundadora@exemplo.com');
    await m.db
      .prepare(`INSERT INTO fundadora (usuario_id, designada_em) VALUES (?, 0)`)
      .bind(await m.idDe('fundadora@exemplo.com'))
      .run();
    const antes = await m.db
      .prepare(
        `SELECT empresa_id, perfil, ativo FROM usuarios WHERE identificador = 'cliente@exemplo.com'`,
      )
      .first<{ empresa_id: string; perfil: string; ativo: number }>();

    // 1. A cliente pede; a resposta é a mesma para conta existente e inexistente.
    const a = await m.req('/api/acesso/senha/solicitar', { email: 'cliente@exemplo.com' });
    const b = await m.req('/api/acesso/senha/solicitar', { email: 'ninguem@exemplo.com' });
    expect(a.status).toBe(200);
    expect(await a.text()).toBe(await b.text());
    expect(
      (await m.db.prepare(`SELECT COUNT(*) AS n FROM pedidos_redefinicao`).first<{ n: number }>())
        ?.n,
    ).toBe(1);

    // 2. A Fundadora vê o pedido (sem e-mail), confere a identidade e emite o código.
    const met = (await (await m.req('/api/administracao/metricas', undefined, fund)).json()) as {
      usuarios: { id: string; pedido_redefinicao_em: number | null }[];
    };
    const alvo = await m.idDe('cliente@exemplo.com');
    expect(met.usuarios.find((u) => u.id === alvo)?.pedido_redefinicao_em).toBe(T0);
    expect(JSON.stringify(met)).not.toContain('cliente@exemplo.com');
    const emit = await m.req(
      `/api/administracao/usuarios/${alvo}/codigo-redefinicao`,
      CONFERIDO,
      fund,
    );
    const { codigo } = (await emit.json()) as { codigo: string };
    expect(
      (await m.db.prepare(`SELECT COUNT(*) AS n FROM pedidos_redefinicao`).first<{ n: number }>())
        ?.n,
    ).toBe(0);

    const usar = (c: string, senha = NOVA) =>
      m.req('/api/acesso/senha/redefinir', { codigo: c, email: 'cliente@exemplo.com', senha });
    // 3. Código incorreto: recusado e a senha antiga continua valendo.
    expect((await usar('ABCD-EFGH-JKLM')).status).toBe(403);
    expect((await m.entrar('cliente@exemplo.com', SENHA)).status).toBe(200);
    // 4. Código válido: nova senha, sessão antiga encerrada.
    expect((await usar(codigo)).status).toBe(200);
    expect((await m.req('/api/sessao', undefined, cliente)).status).toBe(401);
    // 5. Reutilização: recusada.
    expect((await usar(codigo, 'outra-senha-456')).status).toBe(403);
    // 6. Login com a nova; bloqueio da antiga.
    expect((await m.entrar('cliente@exemplo.com', NOVA)).status).toBe(200);
    expect((await m.entrar('cliente@exemplo.com', SENHA)).status).not.toBe(200);
    // 7. Empresa, perfil e situação intactos; ela continua sem acesso ao painel.
    const depois = await m.db
      .prepare(
        `SELECT empresa_id, perfil, ativo FROM usuarios WHERE identificador = 'cliente@exemplo.com'`,
      )
      .first();
    expect(depois).toEqual(antes);
    const novo = (await m.entrar('cliente@exemplo.com', NOVA)).headers
      .get('set-cookie')!
      .split(';')[0]!;
    expect((await m.req('/api/administracao/resumo', undefined, novo)).status).toBe(404);
  });

  it('código expirado (30 min) é recusado e não troca a senha', async () => {
    const m = await montar();
    await m.conta('cliente@exemplo.com');
    const fund = await m.conta('fundadora@exemplo.com');
    await m.db
      .prepare(`INSERT INTO fundadora (usuario_id, designada_em) VALUES (?, 0)`)
      .bind(await m.idDe('fundadora@exemplo.com'))
      .run();
    const emit = await m.req(
      `/api/administracao/usuarios/${await m.idDe('cliente@exemplo.com')}/codigo-redefinicao`,
      CONFERIDO,
      fund,
    );
    const { codigo } = (await emit.json()) as { codigo: string };
    m.avancar(30 * 60_000 + 1000);
    const r = await m.req('/api/acesso/senha/redefinir', {
      codigo,
      email: 'cliente@exemplo.com',
      senha: NOVA,
    });
    expect(r.status).toBe(403);
    expect((await m.entrar('cliente@exemplo.com', SENHA)).status).toBe(200);
  });

  it('pedidos repetidos são limitados e só a própria pessoa não-Fundadora entra na fila', async () => {
    const m = await montar();
    await m.conta('fundadora@exemplo.com');
    await m.db
      .prepare(`INSERT INTO fundadora (usuario_id, designada_em) VALUES (?, 0)`)
      .bind(await m.idDe('fundadora@exemplo.com'))
      .run();
    await m.req('/api/acesso/senha/solicitar', { email: 'fundadora@exemplo.com' });
    expect(
      (await m.db.prepare(`SELECT COUNT(*) AS n FROM pedidos_redefinicao`).first<{ n: number }>())
        ?.n,
    ).toBe(0);
    const codigos: number[] = [];
    for (let i = 0; i < 5; i++)
      codigos.push((await m.req('/api/acesso/senha/solicitar', { email: 'x@exemplo.com' })).status);
    expect(codigos).toContain(429);
  });
});
