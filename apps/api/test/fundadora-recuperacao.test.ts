import { afterEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/http/app';
import type { Env } from '../src/config';
import { criarBancoSemeado, type BancoTeste } from './d1';

const ORIGEM = 'https://encanta.exemplo.workers.dev';
const CODIGO = 'codigo-da-fundadora-com-mais-de-24-caracteres-9X';
const T0 = 1_800_000_000_000;
const SENHA = 'abc123xyz';
const NOVA = 'nova-senha-forte-77';

let banco: BancoTeste | undefined;
afterEach(async () => {
  await banco?.fechar();
  banco = undefined;
});

async function montar() {
  banco = await criarBancoSemeado();
  const db = banco.db;
  let ip = 10;
  const base: Env = {
    DB: db,
    APP_ENV: 'test',
    AUTH_MODE: 'sessao',
    ACESSO_ORIGEM: ORIGEM,
    AI_PROVIDER: 'nenhum',
    CODIGO_FUNDADORA: CODIGO,
  };
  let env = base;
  const app = criarApp(() => T0);
  const req = (caminho: string, corpo?: unknown, cookie?: string) =>
    Promise.resolve(
      app.request(
        caminho,
        {
          method: corpo === undefined ? 'GET' : 'POST',
          headers: {
            'content-type': 'application/json',
            origin: ORIGEM,
            'cf-connecting-ip': `203.0.113.${ip++}`,
            ...(cookie ? { cookie } : {}),
          },
          ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
        },
        env,
      ),
    );
  const reqMesmoIp = (caminho: string, corpo: unknown) =>
    Promise.resolve(
      app.request(
        caminho,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: ORIGEM,
            'cf-connecting-ip': '198.51.100.250',
          },
          body: JSON.stringify(corpo),
        },
        env,
      ),
    );
  const conta = async (email: string) => {
    const r = await req('/api/acesso/cadastro', { nome: 'Pessoa Teste', email, senha: SENHA });
    return (r.headers.get('set-cookie') ?? '').split(';')[0]!;
  };
  const empresaDe = async (email: string) =>
    (
      await db
        .prepare(`SELECT empresa_id AS e FROM usuarios WHERE identificador = ?`)
        .bind(email)
        .first<{ e: string }>()
    )?.e as string;
  const entrar = (email: string, senha: string) =>
    req('/api/acesso/senha/entrar', { email, senha });
  const configurarSemSegredo = () => {
    const resto: Env = { ...base };
    delete resto.CODIGO_FUNDADORA;
    env = resto;
  };
  const configurar = (empresa: string) => {
    env = { ...base, ENCANTA_EMPRESA_ID: empresa };
  };
  return { req, reqMesmoIp, conta, empresaDe, entrar, configurar, configurarSemSegredo, db };
}

