import { afterEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/http/app';
import type { Env } from '../src/config';
import { criarBancoSemeado, type BancoTeste } from './d1';

const ORIGEM = 'https://encanta.exemplo.workers.dev';
const SENHA = 'abc123xyz';
let banco: BancoTeste | undefined;
afterEach(async () => {
  await banco?.fechar();
  banco = undefined;
});

async function montar() {
  banco = await criarBancoSemeado();
  const env: Env = {
    DB: banco.db,
    APP_ENV: 'test',
    AUTH_MODE: 'sessao',
    ACESSO_ORIGEM: ORIGEM,
    AI_PROVIDER: 'nenhum',
  };
  let agora = 1_800_000_000_000;
  const app = criarApp(() => agora);
  const req = (caminho: string, corpo?: unknown, cookie?: string, metodo?: string) =>
    Promise.resolve(
      app.request(
        caminho,
        {
          method: metodo ?? (corpo === undefined ? 'GET' : 'POST'),
          headers: {
            'content-type': 'application/json',
            origin: ORIGEM,
            'cf-connecting-ip': '203.0.113.9',
            ...(cookie ? { cookie } : {}),
          },
          ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
        },
        env,
      ),
    );
  const conta = async (email: string) => {
    const r = await req('/api/acesso/cadastro', { nome: 'Ana Souza', email, senha: SENHA });
    expect(r.status).toBe(201);
    const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0]!;
    const emp = await banco!.db
      .prepare(`SELECT empresa_id AS e FROM usuarios WHERE identificador = ?`)
      .bind(email)
      .first<{ e: string }>();
    return { cookie, empresa: emp?.e };
  };
  return { db: banco.db, req, conta, avancar: (ms: number) => (agora += ms) };
}

const CONFERIDO = { verificacao: 'contato_conhecido', observacao: 'telefone já cadastrado' };

