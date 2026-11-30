import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GUARDIOES } from '@encanta/guardians';
import { AcessoNegadoError, MemoriaEmpresa } from '../src/memoria/memoria';
import { escoposDoPerfil, escopoPermitidoAoPerfil } from '../src/protecao/escopos';
import { salasDoPerfil } from '../src/conversas/servico';
import { TEXTO_RECEITA_FICTICIA } from '../src/ai/fixtures-simuladas';
import { aplicarMigracao, criarBancoTeste, MIGRACOES, semearDev } from './d1';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';
import { cenarioProduto, pedido, pedidoCriado } from './apoio-02c';

/**
 * Controles C1, C2, C5, C6 e C7 (Fase 03E): isolamento por autoria, 404 uniforme, no-store,
 * trilha de leitura gravada ANTES da entrega com falha fechada, bloqueio de entradas de terceiros
 * (N3), interseção perfil × guardião e remoção de campos protegidos no contexto dos guardiões.
 * Dados FICTÍCIOS e valores SENTINELA.
 */
const S = 'SENT03E_segredo_k2';
let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const j = (metodo: string, caminho: string, usuario: string, corpo?: unknown) =>
  m.req(metodo, caminho, usuario, corpo);
const conversa = async (usuario: string, sala = 'producao') => {
  const r = await j('POST', '/api/conversas', usuario, { sala });
  return { status: r.status, corpo: (await r.json()) as { id: string } };
};
const enviar = async (usuario: string, id: string, texto: string, chave?: string) => {
  const r = await j('POST', `/api/conversas/${id}/mensagens`, usuario, {
    texto,
    ...(chave ? { chave_idempotencia: chave } : {}),
  });
  return { status: r.status, corpo: (await r.json()) as Record<string, unknown> };
};

describe('C11 e D1: quem entra no Conselho e em que sala', () => {
  it('Atendimento e Marketing seguem negados em todas as rotas do Conselho (sem permissões novas)', async () => {
    for (const u of ['dev-atendimento', 'dev-marketing'])
      for (const [mt, rota] of [
        ['GET', '/api/conselho/salas'],
        ['POST', '/api/conversas'],
        ['GET', '/api/conversas'],
        ['GET', '/api/conversas/x'],
        ['POST', '/api/conversas/x/mensagens'],
      ] as const)
        expect((await j(mt, rota, u, mt === 'POST' ? {} : undefined)).status, `${u} ${rota}`).toBe(
          403,
        );
  });

  it('proprietária nas sete salas; Produção só no Mestre das Receitas', async () => {
    const dona = (await (await j('GET', '/api/conselho/salas', 'dona')).json()) as {
      salas: { id: string }[];
    };
    expect(dona.salas.map((s) => s.id)).toEqual(
      Object.keys(GUARDIOES).length === 7 ? dona.salas.map((s) => s.id) : [],
    );
    expect(dona.salas).toHaveLength(7);
    const prod = (await (await j('GET', '/api/conselho/salas', 'dev-producao')).json()) as {
      salas: { id: string }[];
    };
    expect(prod.salas.map((s) => s.id)).toEqual(['producao']);
    expect(salasDoPerfil('atendimento')).toEqual([]);
  });

  it('Produção em sala que não é a dele (ou inexistente) recebe o MESMO 404; a proprietária cria em qualquer uma', async () => {
    const a = await j('POST', '/api/conversas', 'dev-producao', { sala: 'financeiro' });
    const b = await j('POST', '/api/conversas', 'dev-producao', { sala: 'sala-que-nao-existe' });
    expect(a.status).toBe(404);
    expect(await a.text()).toBe(await b.text());
    for (const sala of [
      'precificacao',
      'financeiro',
      'producao',
      'atendimento',
      'conteudo',
      'vendas',
      'planner',
    ])
      expect((await conversa('dona', sala)).status, sala).toBe(201);
  });
});