describe('Fundadora: recuperação e vínculo seguros (sem painel, sem e-mail)', () => {
  it('sem o segredo configurado as rotas não existem; código errado é recusado e nada muda', async () => {
    const m = await montar();
    await m.conta('maria@exemplo.com');
    const corpo = {
      codigo: 'errado-errado-errado-errado-1',
      email: 'maria@exemplo.com',
      senha: NOVA,
    };
    expect((await m.req('/api/fundadora/recuperar', corpo)).status).toBe(403);
    expect((await m.entrar('maria@exemplo.com', SENHA)).status).toBe(200);
    expect(
      (await m.db.prepare(`SELECT COUNT(*) AS n FROM fundadora`).first<{ n: number }>())?.n,
    ).toBe(0);
  });

  it('define a nova senha, designa pelo id, encerra sessões e bloqueia a senha antiga', async () => {
    const m = await montar();
    const antigo = await m.conta('maria@exemplo.com');
    const r = await m.req('/api/fundadora/recuperar', {
      codigo: CODIGO,
      email: 'maria@exemplo.com',
      senha: NOVA,
    });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, fundadora: true, vinculada: false });
    expect((await m.entrar('maria@exemplo.com', SENHA)).status).not.toBe(200);
    expect((await m.entrar('maria@exemplo.com', NOVA)).status).toBe(200);
    // A sessão anterior deixou de valer; a nova (cookie da resposta) vale e é de Fundadora.
    expect((await m.req('/api/sessao', undefined, antigo)).status).toBe(401);
    const novo = (r.headers.get('set-cookie') ?? '').split(';')[0]!;
    const s = (await (await m.req('/api/sessao', undefined, novo)).json()) as {
      fundadora: boolean;
      tema: string;
    };
    expect(s).toMatchObject({ fundadora: true, tema: 'grimorium' });
    // Idempotente: repetir com a mesma senha continua funcionando e não duplica a designação.
    expect(
      (
        await m.req('/api/fundadora/recuperar', {
          codigo: CODIGO,
          email: 'maria@exemplo.com',
          senha: NOVA,
        })
      ).status,
    ).toBe(200);
    expect(
      (await m.db.prepare(`SELECT COUNT(*) AS n FROM fundadora`).first<{ n: number }>())?.n,
    ).toBe(1);
  });

  it('vincula a conta à empresa Encanta existente SEM criar nem apagar empresa; só o id declarado', async () => {
    const m = await montar();
    await m.conta('antiga@exemplo.com');
    const encanta = await m.empresaDe('antiga@exemplo.com');
    await m.db
      .prepare(`UPDATE empresas SET nome = 'Encanta Doces' WHERE id = ?`)
      .bind(encanta)
      .run();
    const cliente = await m.conta('cliente@exemplo.com');
    await m.conta('fundadora@exemplo.com');
    const vazia = await m.empresaDe('fundadora@exemplo.com');
    const totalAntes = (
      await m.db.prepare(`SELECT COUNT(*) AS n FROM empresas`).first<{ n: number }>()
    )?.n;
    const corpo = { codigo: CODIGO, email: 'fundadora@exemplo.com', senha: NOVA };
    // Sem ENCANTA_EMPRESA_ID no ambiente, pedir o vínculo é recusado e nada muda.
    expect(
      (await m.req('/api/fundadora/recuperar', { ...corpo, vincular_encanta: true })).status,
    ).toBe(409);
    expect(await m.empresaDe('fundadora@exemplo.com')).toBe(vazia);
    m.configurar(encanta);
    const r = await m.req('/api/fundadora/recuperar', {
      ...corpo,
      vincular_encanta: true,
      desativar_outras: true,
    });
    expect(await r.json()).toMatchObject({ ok: true, vinculada: true, desativadas: 1 });
    expect(await m.empresaDe('fundadora@exemplo.com')).toBe(encanta);
    // A empresa existente continua a mesma (id, nome) com o tema próprio; nenhuma empresa foi criada/apagada.
    const e = await m.db
      .prepare(`SELECT nome, tema FROM empresas WHERE id = ?`)
      .bind(encanta)
      .first<{ nome: string; tema: string }>();
    expect(e).toEqual({ nome: 'Encanta Doces', tema: 'encanta' });
    expect(
      (await m.db.prepare(`SELECT COUNT(*) AS n FROM empresas`).first<{ n: number }>())?.n,
    ).toBe(totalAntes);
    // A conta antiga da empresa foi desativada (não apagada) e não entra mais; a de outra empresa não foi tocada.
    expect((await m.entrar('antiga@exemplo.com', SENHA)).status).not.toBe(200);
    expect(
      (
        await m.db
          .prepare(`SELECT ativo FROM usuarios WHERE identificador = 'antiga@exemplo.com'`)
          .first<{ ativo: number }>()
      )?.ativo,
    ).toBe(0);
    expect((await m.req('/api/sessao', undefined, cliente)).status).toBe(200);
    // A auditoria guarda a empresa anterior (permite reverter) e nenhuma senha.
    const aud = await m.db
      .prepare(`SELECT antes, depois FROM auditoria WHERE acao = 'fundadora.vinculada_empresa'`)
      .first<{ antes: string; depois: string }>();
    expect(aud).toEqual({ antes: vazia, depois: encanta });
    // Idempotente.
    const de = await m.req('/api/fundadora/recuperar', { ...corpo, vincular_encanta: true });
    expect(await de.json()).toMatchObject({ ok: true, vinculada: true, desativadas: 0 });
  });

  it('com Fundadora já designada, outra conta não pode ser recuperada por esta rota', async () => {
    const m = await montar();
    await m.conta('fundadora@exemplo.com');
    await m.conta('cliente@exemplo.com');
    await m.req('/api/fundadora/recuperar', {
      codigo: CODIGO,
      email: 'fundadora@exemplo.com',
      senha: NOVA,
    });
    const r = await m.req('/api/fundadora/recuperar', {
      codigo: CODIGO,
      email: 'cliente@exemplo.com',
      senha: NOVA,
    });
    expect(r.status).toBe(409);
    expect((await m.entrar('cliente@exemplo.com', SENHA)).status).toBe(200);
  });

  it('situação é só leitura, exige o código e mascara os e-mails', async () => {
    const m = await montar();
    await m.conta('antiga@exemplo.com');
    const encanta = await m.empresaDe('antiga@exemplo.com');
    await m.conta('fundadora@exemplo.com');
    m.configurar(encanta);
    expect(
      (
        await m.req('/api/fundadora/situacao', {
          codigo: 'x'.repeat(30),
          email: 'fundadora@exemplo.com',
        })
      ).status,
    ).toBe(403);
    const r = await m.req('/api/fundadora/situacao', {
      codigo: CODIGO,
      email: 'fundadora@exemplo.com',
    });
    const j = (await r.json()) as {
      conta: { encontrada: boolean };
      encanta: { pessoas: { email: string }[] };
    };
    expect(j.conta.encontrada).toBe(true);
    expect(JSON.stringify(j)).not.toContain('antiga@exemplo.com');
    expect(j.encanta.pessoas[0]!.email).toMatch(/\*\*\*/);
    expect(
      (await m.db.prepare(`SELECT COUNT(*) AS n FROM fundadora`).first<{ n: number }>())?.n,
    ).toBe(0);
  });

  it('sem autorização específica nenhuma outra proprietária é desativada; os registros da Encanta ficam intactos', async () => {
    const m = await montar();
    await m.conta('antiga@exemplo.com');
    const encanta = await m.empresaDe('antiga@exemplo.com');
    await m.db
      .prepare(`UPDATE empresas SET nome = 'Encanta Doces' WHERE id = ?`)
      .bind(encanta)
      .run();
    // Registros existentes da Encanta (insumo e perfil): precisam sobreviver ao vínculo.
    await m.db
      .prepare(
        `INSERT INTO empresa_perfil (empresa_id, nome_fantasia, sem_cnpj, ramos, dados, criado_em, atualizado_em) VALUES (?, 'Encanta Doces', 1, '[]', '{}', 1, 1)`,
      )
      .bind(encanta)
      .run();
    const tabelas = ['empresas', 'usuarios', 'empresa_perfil', 'auditoria'] as const;
    const contar = async () =>
      Promise.all(
        tabelas.map(
          async (t) =>
            (await m.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>())?.n ?? 0,
        ),
      );
    await m.conta('fundadora@exemplo.com');
    const [empresas0, usuarios0, perfis0] = await contar();
    m.configurar(encanta);
    const r = await m.req('/api/fundadora/recuperar', {
      codigo: CODIGO,
      email: 'fundadora@exemplo.com',
      senha: NOVA,
      vincular_encanta: true,
    });
    expect(await r.json()).toMatchObject({ vinculada: true, desativadas: 0 });
    const [empresas1, usuarios1, perfis1] = await contar();
    expect([empresas1, usuarios1, perfis1]).toEqual([empresas0, usuarios0, perfis0]);
    // A proprietária anterior continua ativa e entrando com a senha dela.
    expect((await m.entrar('antiga@exemplo.com', SENHA)).status).toBe(200);
    const perfil = await m.db
      .prepare(`SELECT nome_fantasia FROM empresa_perfil WHERE empresa_id = ?`)
      .bind(encanta)
      .first<{ nome_fantasia: string }>();
    expect(perfil?.nome_fantasia).toBe('Encanta Doces');
  });

  it('tentativas repetidas são limitadas (por IP e global) e o código errado nunca altera conta', async () => {
    const m = await montar();
    await m.conta('maria@exemplo.com');
    const ruim = {
      codigo: 'errado-errado-errado-errado-1',
      email: 'maria@exemplo.com',
      senha: NOVA,
    };
    const status: number[] = [];
    // Mesmo IP: a 6ª tentativa na hora é barrada.
    for (let i = 0; i < 7; i++) {
      const r = await m.reqMesmoIp('/api/fundadora/recuperar', ruim);
      status.push(r.status);
    }
    expect(status.slice(0, 5).every((x) => x === 403)).toBe(true);
    expect(status.slice(5)).toEqual([429, 429]);
    expect((await m.entrar('maria@exemplo.com', SENHA)).status).toBe(200);
  });

  it('login diário: só e-mail e senha, sem código e sem Passkey; o servidor já traz a permissão de Fundadora', async () => {
    const m = await montar();
    await m.conta('maria@exemplo.com');
    await m.req('/api/fundadora/recuperar', {
      codigo: CODIGO,
      email: 'maria@exemplo.com',
      senha: NOVA,
    });
    // O segredo some da infraestrutura (como recomendado): o login diário continua igual.
    m.configurarSemSegredo();
    const r = await m.entrar('maria@exemplo.com', NOVA);
    expect(r.status).toBe(200);
    const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0]!;
    const s = (await (await m.req('/api/sessao', undefined, cookie)).json()) as {
      fundadora: boolean;
    };
    expect(s.fundadora).toBe(true);
    expect(
      (await m.db.prepare(`SELECT COUNT(*) AS n FROM credenciais_acesso`).first<{ n: number }>())
        ?.n,
    ).toBe(0);
    // Sem o segredo, as rotas de emergência deixam de existir (404) e nada muda para quem entra.
    expect(
      (
        await m.req('/api/fundadora/recuperar', {
          codigo: CODIGO,
          email: 'maria@exemplo.com',
          senha: 'outra-senha-forte-88',
        })
      ).status,
    ).toBe(404);
    expect((await m.entrar('maria@exemplo.com', NOVA)).status).toBe(200);
  });
});