describe('suporte e administração da Fundadora', () => {
  it('chamado só da própria empresa; Fundadora vê todos e responde; quem não é Fundadora recebe 404', async () => {
    const m = await montar();
    const a = await m.conta('a@exemplo.com');
    const b = await m.conta('b@exemplo.com');
    const f = await m.conta('f@exemplo.com');
    await m.db
      .prepare(
        `INSERT INTO fundadora (usuario_id, designada_em) SELECT id, 0 FROM usuarios WHERE identificador = 'f@exemplo.com'`,
      )
      .run();
    const novo = await m.req(
      '/api/suporte/chamados',
      { tipo: 'bug', titulo: 'Erro no estoque', descricao: 'Não carrega' },
      a.cookie,
    );
    expect(novo.status).toBe(201);
    const { id } = (await novo.json()) as { id: string };
    // Outra empresa não enxerga nem responde.
    expect((await m.req(`/api/suporte/chamados/${id}`, undefined, b.cookie)).status).toBe(404);
    expect(
      (await m.req(`/api/suporte/chamados/${id}/respostas`, { texto: 'oi' }, b.cookie)).status,
    ).toBe(404);
    expect(
      (
        (await (await m.req('/api/suporte/chamados', undefined, b.cookie)).json()) as {
          chamados: unknown[];
        }
      ).chamados,
    ).toHaveLength(0);
    // Quem não é Fundadora não alcança nada administrativo (404 uniforme).
    for (const rota of [
      '/api/administracao/resumo',
      '/api/administracao/empresas',
      '/api/administracao/chamados',
      `/api/administracao/chamados/${id}`,
    ])
      expect((await m.req(rota, undefined, a.cookie)).status).toBe(404);
    expect(
      (await m.req(`/api/administracao/chamados/${id}/responder`, { texto: 'x' }, a.cookie)).status,
    ).toBe(404);
    expect(
      (
        await m.req(
          `/api/administracao/empresas/${a.empresa}/cota`,
          { limite_neurons_dia: 9999 },
          a.cookie,
        )
      ).status,
    ).toBe(404);
    // Fundadora lê, classifica e responde.
    const lista = (await (
      await m.req('/api/administracao/chamados', undefined, f.cookie)
    ).json()) as { chamados: { id: string }[] };
    expect(lista.chamados.map((x) => x.id)).toContain(id);
    expect(
      (
        await m.req(
          `/api/administracao/chamados/${id}/classificar`,
          { prioridade: 'alta' },
          f.cookie,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await m.req(
          `/api/administracao/chamados/${id}/responder`,
          { texto: 'Estamos vendo.' },
          f.cookie,
        )
      ).status,
    ).toBe(201);
    const d = (await (await m.req(`/api/suporte/chamados/${id}`, undefined, a.cookie)).json()) as {
      status: string;
      prioridade: string;
      respostas: { autoria: string }[];
    };
    expect(d).toMatchObject({ status: 'respondido', prioridade: 'alta' });
    expect(d.respostas.map((r) => r.autoria)).toEqual(['fundadora']);
    // Nova resposta da pessoa reabre; encerrado não aceita mais.
    await m.req(`/api/suporte/chamados/${id}/respostas`, { texto: 'Obrigada' }, a.cookie);
    expect(
      (
        (await (await m.req(`/api/suporte/chamados/${id}`, undefined, a.cookie)).json()) as {
          status: string;
        }
      ).status,
    ).toBe('aberto');
    await m.req(`/api/administracao/chamados/${id}/classificar`, { status: 'resolvido' }, f.cookie);
    expect(
      (await m.req(`/api/suporte/chamados/${id}/respostas`, { texto: 'mais uma' }, a.cookie))
        .status,
    ).toBe(409);
    // Histórico imutável.
    await expect(
      m.db.prepare(`DELETE FROM chamados WHERE id = ?`).bind(id).run(),
    ).rejects.toThrow();
    await expect(
      m.db.prepare(`UPDATE chamados SET titulo = 'x' WHERE id = ?`).bind(id).run(),
    ).rejects.toThrow();
  });

  it('entrada inválida é recusada e a cota da empresa é definida só pela Fundadora, com auditoria', async () => {
    const m = await montar();
    const a = await m.conta('a@exemplo.com');
    const f = await m.conta('f@exemplo.com');
    await m.db
      .prepare(
        `INSERT INTO fundadora (usuario_id, designada_em) SELECT id, 0 FROM usuarios WHERE identificador = 'f@exemplo.com'`,
      )
      .run();
    expect(
      (
        await m.req(
          '/api/suporte/chamados',
          { tipo: 'outro', titulo: 'abc', descricao: 'x' },
          a.cookie,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await m.req(
          '/api/suporte/chamados',
          { tipo: 'bug', titulo: 'ab', descricao: 'x' },
          a.cookie,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await m.req(
          `/api/administracao/empresas/${a.empresa}/cota`,
          { limite_neurons_dia: 20000 },
          f.cookie,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await m.req(
          `/api/administracao/empresas/${a.empresa}/cota`,
          { limite_neurons_dia: 1200 },
          f.cookie,
        )
      ).status,
    ).toBe(200);
    const q = await m.db
      .prepare(`SELECT limite_neurons_dia AS n FROM ia_cotas_empresa WHERE empresa_id = ?`)
      .bind(a.empresa!)
      .first<{ n: number }>();
    expect(q?.n).toBe(1200);
    const lista = (await (
      await m.req('/api/administracao/empresas', undefined, f.cookie)
    ).json()) as { empresas: { id: string; cota_neurons_dia: number | null }[] };
    expect(lista.empresas.find((x) => x.id === a.empresa)?.cota_neurons_dia).toBe(1200);
    const au = await m.db
      .prepare(`SELECT COUNT(*) AS n FROM auditoria WHERE acao = 'ia.cota_definida'`)
      .first<{ n: number }>();
    expect(au?.n).toBe(1);
    const r = (await (await m.req('/api/administracao/resumo', undefined, f.cookie)).json()) as {
      usuarios_ativos: number;
      ia_hoje: { chamadas: number };
    };
    expect(r.usuarios_ativos).toBeGreaterThanOrEqual(2);
    expect(r.ia_hoje.chamadas).toBe(0);
  });

  it('métricas: só a Fundadora; contagens e datas, sem e-mail nem dado empresarial; indisponíveis ditos', async () => {
    const m = await montar();
    const a = await m.conta('a@exemplo.com');
    const f = await m.conta('f@exemplo.com');
    await m.db
      .prepare(
        `INSERT INTO fundadora (usuario_id, designada_em) SELECT id, 0 FROM usuarios WHERE identificador = 'f@exemplo.com'`,
      )
      .run();
    expect((await m.req('/api/administracao/metricas', undefined, a.cookie)).status).toBe(404);
    // A conclui a etapa 2 (nome fantasia e ramo); F fica pendente: o funil mede só contagens.
    const salvou = await m.req(
      '/api/empresa/perfil',
      { nome_fantasia: 'Doce Encanto', ramos: ['bolos_pote'], cnpj: '11.222.333/0001-81' },
      a.cookie,
    );
    expect(salvou.status).toBe(200);
    const r = await m.req('/api/administracao/metricas', undefined, f.cookie);
    expect(r.status).toBe(200);
    const corpo = (await r.json()) as {
      cadastros_30_dias: { dia: string; novos: number }[];
      usuarios: Record<string, unknown>[];
      indisponivel: Record<string, string>;
      funil_cadastro: {
        iniciados: number;
        concluidos: number;
        pendentes: number;
        taxa_conclusao_pct: number | null;
      };
      segmentos: { ramo: string; n: number }[];
    };
    expect(corpo.funil_cadastro).toEqual({
      iniciados: 2,
      concluidos: 1,
      pendentes: 1,
      taxa_conclusao_pct: 50,
    });
    expect(corpo.segmentos).toEqual([{ ramo: 'bolos_pote', n: 1 }]);
    expect(JSON.stringify(corpo)).not.toContain('11222333000181');
    expect(corpo.cadastros_30_dias).toHaveLength(30);
    expect(corpo.cadastros_30_dias.reduce((t, x) => t + x.novos, 0)).toBeGreaterThanOrEqual(2);
    expect(corpo.usuarios.length).toBeGreaterThanOrEqual(2);
    const texto = JSON.stringify(corpo);
    expect(texto).not.toContain('exemplo.com');
    expect(Object.keys(corpo.indisponivel)).toEqual(
      expect.arrayContaining(['erros_da_aplicacao', 'backups', 'saude_da_plataforma']),
    );
  });

  it('redefinição assistida: código de uso único e curto, resposta uniforme, sessões antigas encerradas', async () => {
    const m = await montar();
    const a = await m.conta('a@exemplo.com');
    const f = await m.conta('f@exemplo.com');
    await m.db
      .prepare(
        `INSERT INTO fundadora (usuario_id, designada_em) SELECT id, 0 FROM usuarios WHERE identificador = 'f@exemplo.com'`,
      )
      .run();
    const uid = async (email: string) =>
      (
        await m.db
          .prepare(`SELECT id FROM usuarios WHERE identificador = ?`)
          .bind(email)
          .first<{ id: string }>()
      )?.id;
    const ua = (await uid('a@exemplo.com'))!;
    const uf = (await uid('f@exemplo.com'))!;
    // Quem não é Fundadora e a própria Fundadora não conseguem emitir.
    expect(
      (await m.req(`/api/administracao/usuarios/${ua}/codigo-redefinicao`, CONFERIDO, a.cookie))
        .status,
    ).toBe(404);
    expect(
      (await m.req(`/api/administracao/usuarios/${uf}/codigo-redefinicao`, CONFERIDO, f.cookie))
        .status,
    ).toBe(404);
    const emitido = await m.req(
      `/api/administracao/usuarios/${ua}/codigo-redefinicao`,
      CONFERIDO,
      f.cookie,
    );
    expect(emitido.status).toBe(200);
    const { codigo } = (await emitido.json()) as { codigo: string };
    // O código não fica em claro no banco.
    const guardado = await m.db
      .prepare('SELECT token_hash FROM redefinicoes_senha')
      .first<{ token_hash: string }>();
    expect(guardado?.token_hash).not.toContain(codigo.replaceAll('-', ''));
    const NOVA = 'nova-senha-123';
    const tentar = (corpo: Record<string, string>) => m.req('/api/acesso/senha/redefinir', corpo);
    // Código errado ou e-mail de outra conta: mesma resposta.
    expect(
      (await tentar({ email: 'a@exemplo.com', codigo: 'ERRADO-ERRADO', senha: NOVA })).status,
    ).toBe(403);
    expect((await tentar({ email: 'f@exemplo.com', codigo, senha: NOVA })).status).toBe(403);
    const ok = await tentar({ email: 'a@exemplo.com', codigo, senha: NOVA });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('set-cookie')).toContain('HttpOnly');
    // Sessão antiga encerrada; a senha nova entra; o código não vale duas vezes.
    expect((await m.req('/api/sessao', undefined, a.cookie)).status).toBe(401);
    expect(
      (await m.req('/api/acesso/senha/entrar', { email: 'a@exemplo.com', senha: NOVA })).status,
    ).toBe(200);
    expect(
      (await tentar({ email: 'a@exemplo.com', codigo, senha: 'outra-senha-456' })).status,
    ).toBe(403);
    // Código vencido (30 min).
    const novo = await m.req(
      `/api/administracao/usuarios/${ua}/codigo-redefinicao`,
      CONFERIDO,
      f.cookie,
    );
    const { codigo: c2 } = (await novo.json()) as { codigo: string };
    m.avancar(31 * 60_000);
    expect(
      (await tentar({ email: 'a@exemplo.com', codigo: c2, senha: 'outra-senha-456' })).status,
    ).toBe(403);
  });

  it('redefinição: emissão exige conferir a identidade (registrada na auditoria); limites, enumeração e auditoria do uso', async () => {
    const m = await montar();
    const a = await m.conta('a@exemplo.com');
    const f = await m.conta('f@exemplo.com');
    await m.db
      .prepare(
        `INSERT INTO fundadora (usuario_id, designada_em) SELECT id, 0 FROM usuarios WHERE identificador = 'f@exemplo.com'`,
      )
      .run();
    const ua = (
      await m.db
        .prepare(`SELECT id FROM usuarios WHERE identificador = 'a@exemplo.com'`)
        .first<{ id: string }>()
    )?.id;
    const rota = `/api/administracao/usuarios/${ua}/codigo-redefinicao`;
    // Sem declarar como a identidade foi conferida, ou com campo extra: recusa, e nada é emitido.
    expect((await m.req(rota, {}, f.cookie)).status).toBe(400);
    expect((await m.req(rota, { verificacao: 'sei_o_email' }, f.cookie)).status).toBe(400);
    expect((await m.req(rota, { ...CONFERIDO, extra: 1 }, f.cookie)).status).toBe(400);
    expect(
      (await m.db.prepare('SELECT count(*) AS n FROM redefinicoes_senha').first<{ n: number }>())
        ?.n,
    ).toBe(0);
    const { codigo } = (await (await m.req(rota, CONFERIDO, f.cookie)).json()) as {
      codigo: string;
    };
    // Auditoria da emissão guarda quem emitiu e como a identidade foi conferida, nunca o código.
    const emissao = await m.db
      .prepare(`SELECT ator_id, motivo FROM auditoria WHERE acao = 'senha.redefinicao_emitida'`)
      .first<{ ator_id: string; motivo: string }>();
    expect(emissao?.motivo).toContain('contato_conhecido');
    expect(emissao?.motivo).not.toContain(codigo.replaceAll('-', ''));
    // Enumeração: e-mail inexistente e código errado dão exatamente a mesma resposta.
    const tentar = (corpo: Record<string, string>) => m.req('/api/acesso/senha/redefinir', corpo);
    const NOVA = 'nova-senha-123';
    const r1 = await tentar({ email: 'ninguem@exemplo.com', codigo, senha: NOVA });
    const r2 = await tentar({ email: 'a@exemplo.com', codigo: 'ZZZZ-ZZZZ-ZZZZ', senha: NOVA });
    expect([r1.status, await r1.text()]).toEqual([r2.status, await r2.text()]);
    // Uso correto: abre a conta, é auditado e não se repete.
    expect((await tentar({ email: 'a@exemplo.com', codigo, senha: NOVA })).status).toBe(200);
    const uso = await m.db
      .prepare(`SELECT entidade_id FROM auditoria WHERE acao = 'acesso.senha.redefinida'`)
      .first<{ entidade_id: string }>();
    expect(uso?.entidade_id).toBe(ua);
    // Limite por e-mail: depois de várias tentativas na hora, até o código certo recebe 429.
    const { codigo: novo } = (await (await m.req(rota, CONFERIDO, f.cookie)).json()) as {
      codigo: string;
    };
    for (let i = 0; i < 6; i += 1)
      await tentar({ email: 'a@exemplo.com', codigo: 'ZZZZ-ZZZZ-ZZZZ', senha: NOVA });
    expect((await tentar({ email: 'a@exemplo.com', codigo: novo, senha: NOVA })).status).toBe(429);
  });
});