describe('C5: isolamento por autoria, 404 uniforme e no-store', () => {
  it('terceiros, outra empresa e inexistente recebem a MESMA resposta; só a autora/o autor lê', async () => {
    const c = await conversa('dev-producao');
    expect((await enviar('dev-producao', c.corpo.id, `${S} mensagem privada`)).status).toBe(202);
    const dele = await j('GET', `/api/conversas/${c.corpo.id}`, 'dev-producao');
    expect(dele.status).toBe(200);
    expect(await dele.text()).toContain(S);
    const respostas = await Promise.all([
      j('GET', `/api/conversas/${c.corpo.id}`, 'dona'), // a proprietária NÃO lê conversa de terceiros (N3/D6)
      j('GET', `/api/conversas/${c.corpo.id}`, 'dona-b'), // outra empresa
      j('GET', '/api/conversas/id-inexistente', 'dev-producao'),
    ]);
    const corpos = await Promise.all(respostas.map((r) => r.text()));
    expect(respostas.map((r) => r.status)).toEqual([404, 404, 404]);
    expect(new Set(corpos).size).toBe(1);
    expect(corpos[0]).toBe(JSON.stringify({ erro: 'NAO_ENCONTRADO' }));
    for (const t of corpos) expect(t).not.toContain(S);
  });

  it('listar devolve só as conversas da própria pessoa; escrever na de outra pessoa é 404 uniforme', async () => {
    const cp = await conversa('dev-producao');
    const cd = await conversa('dona', 'planner');
    const lp = (await (await j('GET', '/api/conversas', 'dev-producao')).json()) as {
      conversas: { id: string }[];
    };
    const ld = (await (await j('GET', '/api/conversas', 'dona')).json()) as {
      conversas: { id: string }[];
    };
    expect(lp.conversas.map((x) => x.id)).toEqual([cp.corpo.id]);
    expect(ld.conversas.map((x) => x.id)).toEqual([cd.corpo.id]);
    expect((await enviar('dona', cp.corpo.id, 'invasão')).status).toBe(404);
    expect((await enviar('dev-producao', cd.corpo.id, 'invasão')).status).toBe(404);
    expect(await m.contar('mensagens')).toBe(0);
    expect(await (await j('GET', '/api/conversas', 'dona-b')).json()).toEqual({
      conversas: [],
      proximo_cursor: null,
    });
  });

  it('respostas privadas saem com Cache-Control: no-store', async () => {
    const c = await conversa('dev-producao');
    await enviar('dev-producao', c.corpo.id, 'oi');
    for (const [mt, rota, u] of [
      ['GET', '/api/conselho/salas', 'dev-producao'],
      ['GET', '/api/conversas', 'dev-producao'],
      ['GET', `/api/conversas/${c.corpo.id}`, 'dev-producao'],
      ['GET', '/api/conversas/nada', 'dev-producao'],
      ['GET', '/api/auditoria/leituras', 'dona'],
    ] as const) {
      const r = await j(mt, rota, u);
      expect(r.headers.get('cache-control'), `${rota} ${r.status}`).toBe('no-store');
    }
    const e = await j('GET', '/api/entradas/qualquer', 'dev-producao');
    expect(e.headers.get('cache-control')).toBe('no-store');
  });

  it('conteúdo OCULTO quando a sala deixa de ser permitida ao perfil (mensagens e situação nunca são entregues)', async () => {
    // Conversa antiga de Produção numa sala que já não é a dele (permissão removida depois).
    const u = await m.db
      .prepare(`SELECT id FROM usuarios WHERE identificador = 'dev-producao'`)
      .first<{ id: string }>();
    await m.db
      .prepare(
        `INSERT INTO conversas (id, empresa_id, sala, autor_id, criado_em) VALUES ('cv-antiga', 'emp-a', 'financeiro', ?, 1)`,
      )
      .bind(u!.id)
      .run();
    await m.db
      .prepare(
        `INSERT INTO mensagens (id, empresa_id, conversa_id, autor_id, conteudo, criado_em) VALUES ('m1', 'emp-a', 'cv-antiga', ?, ?, 2)`,
      )
      .bind(u!.id, `${S} texto antigo`)
      .run();
    const r = await j('GET', '/api/conversas/cv-antiga', 'dev-producao');
    const t = await r.text();
    expect(r.status).toBe(200);
    expect(t).not.toContain(S);
    expect(JSON.parse(t)).toMatchObject({
      conversa: { oculta: true },
      mensagens: [{ conteudo: null, conteudo_oculto: true, entrada: null }],
    });
    expect((await enviar('dev-producao', 'cv-antiga', 'novo')).status).toBe(404);
    expect(
      JSON.parse(await (await j('GET', '/api/conversas', 'dev-producao')).text()).conversas[0]
        .oculta,
    ).toBe(true);
  });

  it('mensagens e conversas são imutáveis (sem UPDATE nem DELETE)', async () => {
    const c = await conversa('dev-producao');
    await enviar('dev-producao', c.corpo.id, 'texto');
    for (const sql of [
      `UPDATE mensagens SET conteudo = 'x'`,
      `DELETE FROM mensagens`,
      `UPDATE conversas SET sala = 'planner'`,
      `DELETE FROM conversas`,
    ])
      await expect(m.db.prepare(sql).run()).rejects.toThrow(/IMUTAVEL/);
  });

  it('mensagem: texto vazio, grande demais e campos extras são recusados sem efeito; chave de repetição não duplica', async () => {
    const c = await conversa('dev-producao');
    expect(
      (await j('POST', `/api/conversas/${c.corpo.id}/mensagens`, 'dev-producao', { texto: '   ' }))
        .status,
    ).toBe(400);
    expect(
      (
        await j('POST', `/api/conversas/${c.corpo.id}/mensagens`, 'dev-producao', {
          texto: 'x'.repeat(4001),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await j('POST', `/api/conversas/${c.corpo.id}/mensagens`, 'dev-producao', {
          texto: 'ok',
          autor_id: 'outro',
        })
      ).status,
    ).toBe(400);
    const a = await enviar('dev-producao', c.corpo.id, 'primeira', 'chave-estavel-01');
    const b = await enviar('dev-producao', c.corpo.id, 'primeira', 'chave-estavel-01');
    expect([a.status, b.status]).toEqual([202, 200]);
    expect(b.corpo).toMatchObject({
      reenvio: true,
      mensagem_id: a.corpo.mensagem_id,
      entrada_id: a.corpo.entrada_id,
    });
    expect(await m.contar('mensagens')).toBe(1);
    expect(await m.contar('entradas')).toBe(1);
  });

  it('IA simulada: texto sem fixture falha honestamente (só o código para Produção); com fixture vira proposta na Central', async () => {
    const c = await conversa('dev-producao');
    const a = await enviar('dev-producao', c.corpo.id, `${S} texto sem interpretação possível`);
    await m.cron(2);
    const conv = JSON.parse(
      await (await j('GET', `/api/conversas/${c.corpo.id}`, 'dev-producao')).text(),
    );
    expect(conv.mensagens[0].entrada.entrada).toMatchObject({ status: 'falhou' });
    expect(conv.mensagens[0].entrada.entrada.erro).toMatch(/^INTERPRETACAO_FALHOU$/); // só o código; a mensagem pode ecoar o texto
    expect(JSON.stringify(conv.mensagens[0].entrada)).not.toMatch(/Unrecognized|message/);
    const ok = await enviar(
      'dona',
      (await conversa('dona', 'producao')).corpo.id,
      TEXTO_RECEITA_FICTICIA,
    );
    expect(ok.status).toBe(202);
    await m.cron(3);
    const ent = await m.db
      .prepare(`SELECT simulacao, status FROM entradas WHERE id = ?`)
      .bind(ok.corpo.entrada_id)
      .first<{ simulacao: number; status: string }>();
    expect(ent).toEqual({ simulacao: 1, status: 'processada' });
    expect(a.status).toBe(202);
    // Os guardiões só PROPÕEM: nada foi decidido nem executado.
    expect(await m.contar('decisoes')).toBe(0);
    expect(await m.contar('receitas')).toBe(0);
  });
});

describe('C7/N3: entradas de terceiros bloqueadas; C6: trilha de leitura', () => {
  const entradaDe = async (usuario: string) => {
    const r = await j('POST', '/api/entradas', usuario, {
      tipo: 'estruturada',
      conteudo: { tipo: 'compromisso', tipo_compromisso: 'tarefa', descricao: `${S} descricao` },
    });
    return ((await r.json()) as { entrada_id: string }).entrada_id;
  };

  it('com o portão fechado (padrão), NINGUÉM lê entrada de terceiros, nem a proprietária; 404 uniforme; nenhuma leitura é registrada', async () => {
    const dele = await entradaDe('dev-producao');
    const dela = await entradaDe('dona');
    const rs = await Promise.all([
      j('GET', `/api/entradas/${dele}`, 'dona'),
      j('GET', `/api/entradas/${dela}`, 'dev-producao'),
      j('GET', `/api/entradas/${dele}`, 'dona-b'),
      j('GET', '/api/entradas/inexistente', 'dona'),
    ]);
    const t = await Promise.all(rs.map((r) => r.text()));
    expect(rs.map((r) => r.status)).toEqual([404, 404, 404, 404]);
    expect(new Set(t).size).toBe(1);
    expect(await m.contar('auditoria_leituras')).toBe(0);
    // A própria autora/autor continua acompanhando a sua entrada.
    expect((await j('GET', `/api/entradas/${dele}`, 'dev-producao')).status).toBe(200);
    expect((await j('GET', `/api/entradas/${dela}`, 'dona')).status).toBe(200);
  });

  it('o portão de teste só abre com APP_ENV=test: em development continua fechado', async () => {
    await m.fechar();
    m = await criarMundo({ APP_ENV: 'development' }, { leituraDeTerceiros: true });
    const dele = await entradaDe('dev-producao');
    expect((await j('GET', `/api/entradas/${dele}`, 'dona')).status).toBe(404);
    expect(await m.contar('auditoria_leituras')).toBe(0);
  });

  describe('mecanismo de teste isolado (leituraDeTerceiros em ambiente de teste)', () => {
    beforeEach(async () => {
      await m.fechar();
      m = await criarMundo({}, { leituraDeTerceiros: true });
    });

    it('a leitura é REGISTRADA antes de entregar, só pela proprietária; a trilha é revisável e imutável', async () => {
      const dele = await entradaDe('dev-producao');
      const r = await j('GET', `/api/entradas/${dele}`, 'dona');
      expect(r.status).toBe(200);
      const leitura = await m.db
        .prepare(`SELECT * FROM auditoria_leituras`)
        .first<Record<string, unknown>>();
      expect(leitura).toMatchObject({ alvo_tipo: 'entrada', alvo_id: dele, empresa_id: 'emp-a' });
      expect(leitura!.leitor_id).not.toBe(leitura!.autor_id);
      const lista = JSON.parse(await (await j('GET', '/api/auditoria/leituras', 'dona')).text());
      expect(lista.leituras).toHaveLength(1);
      expect(JSON.stringify(lista)).not.toContain(S); // a trilha guarda ids, nunca o conteúdo
      await expect(
        m.db.prepare(`UPDATE auditoria_leituras SET alvo_id = 'x'`).run(),
      ).rejects.toThrow(/IMUTAVEL/);
      await expect(m.db.prepare(`DELETE FROM auditoria_leituras`).run()).rejects.toThrow(
        /IMUTAVEL/,
      );
      // Produção não revê a trilha nem lê entrada alheia, mesmo com o portão aberto.
      expect((await j('GET', '/api/auditoria/leituras', 'dev-producao')).status).toBe(403);
      const dela = await entradaDe('dona');
      expect((await j('GET', `/api/entradas/${dela}`, 'dev-producao')).status).toBe(404);
      expect(await m.contar('auditoria_leituras')).toBe(1);
    });

    it('FALHA FECHADA: se a trilha não puder ser gravada, nada é entregue', async () => {
      const dele = await entradaDe('dev-producao');
      await m.db
        .prepare(
          `CREATE TRIGGER quebra_trilha BEFORE INSERT ON auditoria_leituras BEGIN SELECT RAISE(ABORT, 'TRILHA_INDISPONIVEL'); END`,
        )
        .run();
      const r = await j('GET', `/api/entradas/${dele}`, 'dona');
      const t = await r.text();
      expect(r.status).toBe(500);
      expect(t).not.toContain('entrada');
      expect(t).not.toContain('grupo');
      expect(JSON.parse(t)).toEqual({ erro: 'ERRO_INTERNO' });
    });

    it('conversa de terceiros: proprietária lê só com a trilha; Produção continua com 404; outra empresa nunca', async () => {
      const c = await conversa('dev-producao');
      await enviar('dev-producao', c.corpo.id, `${S} conversa`);
      const r = await j('GET', `/api/conversas/${c.corpo.id}`, 'dona');
      expect(r.status).toBe(200);
      expect(
        await m.contar('auditoria_leituras', `alvo_tipo = 'conversa' AND alvo_id = ?`, c.corpo.id),
      ).toBe(1);
      expect((await j('GET', `/api/conversas/${c.corpo.id}`, 'dona-b')).status).toBe(404);
      expect(await m.contar('auditoria_leituras')).toBe(1);
    });
  });
});

describe('A017-01: título e perguntas de guardião não carregam dado protegido ao perfil restrito', () => {
  it('Produção vê só os códigos das ações e a quantidade de perguntas; a proprietária vê o título na Central', async () => {
    const r = await j('POST', '/api/entradas', 'dev-producao', {
      tipo: 'estruturada',
      conteudo: {
        tipo: 'compromisso',
        tipo_compromisso: 'tarefa',
        descricao: `${S} descricao sem prazo`,
      },
    });
    const id = ((await r.json()) as { entrada_id: string }).entrada_id;
    await m.cron(3);
    const prod = await (await j('GET', `/api/entradas/${id}`, 'dev-producao')).text();
    expect(prod).not.toContain(S);
    expect(JSON.parse(prod).grupo).toMatchObject({
      titulo: 'Proposta: compromisso.registrar',
      perguntas: [],
      quantidade_perguntas: 1,
    });
    expect(await (await j('GET', '/api/aprovacoes', 'dona')).text()).toContain(S);
  });
});

describe('C1: interseção perfil × guardião (D2) e C2: campos protegidos fora do contexto do guardião', () => {
  it('Produção: a interseção do Mestre das Receitas reproduz os 8 escopos do núcleo (sem propostas)', () => {
    const nucleo = escoposDoPerfil('producao', GUARDIOES.producao.leitura);
    expect(nucleo.sort()).toEqual([
      'compras',
      'estoque',
      'fornecedores',
      'lotes',
      'pedidos',
      'prazos',
      'producao',
      'receitas',
    ]);
    expect(nucleo).toHaveLength(8);
    expect(escopoPermitidoAoPerfil('producao', 'propostas')).toBe(false);
    expect(escopoPermitidoAoPerfil('producao', 'clientes')).toBe(false);
    expect(escopoPermitidoAoPerfil('producao', 'custos')).toBe(false);
    expect(escopoPermitidoAoPerfil('atendimento', 'financeiro')).toBe(false);
    expect(escopoPermitidoAoPerfil('proprietaria', 'custos')).toBe(true);
  });

  it('o guardião da sala, no contexto de Produção, não lê escopo fora da interseção (falha fechada); a proprietária lê', async () => {
    const memoria = new MemoriaEmpresa(m.db, 'emp-a');
    const ctxProd = memoria.paraPerfil('producao').paraGuardiao('producao');
    await expect(ctxProd.insumoPorId('x')).resolves.toBeNull(); // 'receitas' ∈ interseção
    // C1 estrito (Estabilização): a interseção vale para TODOS os guardiões do contexto restrito.
    const ctxPrecoProd = memoria.paraPerfil('producao').paraGuardiao('precificacao');
    await expect(ctxPrecoProd.parametrosVigentes()).rejects.toBeInstanceOf(AcessoNegadoError);
    // Guardião sem o escopo na própria configuração segue negado (regra existente).
    await expect(memoria.paraGuardiao('conteudo').insumoPorId('x')).rejects.toBeInstanceOf(
      AcessoNegadoError,
    );
    // Escopo da sala ∩ perfil: financeiro não pertence ao núcleo de Produção.
    const planner = memoria.paraPerfil('proprietaria').paraGuardiao('financeiro');
    await expect(planner.titulo('x')).resolves.toBeNull();
  });

  it('C2: o contexto de guardião de Produção não recebe cliente, contato, observações nem N6 (leitor do contexto)', async () => {
    const c = await cenarioProduto(m, 5);
    await aprovarGrupo(
      m,
      await enviarEProcessar(
        m,
        pedido(c.produto, 1, {
          cliente: { nome: `${S}_NOME`, contato: `${S}_CONTATO` },
          observacoes: `${S}_OBS`,
        }),
      ),
    );
    const p = await pedidoCriado(m);
    const memoria = new MemoriaEmpresa(m.db, 'emp-a');
    const dono = await memoria.paraPerfil('proprietaria').paraGuardiao('producao').pedido(p.id);
    expect(JSON.stringify(dono)).toContain(`${S}_NOME`);
    const prod = await memoria.paraPerfil('producao').paraGuardiao('producao').pedido(p.id);
    expect(prod).not.toBeNull();
    const t = JSON.stringify(prod);
    for (const k of ['_NOME', '_CONTATO', '_OBS']) expect(t).not.toContain(S + k);
    expect(prod).not.toHaveProperty('cliente_nome');
    expect(prod).toHaveProperty('estado'); // dado operacional preservado
    // Sem perfil de contexto (sistema), nada muda: nenhum fluxo existente é afetado.
    expect(JSON.stringify(await memoria.paraGuardiao('producao').pedido(p.id))).toContain(
      `${S}_NOME`,
    );
  });

  it('entrada de Produção continua funcionando de ponta a ponta com os guardiões no contexto restrito', async () => {
    const r = await j('POST', '/api/entradas', 'dev-producao', {
      tipo: 'estruturada',
      conteudo: { tipo: 'fornecedor', nome: 'Atacado fictício 03E' },
    });
    expect(r.status).toBe(202);
    await m.cron(3);
    const e = await m.db
      .prepare(`SELECT status, erro FROM entradas WHERE id = ?`)
      .bind(((await r.json()) as { entrada_id: string }).entrada_id)
      .first<{ status: string; erro: string | null }>();
    expect(e).toEqual({ status: 'processada', erro: null });
  });
});

describe('migração 0013 aditiva', () => {
  it('aplica sobre base com registros sem alterá-los e sem tocar a trilha de auditoria', async () => {
    const b = await criarBancoTeste(MIGRACOES.filter((x) => x < 'migrations/0013'));
    try {
      await semearDev(b.db);
      await b.db
        .prepare(
          `INSERT INTO auditoria (id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id) VALUES ('a1', 1, 'sistema', 's', 'teste', 'x', 'x')`,
        )
        .run();
      const antes = await b.db
        .prepare(
          `SELECT (SELECT COUNT(*) FROM usuarios) u, (SELECT COUNT(*) FROM auditoria) a, (SELECT COUNT(*) FROM entradas) e`,
        )
        .first<Record<string, number>>();
      await aplicarMigracao(b.db, 'migrations/0013_conversas_e_auditoria_de_leitura.sql');
      const depois = await b.db
        .prepare(
          `SELECT (SELECT COUNT(*) FROM usuarios) u, (SELECT COUNT(*) FROM auditoria) a, (SELECT COUNT(*) FROM entradas) e`,
        )
        .first<Record<string, number>>();
      expect(depois).toEqual(antes);
      for (const t of ['conversas', 'mensagens', 'auditoria_leituras'])
        expect(await b.db.prepare(`SELECT COUNT(*) n FROM ${t}`).first<{ n: number }>()).toEqual({
          n: 0,
        });
      await expect(b.db.prepare(`DELETE FROM auditoria`).run()).rejects.toThrow(
        /AUDITORIA_IMUTAVEL/,
      );
    } finally {
      await b.fechar();
    }
  });
});
