/**
 * Fase 02A — fluxos integrados (D1 LOCAL, dados FICTÍCIOS, IA somente SIMULADA).
 * Cobre: memória compartilhada, Produção/Precificação/Planner, Central de Aprovações (Q10),
 * T-01 (texto simulado e estruturado), T-02, T-03, T-11, T-12, T-13 e os critérios
 * adicionais da Auditoria 005. Os testes verificam MECANISMOS da 02A, não a V1 completa.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GUARDIOES } from '@encanta/guardians';
import {
  criarMundo,
  enviarEProcessar,
  aprovarGrupo,
  receitaFicticia,
  type Mundo,
  type GrupoResposta,
} from './apoio-02a';
import { TEXTO_RECEITA_FICTICIA } from '../src/ai/fixtures-simuladas';
import { persistirGrupo } from '../src/central/grupos';
import { aprovarConjunto } from '../src/central/decisoes';
import { ContextoGuardiao, FerramentaNegadaError } from '../src/guardioes/contexto';
import { AcessoNegadoError, MemoriaEmpresa } from '../src/memoria/memoria';
import { reivindicar } from '../src/engine/tarefas';
import type { PropostaRascunho } from '../src/central/tipos';
import type { PrincipalUsuario } from '../src/auth/rbac';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const DONA: PrincipalUsuario = {
  tipo: 'usuario',
  id: 'usr-dona',
  perfil: 'proprietaria',
  empresaId: 'emp-a',
};
const prop = (g: GrupoResposta, action: string) =>
  g.propostas.find((p) => p.action_type === action)!;
const decidir = (id: string, acao: string, versao: number, usuario = 'dona', motivo?: string) =>
  m.json<Record<string, unknown>>('POST', `/api/aprovacoes/propostas/${id}/decisao`, usuario, {
    acao,
    versao,
    ...(motivo ? { motivo } : {}),
  });
const proposta = async (id: string, usuario = 'dona') =>
  (
    await m.json<{
      proposta: {
        estado_decisao: string;
        estado_execucao: string;
        versao: number;
        motivo_estado: string | null;
        payload: { ferramentas_usadas: string[]; calculations: Record<string, unknown> };
      };
      efeitos: { estado: string }[];
    }>('GET', `/api/aprovacoes/propostas/${id}`, usuario)
  ).corpo;

async function receitaAprovada(conteudo = receitaFicticia()) {
  const g = await enviarEProcessar(m, conteudo);
  await aprovarGrupo(m, g);
  const r = await m.db
    .prepare(
      `SELECT id, versao FROM receitas WHERE empresa_id = 'emp-a' ORDER BY criado_em DESC LIMIT 1`,
    )
    .first<{ id: string; versao: number }>();
  return { g, receitaId: r!.id, versao: r!.versao };
}

describe('fluxo integrado de receita: Produção → Precificação → Planner → Central', () => {
  it('gera grupo consolidado com propostas dos guardiões corretos e dependências inseparáveis', async () => {
    const g = await enviarEProcessar(m, receitaFicticia({ preco_venda_centavos: 1290 }));
    const acoes = g.propostas.map((p) => `${p.agente_id}:${p.action_type}`).sort();
    expect(acoes).toEqual([
      'precificacao:ficha_tecnica.salvar',
      'precificacao:preco.alterar',
      'precificacao:produto.criar',
      'producao:insumo.criar',
      'producao:insumo.criar',
      'producao:receita.criar',
    ]);
    expect(g.propostas.every((p) => p.estado_decisao === 'pendente')).toBe(true);
    expect(prop(g, 'preco.alterar').individual).toBe(1);
    const insep = g.dependencias.filter((d) => d.inseparavel === 1).length;
    expect(insep).toBe(4); // receita↔2 insumos, receita↔produto, ficha↔receita
    expect(g.grupo.perguntas.length).toBeLessThanOrEqual(3); // p.9
    expect(await m.contar('auditoria', `acao = 'grupo.consolidado' AND ator_id = 'planner'`)).toBe(
      1,
    );
    // Ferramentas usadas ⊆ allowlist de cada guardião (sem oitavo agente, sem escrita direta).
    for (const p of g.propostas) {
      const det = await proposta(p.id);
      for (const f of det.proposta.payload.ferramentas_usadas)
        expect(
          GUARDIOES[p.agente_id as keyof typeof GUARDIOES].ferramentas as readonly string[],
        ).toContain(f);
    }
    // Nada gravado antes da aprovação.
    expect(await m.contar('receitas')).toBe(0);
    expect(await m.contar('insumos')).toBe(0);
  });

  it('lote aprova o conjunto inseparável atomicamente; preço exige decisão individual', async () => {
    const g = await enviarEProcessar(m, receitaFicticia({ preco_venda_centavos: 1290 }));
    const comPreco = await m.json('POST', '/api/aprovacoes/lote', 'dona', {
      propostas: g.propostas.map((p) => ({ id: p.id, versao: p.versao })),
    });
    expect(comPreco.status).toBe(409);
    expect(JSON.stringify(comPreco.corpo)).toContain('DECISAO_INDIVIDUAL_OBRIGATORIA');
    // Aprovar um membro isolado do conjunto inseparável é recusado.
    const receita = prop(g, 'receita.criar');
    const isolado = await decidir(receita.id, 'aprovar', receita.versao);
    expect(isolado.status).toBe(409);
    expect(isolado.corpo.erro).toBe('CONJUNTO_INSEPARAVEL_INCOMPLETO');

    const lote = await aprovarGrupo(m, g);
    expect(lote.status).toBe(200);
    expect(await m.contar('receitas')).toBe(1);
    expect(await m.contar('receita_versoes', `status = 'vigente'`)).toBe(1);
    expect(await m.contar('receita_itens')).toBe(2);
    expect(await m.contar('insumos')).toBe(2);
    expect(await m.contar('produtos')).toBe(1);
    expect(await m.contar('fichas_tecnicas', `origem = 'aprovacao'`)).toBe(1);
    expect(await m.contar('precos_produto')).toBe(0); // preço não muda sem decisão individual

    const preco = prop(g, 'preco.alterar');
    const r = await decidir(preco.id, 'aprovar', preco.versao);
    expect(r.status).toBe(200);
    await m.cron(2);
    expect(await m.contar('precos_produto', 'preco_centavos = 1290')).toBe(1);
    expect((await proposta(preco.id)).proposta.estado_execucao).toBe('concluida');
  });

  it('T-02: custo faltante → ficha incompleta, margem desconhecida, nada vira zero', async () => {
    const { g } = await receitaAprovada(receitaFicticia({ preco_venda_centavos: 1290 }));
    const ficha = await m.db
      .prepare(`SELECT status, unitario_centavos, faltantes, premissas FROM fichas_tecnicas`)
      .first<{
        status: string;
        unitario_centavos: number | null;
        faltantes: string;
        premissas: string;
      }>();
    expect(ficha!.status).toBe('incompleta');
    expect(ficha!.unitario_centavos).toBeNull();
    expect(JSON.parse(ficha!.faltantes)).toEqual(
      expect.arrayContaining([
        'custo do insumo Mistura fictícia',
        'custo do insumo Pote fictício',
        'tempo e valor da hora',
      ]),
    );
    const preco = await proposta(prop(g, 'preco.alterar').id);
    expect(preco.proposta.payload.calculations).toEqual({ margem: 'desconhecida' });
  });

  it('recálculo automático após custos e parâmetros aprovados; preço NUNCA muda (exemplo p.55)', async () => {
    const { g } = await receitaAprovada(receitaFicticia({ preco_venda_centavos: 1290 }));
    const preco = prop(g, 'preco.alterar');
    await decidir(preco.id, 'aprovar', preco.versao);
    await m.cron(2);
    const precosAntes = await m.contar('precos_produto');
    for (const conteudo of [
      {
        tipo: 'parametros',
        valor_hora_centavos: 2000,
        taxa_percentual_pb: 200,
        tarifa_fixa_centavos: 0,
      },
      {
        tipo: 'preco_insumo',
        insumo: 'Mistura fictícia',
        preco_centavos: 4000,
        conteudo: '1',
        unidade: 'kg',
        data_referencia: '2026-11-20',
        fornecedor: 'Fornecedor fictício',
      },
      {
        tipo: 'preco_insumo',
        insumo: 'pote ficticio',
        preco_centavos: 1500,
        conteudo: '10',
        unidade: 'un',
        data_referencia: '2026-11-20',
      },
    ]) {
      const gx = await enviarEProcessar(m, conteudo);
      expect(gx.propostas).toHaveLength(1);
      await aprovarGrupo(m, gx);
    }
    await m.cron(4);
    const ultima = await m.db
      .prepare(
        `SELECT status, unitario_centavos, origem, causa FROM fichas_tecnicas ORDER BY calculada_em DESC, rowid DESC LIMIT 1`,
      )
      .first<{ status: string; unitario_centavos: number; origem: string; causa: string }>();
    expect(ultima).toMatchObject({
      status: 'provisoria',
      unitario_centavos: 700,
      origem: 'recalculo',
    }); // nunca "completa" sem Q7
    expect(ultima!.causa).toMatch(/^evento:custo\.atualizado:/);
    expect(await m.contar('fichas_tecnicas', `status = 'completa'`)).toBe(0);
    expect(await m.contar('precos_produto')).toBe(precosAntes);
    // Recalcular de novo sem mudança de dados não gera ficha nova (idempotente).
    const total = await m.contar('fichas_tecnicas');
    await m.db
      .prepare(
        `INSERT INTO eventos (id, tipo, objeto_tipo, objeto_id, objeto_versao, correlacao_id, payload, criado_em, empresa_id) VALUES ('ev-x', 'custo.atualizado', 'parametros', 'p', 1, 'c', '{"parametros":true}', 0, 'emp-a')`,
      )
      .run();
    await m.cron(2);
    expect(await m.contar('fichas_tecnicas')).toBe(total);
    expect(await m.contar('auditoria', `acao = 'evento.roteado'`)).toBeGreaterThan(0);
  });
});

describe('T-01 e identidade de receitas (Auditoria 005)', () => {
  it('a mesma receita por texto (IA SIMULADA) e estruturada não gera duplicata: exige confirmação', async () => {
    const t = await m.json<{ entrada_id: string }>('POST', '/api/entradas', 'dona', {
      tipo: 'texto',
      texto: TEXTO_RECEITA_FICTICIA,
    });
    expect(t.status).toBe(202);
    await m.cron(2);
    const e = await m.json<{
      entrada: { simulacao: number; status: string };
      grupo: { id: string };
    }>('GET', `/api/entradas/${t.corpo.entrada_id}`);
    expect(e.corpo.entrada).toMatchObject({ simulacao: 1, status: 'processada' });
    const gt = (await m.json<GrupoResposta>('GET', `/api/aprovacoes/grupos/${e.corpo.grupo.id}`))
      .corpo;
    const det = await proposta(prop(gt, 'receita.criar').id);
    expect(JSON.stringify(det.proposta.payload)).toContain('SIMULADA');
    await aprovarGrupo(m, gt);
    expect(await m.contar('receitas')).toBe(1);

    const estruturada = await enviarEProcessar(m, {
      tipo: 'receita',
      nome: 'Bolo de pote de baunilha (fictício)',
      rendimento_unidades: 10,
      itens: [
        { nome: 'Creme de baunilha fictício', quantidade: '500', unidade: 'g' },
        { nome: 'Massa branca fictícia', quantidade: '300', unidade: 'g' },
        { nome: 'Pote plástico fictício', quantidade: '10', unidade: 'un', tipo: 'embalagem' },
      ],
    });
    const rec = prop(estruturada, 'receita.criar');
    expect(rec.bloqueios[0]).toMatch(/^IDENTIDADE_A_CONFIRMAR/);
    expect(rec.bloqueios[0]).toContain('nome_igual, itens_iguais');
    const lote = await aprovarGrupo(m, estruturada);
    expect(lote.status).toBe(409);
    expect(await m.contar('receitas')).toBe(1);
  });

  it('texto sem fixture não é interpretado (nada inventado); sem IA, texto falha e o resto funciona', async () => {
    const t = await m.json<{ entrada_id: string }>('POST', '/api/entradas', 'dona', {
      tipo: 'texto',
      texto: 'Uma receita qualquer',
    });
    await m.cron(2);
    const e = await m.json<{ entrada: { status: string; erro: string }; grupo: unknown }>(
      'GET',
      `/api/entradas/${t.corpo.entrada_id}`,
    );
    expect(e.corpo.entrada.status).toBe('falhou');
    expect(e.corpo.grupo).toBeNull();

    const semIA = await criarMundo({ AI_PROVIDER: undefined });
    try {
      const tt = await semIA.json<{ entrada_id: string }>('POST', '/api/entradas', 'dona', {
        tipo: 'texto',
        texto: TEXTO_RECEITA_FICTICIA,
      });
      await semIA.cron(2);
      const ee = await semIA.json<{ entrada: { erro: string } }>(
        'GET',
        `/api/entradas/${tt.corpo.entrada_id}`,
      );
      expect(ee.corpo.entrada.erro).toMatch(/INTERPRETACAO_INDISPONIVEL/);
      const g = await enviarEProcessar(semIA, receitaFicticia());
      await aprovarGrupo(semIA, g);
      expect(
        (await semIA.json<{ receitas: unknown[] }>('GET', '/api/memoria/receitas')).corpo.receitas,
      ).toHaveLength(1);
      expect(
        (
          await semIA.json('POST', '/api/calculos/ficha', 'dona', {
            versao_id: (await semIA.db
              .prepare('SELECT id FROM receita_versoes')
              .first<{ id: string }>())!.id,
          })
        ).status,
      ).toBe(200);
      expect(await semIA.contar('ia_consumo')).toBe(0);
    } finally {
      await semIA.fechar();
    }
  });

  it('reenvio confirmado (mesma chave de idempotência) é idempotente; hash igual só sinaliza', async () => {
    const a = await m.json<{ entrada_id: string; reenvio: boolean }>(
      'POST',
      '/api/entradas',
      'dona',
      { tipo: 'estruturada', conteudo: receitaFicticia(), chave_idempotencia: 'chave-0001' },
    );
    const b = await m.json<{ entrada_id: string; reenvio: boolean }>(
      'POST',
      '/api/entradas',
      'dona',
      { tipo: 'estruturada', conteudo: receitaFicticia(), chave_idempotencia: 'chave-0001' },
    );
    expect(a.status).toBe(202);
    expect(b).toMatchObject({
      status: 200,
      corpo: { entrada_id: a.corpo.entrada_id, reenvio: true },
    });
    const c = await m.json<{ entrada_id: string; possivel_reenvio_de: string[] }>(
      'POST',
      '/api/entradas',
      'dona',
      { tipo: 'estruturada', conteudo: receitaFicticia() },
    );
    expect(c.corpo.possivel_reenvio_de).toEqual([a.corpo.entrada_id]); // indício, não descarte
    expect(await m.contar('entradas')).toBe(2);
  });

  it('receitas semelhantes mas distintas: mesmos itens, preparo diferente → confirmação "nova" cria outra receita', async () => {
    await receitaAprovada();
    const g = await enviarEProcessar(
      m,
      receitaFicticia({
        nome: 'Pavê fictício',
        produto: undefined,
        preparo: 'Assar por 40 minutos.',
      }),
    );
    const rec = prop(g, 'receita.criar');
    expect(rec.bloqueios[0]).toContain('itens_iguais');
    expect(rec.bloqueios[0]).toContain('preparo');
    const versoes = Object.fromEntries(g.propostas.map((p) => [p.id, p.versao]));
    const corr = await m.json('POST', `/api/aprovacoes/grupos/${g.grupo.id}/correcao`, 'dona', {
      conteudo: receitaFicticia({
        nome: 'Pavê fictício',
        produto: undefined,
        preparo: 'Assar por 40 minutos.',
        identidade: { tipo: 'nova' },
      }),
      versoes,
    });
    expect(corr.status).toBe(202);
    expect((await proposta(rec.id)).proposta.estado_decisao).toBe('invalidada'); // correção não sobrescreve
    await m.cron(2);
    const novo = await m.db
      .prepare(`SELECT id FROM grupos_aprovacao ORDER BY criado_em DESC, rowid DESC LIMIT 1`)
      .first<{ id: string }>();
    const g2 = (await m.json<GrupoResposta>('GET', `/api/aprovacoes/grupos/${novo!.id}`)).corpo;
    expect(prop(g2, 'receita.criar').bloqueios).toEqual([]);
    expect(await m.contar('propostas', 'revisao_de = ?', rec.id)).toBe(1);
    await aprovarGrupo(m, g2);
    expect(await m.contar('receitas')).toBe(2);
  });

  it('revisão confirmada idêntica à vigente não grava nada', async () => {
    const { receitaId } = await receitaAprovada();
    const g = await enviarEProcessar(
      m,
      receitaFicticia({
        identidade: { tipo: 'revisar', receita_id: receitaId },
        produto: undefined,
      }),
    );
    expect(g.propostas).toHaveLength(0);
    expect(g.grupo.perguntas[0]).toMatch(/sem alterações/);
  });
});

describe('T-03 e T-11: versionamento, correção e obsolescência', () => {
  it('mudança de rendimento cria versão nova, preserva a antiga e recalcula sem mudar preço', async () => {
    const { receitaId, versao } = await receitaAprovada(
      receitaFicticia({ preco_venda_centavos: 1290 }),
    );
    const precos = await m.contar('precos_produto');
    const g = await enviarEProcessar(
      m,
      receitaFicticia({
        rendimento_unidades: 20,
        produto: undefined,
        identidade: { tipo: 'revisar', receita_id: receitaId },
      }),
    );
    expect(g.propostas.map((p) => p.action_type).sort()).toEqual([
      'ficha_tecnica.salvar',
      'receita.versionar',
    ]);
    await aprovarGrupo(m, g);
    const vs = await m.db
      .prepare(
        `SELECT numero, status, rendimento_unidades FROM receita_versoes WHERE receita_id = ? ORDER BY numero`,
      )
      .bind(receitaId)
      .all();
    expect(vs.results).toEqual([
      { numero: 1, status: 'substituida', rendimento_unidades: 10 },
      { numero: 2, status: 'vigente', rendimento_unidades: 20 },
    ]);
    expect(
      (await m.db
        .prepare(`SELECT versao FROM receitas WHERE id = ?`)
        .bind(receitaId)
        .first<{ versao: number }>())!.versao,
    ).toBe(versao + 1);
    expect(
      await m.contar(
        'fichas_tecnicas',
        `receita_versao_id = (SELECT id FROM receita_versoes WHERE numero = 2)`,
      ),
    ).toBeGreaterThanOrEqual(1);
    expect(await m.contar('precos_produto')).toBe(precos);
    expect(await m.contar('eventos', `tipo = 'correcao.confirmada'`)).toBe(1);
  });

  it('aprovação obsoleta entre decisão e execução: só uma versão nova, a outra invalidada', async () => {
    const { receitaId } = await receitaAprovada();
    const ga = await enviarEProcessar(
      m,
      receitaFicticia({
        rendimento_unidades: 12,
        produto: undefined,
        identidade: { tipo: 'revisar', receita_id: receitaId },
      }),
    );
    const gb = await enviarEProcessar(
      m,
      receitaFicticia({
        rendimento_unidades: 15,
        produto: undefined,
        identidade: { tipo: 'revisar', receita_id: receitaId },
      }),
    );
    for (const g of [ga, gb]) {
      const r = await m.json('POST', '/api/aprovacoes/lote', 'dona', {
        propostas: g.propostas.map((p) => ({ id: p.id, versao: p.versao })),
      });
      expect(r.status).toBe(200); // ambas válidas no momento da decisão
    }
    await m.cron(3);
    expect(await m.contar('receita_versoes', 'receita_id = ?', receitaId)).toBe(2);
    expect(
      await m.contar('receita_versoes', `receita_id = ? AND status = 'vigente'`, receitaId),
    ).toBe(1);
    const estados = [];
    for (const g of [ga, gb])
      estados.push((await proposta(prop(g, 'receita.versionar').id)).proposta);
    expect(estados.map((e) => e.estado_decisao).sort()).toEqual(['aprovada', 'invalidada']);
    expect(estados.find((e) => e.estado_decisao === 'invalidada')!.motivo_estado).toMatch(
      /OBSOLETA/,
    );
  });

  it('versão informada desatualizada → 409, sem efeitos; proposta inexistente → 404', async () => {
    const g = await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 2000 });
    const p = g.propostas[0]!;
    expect((await decidir(p.id, 'aprovar', p.versao + 1)).status).toBe(409);
    expect((await decidir('nao-existe', 'aprovar', 1)).status).toBe(404);
    expect(await m.contar('decisoes')).toBe(0);
  });
});

describe('Central: decisões, concorrência, lote, manter preço, adiamento e rejeição', () => {
  it('clique duplo é idempotente; decisão conflitante na mesma versão é recusada', async () => {
    const g = await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 2000 });
    const p = g.propostas[0]!;
    const a = await decidir(p.id, 'aprovar', p.versao);
    const b = await decidir(p.id, 'aprovar', p.versao);
    expect(a.corpo.status).toBe('decidida');
    expect(b).toMatchObject({ status: 200, corpo: { status: 'ja_decidida' } });
    const c = await decidir(p.id, 'rejeitar', p.versao, 'dona', 'motivo da rejeição');
    expect(c).toMatchObject({ status: 409, corpo: { erro: 'DECISAO_CONFLITANTE' } });
    await m.cron(2);
    expect(await m.contar('parametros_custo')).toBe(1);
    expect(await m.contar('tarefas', `tipo = 'aprovacao.executar'`)).toBe(1);
  });

  it('decisões concorrentes diferentes: exatamente uma prevalece', async () => {
    const g = await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 2000 });
    const p = g.propostas[0]!;
    const r = await Promise.all([
      ...Array.from({ length: 4 }, () => decidir(p.id, 'aprovar', p.versao)),
      ...Array.from({ length: 4 }, () =>
        decidir(p.id, 'rejeitar', p.versao, 'dona', 'motivo da rejeição'),
      ),
    ]);
    expect(r.filter((x) => x.status === 200 && x.corpo.status === 'decidida')).toHaveLength(1);
    expect(await m.contar('decisoes', 'proposta_id = ?', p.id)).toBe(1);
  });

  it('manter preço: aprova sem alterar o preço (efeito excluído) e só para efeito excluível', async () => {
    await receitaAprovada(receitaFicticia({ preco_venda_centavos: 1290 }));
    const g = await enviarEProcessar(m, {
      tipo: 'preco_produto',
      produto: 'Bolo de pote fictício',
      preco_venda_centavos: 1390,
    });
    const p = g.propostas[0]!;
    expect(p.individual).toBe(1);
    const r = await decidir(p.id, 'manter_preco', p.versao, 'dona', 'manter preço atual');
    expect(r.status).toBe(200);
    await m.cron(2);
    const det = await proposta(p.id);
    expect(det.proposta).toMatchObject({
      estado_decisao: 'aprovada',
      estado_execucao: 'concluida',
    });
    expect(det.efeitos.map((e) => e.estado)).toEqual(['excluido']);
    expect(await m.contar('precos_produto', 'preco_centavos = 1390')).toBe(0);
    const gp = await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 1 });
    expect(
      (await decidir(gp.propostas[0]!.id, 'manter_preco', gp.propostas[0]!.versao)).corpo.erro,
    ).toBe('MANTER_PRECO_NAO_APLICAVEL');
  });

  it('adiar → retomar (pendente) por ação explícita → aprovar', async () => {
    const g = await enviarEProcessar(m, { tipo: 'parametros', taxa_percentual_pb: 200 });
    const p = g.propostas[0]!;
    expect((await decidir(p.id, 'adiar', p.versao)).status).toBe(200);
    expect((await decidir(p.id, 'aprovar', p.versao + 1)).corpo.erro).toBe('TRANSICAO_INVALIDA');
    expect((await decidir(p.id, 'retomar', p.versao + 1)).status).toBe(200);
    expect((await decidir(p.id, 'aprovar', p.versao + 2)).status).toBe(200);
  });

  it('rejeitar um membro invalida o conjunto inseparável (cascata com histórico)', async () => {
    const g = await enviarEProcessar(m, receitaFicticia({ preco_venda_centavos: 1290 }));
    const rec = prop(g, 'receita.criar');
    expect((await decidir(rec.id, 'rejeitar', rec.versao, 'dona', 'receita errada')).status).toBe(
      200,
    );
    for (const p of g.propostas.filter((x) => x.id !== rec.id && x.action_type !== 'preco.alterar'))
      expect((await proposta(p.id)).proposta.estado_decisao).toBe('invalidada');
    // Preço depende do produto (separável): produto invalidado → preço invalidado também.
    expect((await proposta(prop(g, 'preco.alterar').id)).proposta.estado_decisao).toBe(
      'invalidada',
    );
    await m.cron(2);
    expect(await m.contar('receitas')).toBe(0);
  });

  it('sem expiração padrão: propostas continuam pendentes após um ano', async () => {
    const g = await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 2000 });
    m.relogio.agora += 365 * 86_400_000;
    await m.cron(2);
    expect((await proposta(g.propostas[0]!.id)).proposta.estado_decisao).toBe('pendente');
    expect(await m.contar('propostas', 'expira_em IS NOT NULL')).toBe(0);
  });
});

describe('atomicidade, retomada (T-12) e recuperação da fila', () => {
  it('falha no conjunto inseparável não deixa nada gravado; retomada conclui sem duplicar', async () => {
    const g = await enviarEProcessar(m, receitaFicticia());
    await m.db
      .prepare(
        `CREATE TRIGGER falha_injetada BEFORE INSERT ON receita_itens BEGIN SELECT RAISE(ABORT, 'FALHA_INJETADA'); END`,
      )
      .run();
    await aprovarGrupo(m, g);
    expect(await m.contar('receitas')).toBe(0);
    expect(await m.contar('insumos')).toBe(0);
    expect(await m.contar('produtos')).toBe(0);
    expect(await m.contar('fichas_tecnicas')).toBe(0);
    const rec = prop(g, 'receita.criar');
    const det = await proposta(rec.id);
    expect(det.proposta.estado_execucao).toBe('falhou');
    expect(det.proposta.motivo_estado).toContain('FALHA_INJETADA');
    await m.db.prepare(`DROP TRIGGER falha_injetada`).run();
    expect(
      (await m.json('POST', `/api/aprovacoes/propostas/${rec.id}/execucao/retomar`)).status,
    ).toBe(202);
    await m.cron(2);
    expect(await m.contar('receitas')).toBe(1);
    expect(await m.contar('insumos')).toBe(2);
    expect(await m.contar('receita_itens')).toBe(2);
    for (const p of g.propostas.filter((x) => x.individual === 0))
      expect((await proposta(p.id)).proposta.estado_execucao).toBe('concluida');
  });

  it('etapas separáveis: etapa 2 falha → parcial/falhou; retomada não repete a etapa 1', async () => {
    const rascunho: PropostaRascunho = {
      chave: 'x',
      agente: 'producao',
      actionType: 'insumo.criar',
      nivel: 'aprovacao',
      individual: false,
      objetoTipo: 'insumo',
      objetoId: 'ins-novo',
      expectedVersion: 0,
      saida: {
        event_id: 'c',
        agent_id: 'producao',
        action_type: 'insumo.criar',
        object_id: 'ins-novo',
        source_ids: ['teste'],
        expected_version: 0,
        proposed_changes: [{ campo: 'insumo', antes: null, depois: 'x' }],
        calculations: {},
        missing_fields: [],
        assumptions: ['teste'],
        confidence: 1,
        blockers: [],
        approval_required: true,
        status: 'proposta',
      },
      antes: null,
      depois: null,
      bloqueios: [],
      faltantes: [],
      efeitos: [
        {
          etapa: 1,
          tipo: 'insumo.criar',
          obrigatorio: true,
          dados: {
            id: 'ins-novo',
            nome: 'Açúcar fictício',
            nomeNormalizado: 'acucar ficticio',
            tipo: 'ingrediente',
            dimensao: 'massa',
            entradaId: null,
          },
        },
        {
          etapa: 2,
          tipo: 'preco_insumo.registrar',
          obrigatorio: true,
          dados: {
            id: 'pr-1',
            insumoId: 'ins-novo',
            precoCentavos: 500,
            conteudoMilesimos: '1000000',
            dimensao: 'massa',
            dataReferencia: '2026-11-20',
            fornecedor: null,
            qualidade: 'confirmado',
            entradaId: null,
          },
        },
      ],
      dependencias: [],
      ferramentas: ['propor_receita_versao'],
    };
    const g = await persistirGrupo(m.db, {
      empresaId: 'emp-a',
      correlacaoId: 'etapas',
      entradaId: null,
      titulo: 't',
      perguntas: [],
      rascunhos: [rascunho],
      agora: m.relogio.agora,
    });
    const id = g.propostas.x!;
    await m.db
      .prepare(
        `CREATE TRIGGER falha_etapa2 BEFORE INSERT ON precos_insumo BEGIN SELECT RAISE(ABORT, 'FALHA_INJETADA_ETAPA_2'); END`,
      )
      .run();
    await aprovarConjunto(m.db, DONA, [{ id, versao: 1 }], {
      acao: 'aprovar',
      emLote: false,
      agora: m.relogio.agora,
    });
    await m.cron(2);
    let det = await proposta(id);
    expect(det.proposta.estado_execucao).toBe('falhou');
    expect(det.efeitos.map((e) => e.estado)).toEqual(['concluido', 'pendente']);
    expect(await m.contar('insumos')).toBe(1);
    await m.db.prepare(`DROP TRIGGER falha_etapa2`).run();
    await m.json('POST', `/api/aprovacoes/propostas/${id}/execucao/retomar`);
    await m.cron(2);
    det = await proposta(id);
    expect(det.proposta.estado_execucao).toBe('concluida');
    expect(await m.contar('insumos')).toBe(1); // etapa 1 não repetida
    expect(await m.contar('precos_insumo')).toBe(1);
    // Decisão histórica não pode ser invalidada depois de efeitos confirmados.
    await expect(
      m.db
        .prepare(`UPDATE propostas SET estado_decisao = 'invalidada' WHERE id = ?`)
        .bind(id)
        .run(),
    ).rejects.toThrow();
  });

  it('executor interrompido: lease expira e outro executor conclui uma única vez', async () => {
    const g = await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 2000 });
    const p = g.propostas[0]!;
    await decidir(p.id, 'aprovar', p.versao);
    const t = await m.db
      .prepare(`SELECT id FROM tarefas WHERE tipo = 'aprovacao.executar'`)
      .first<{ id: string }>();
    expect(
      await reivindicar(m.db, t!.id, 'executor-que-caiu', m.relogio.agora, 60_000),
    ).not.toBeNull();
    await m.cron(3); // avança o relógio além do lease
    expect(await m.contar('parametros_custo')).toBe(1);
    expect((await proposta(p.id)).proposta.estado_execucao).toBe('concluida');
  });

  it('ciclos de dependência são recusados na consolidação', async () => {
    const base = {
      agente: 'producao' as const,
      actionType: 'insumo.criar',
      nivel: 'aprovacao' as const,
      individual: false,
      objetoTipo: 'insumo' as const,
      objetoId: 'x',
      expectedVersion: 0,
      antes: null,
      depois: null,
      bloqueios: [],
      faltantes: [],
      efeitos: [],
      ferramentas: [],
    };
    const saida = {
      event_id: 'c',
      agent_id: 'producao' as const,
      action_type: 'insumo.criar',
      object_id: 'x',
      source_ids: ['t'],
      expected_version: 0,
      proposed_changes: [],
      calculations: {},
      missing_fields: [],
      assumptions: [],
      confidence: 1,
      blockers: [],
      approval_required: true,
      status: 'proposta' as const,
    };
    await expect(
      persistirGrupo(m.db, {
        empresaId: 'emp-a',
        correlacaoId: 'ciclo',
        entradaId: null,
        titulo: 't',
        perguntas: [],
        agora: 0,
        rascunhos: [
          { ...base, chave: 'a', saida, dependencias: [{ chave: 'b', inseparavel: false }] },
          { ...base, chave: 'b', saida, dependencias: [{ chave: 'a', inseparavel: false }] },
        ],
      }),
    ).rejects.toMatchObject({ codigo: 'CICLO_DE_DEPENDENCIAS' });
    expect(await m.contar('propostas')).toBe(0);
  });
});

describe('isolamento entre empresas e identidade (Auditoria 005; T-13)', () => {
  it('IDs de outra empresa não vazam nem produzem efeitos', async () => {
    const g = await enviarEProcessar(m, receitaFicticia());
    const p = g.propostas[0]!;
    expect((await m.json('GET', `/api/aprovacoes/grupos/${g.grupo.id}`, 'dona-b')).status).toBe(
      404,
    );
    expect((await m.json('GET', `/api/aprovacoes/propostas/${p.id}`, 'dona-b')).status).toBe(404);
    expect((await decidir(p.id, 'aprovar', p.versao, 'dona-b')).status).toBe(404);
    expect(
      (
        await m.json('POST', '/api/aprovacoes/lote', 'dona-b', {
          propostas: [{ id: p.id, versao: p.versao }],
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await m.json('POST', `/api/aprovacoes/grupos/${g.grupo.id}/correcao`, 'dona-b', {
          conteudo: receitaFicticia(),
          versoes: {},
        })
      ).status,
    ).toBe(404);
    expect(
      (await m.json<{ propostas: unknown[] }>('GET', '/api/aprovacoes', 'dona-b')).corpo.propostas,
    ).toHaveLength(0);
    expect(await m.contar('decisoes')).toBe(0);
    await aprovarGrupo(m, g);
    const insumo = await m.db.prepare(`SELECT id FROM insumos LIMIT 1`).first<{ id: string }>();
    expect((await m.json('GET', `/api/memoria/insumos/${insumo!.id}`, 'dona-b')).status).toBe(404);
    expect(
      (await m.json<{ insumos: unknown[] }>('GET', '/api/memoria/insumos', 'dona-b')).corpo.insumos,
    ).toHaveLength(0);
    // Empresa B referencia insumo da empresa A: bloqueio, nada gravado na A.
    const gb = await enviarEProcessar(
      m,
      receitaFicticia({
        produto: undefined,
        itens: [{ nome: 'x', quantidade: '1', unidade: 'kg', insumo_id: insumo!.id }],
      }),
      'dona-b',
    );
    expect(prop(gb, 'receita.criar').bloqueios.join(' ')).toContain('não existe nesta empresa');
    expect(
      (
        await m.json<{ registros: unknown[] }>('GET', '/api/auditoria', 'dona-b')
      ).corpo.registros.every((r) => JSON.stringify(r).indexOf(insumo!.id) === -1),
    ).toBe(true);
  });

  it('usuário inativo e perfil forjado → 401; perfis sem permissão → 403 no servidor', async () => {
    expect((await m.req('GET', '/api/aprovacoes', 'inativa')).status).toBe(401);
    expect(
      (await m.req('GET', '/api/aprovacoes', 'dona', undefined, { 'x-dev-perfil': 'atendimento' }))
        .status,
    ).toBe(401);
    expect((await m.req('GET', '/api/aprovacoes', 'desconhecida')).status).toBe(401);
    expect((await m.req('GET', '/api/aprovacoes', 'dev-atendimento')).status).toBe(403);
    expect(
      (
        await m.req('POST', '/api/entradas', 'dev-marketing', {
          tipo: 'estruturada',
          conteudo: receitaFicticia(),
        })
      ).status,
    ).toBe(403);
    const prod = await m.req('POST', '/api/entradas', 'dev-producao', {
      tipo: 'estruturada',
      conteudo: receitaFicticia(),
    });
    expect(prod.status).toBe(202); // produção ensina receitas…
    expect(
      (
        await m.req('POST', '/api/aprovacoes/lote', 'dev-producao', {
          propostas: [{ id: 'x', versao: 1 }],
        })
      ).status,
    ).toBe(403); // …mas não aprova
  });

  it('entradas inválidas são recusadas (400) sem gravar', async () => {
    expect(
      (
        await m.req('POST', '/api/entradas', 'dona', {
          tipo: 'estruturada',
          conteudo: { tipo: 'receita', nome: 'x', itens: [] },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await m.req('POST', '/api/entradas', 'dona', {
          tipo: 'estruturada',
          conteudo: { ...receitaFicticia(), empresa_id: 'emp-b' },
        })
      ).status,
    ).toBe(400);
    expect((await m.req('POST', '/api/aprovacoes/lote', 'dona', { propostas: [] })).status).toBe(
      400,
    );
    expect(await m.contar('entradas')).toBe(0);
  });
});

describe('guardiões: memória compartilhada com permissões e sem escrita direta', () => {
  it('ferramenta fora da allowlist é negada; escopo de leitura é respeitado', async () => {
    const memoria = new MemoriaEmpresa(m.db, 'emp-a');
    const meta = { entradaId: 'e', correlacaoId: 'c', hash: 'h', simulacao: false };
    const producao = new ContextoGuardiao('producao', memoria, meta);
    expect(() => producao.usar('propor_lancamento_financeiro')).toThrow(FerramentaNegadaError);
    expect(() => producao.usar('avaliar_preco')).toThrow(FerramentaNegadaError);
    await expect(memoria.paraGuardiao('conteudo').historicoPrecos('x')).rejects.toThrow(
      AcessoNegadoError,
    );
    await expect(memoria.paraGuardiao('producao').parametrosVigentes()).rejects.toThrow(
      AcessoNegadoError,
    );
    // A mesma memória é compartilhada: o que um guardião lê, os outros com permissão também leem.
    await receitaAprovada();
    const viaPlanner = await memoria.paraGuardiao('planner').listarReceitas();
    const viaPrecificacao = await memoria.paraGuardiao('precificacao').listarReceitas();
    expect(viaPlanner).toEqual(viaPrecificacao);
    expect(viaPlanner).toHaveLength(1);
  });

  it('calculadora de rendimento usa a versão vigente sem gravar', async () => {
    await receitaAprovada();
    const v = await m.db.prepare(`SELECT id FROM receita_versoes`).first<{ id: string }>();
    const antes = await m.contar('auditoria');
    const r = await m.json<{ plano: { unidadesProduzidas: number; receitasInteiras: number } }>(
      'POST',
      '/api/calculos/rendimento',
      'dona',
      { versao_id: v!.id, unidades: 15, somente_receitas_inteiras: true },
    );
    expect(r.corpo.plano).toMatchObject({ unidadesProduzidas: 20, receitasInteiras: 2 });
    expect(await m.contar('auditoria')).toBe(antes);
  });
});

describe('revalidação na execução e dependências separáveis', () => {
  it('aprovadas com a mesma versão esperada: a segunda é invalidada antes de executar (obsoleta)', async () => {
    const a = await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 2000 });
    const b = await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 2500 });
    for (const g of [a, b])
      expect((await decidir(g.propostas[0]!.id, 'aprovar', g.propostas[0]!.versao)).status).toBe(
        200,
      );
    await m.cron(3);
    expect(await m.contar('parametros_custo')).toBe(1);
    const estados = [await proposta(a.propostas[0]!.id), await proposta(b.propostas[0]!.id)].map(
      (x) => x.proposta,
    );
    expect(estados.map((e) => e.estado_decisao).sort()).toEqual(['aprovada', 'invalidada']);
    expect(estados.find((e) => e.estado_decisao === 'invalidada')!.motivo_estado).toMatch(
      /^OBSOLETA_ANTES_DA_EXECUCAO/,
    );
    expect(await m.contar('auditoria', `acao = 'proposta.invalidada'`)).toBe(1);
  });

  it('custo de insumo novo confirmado: cadastro e custo separáveis, executados na ordem certa', async () => {
    const semConfirmar = await enviarEProcessar(m, {
      tipo: 'preco_insumo',
      insumo: 'Leite fictício',
      preco_centavos: 600,
      conteudo: '1',
      unidade: 'L',
      data_referencia: '2026-11-20',
    });
    expect(semConfirmar.propostas).toHaveLength(0);
    expect(semConfirmar.grupo.perguntas[0]).toMatch(/não encontrado/);
    const g = await enviarEProcessar(m, {
      tipo: 'preco_insumo',
      insumo: 'Leite fictício',
      preco_centavos: 600,
      conteudo: '1',
      unidade: 'L',
      data_referencia: '2026-11-20',
      novo_confirmado: true,
      tipo_insumo: 'ingrediente',
    });
    expect(g.propostas.map((p) => `${p.agente_id}:${p.action_type}`).sort()).toEqual([
      'precificacao:custo.registrar',
      'producao:insumo.criar',
    ]);
    expect(g.dependencias).toEqual([expect.objectContaining({ inseparavel: 0 })]);
    // Aprovar só o custo, sem o cadastro: dependência não atendida.
    const custo = prop(g, 'custo.registrar');
    const s = await m.json('POST', '/api/aprovacoes/lote', 'dona', {
      propostas: [{ id: custo.id, versao: custo.versao }],
    });
    expect(JSON.stringify(s.corpo)).toContain('DEPENDENCIA_NAO_ATENDIDA');
    await aprovarGrupo(m, g);
    await m.cron(4);
    expect(await m.contar('insumos')).toBe(1);
    expect(
      await m.contar('precos_insumo', `dimensao = 'volume' AND conteudo_milesimos = 1000000`),
    ).toBe(1);
    for (const p of g.propostas)
      expect((await proposta(p.id)).proposta.estado_execucao).toBe('concluida');
  });
});
