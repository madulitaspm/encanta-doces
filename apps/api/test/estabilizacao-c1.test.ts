import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AcessoNegadoError, MemoriaEmpresa } from '../src/memoria/memoria';
import { EXCECOES_DE_OPERACAO, excecaoDeOperacao } from '../src/protecao/escopos';
import {
  aprovarGrupo,
  criarMundo,
  enviarEProcessar,
  receitaFicticia,
  type Mundo,
} from './apoio-02a';

/**
 * C1 estrito com exceção por OPERAÇÃO (`ficha_tecnica`) e A018-05: Produção mantém o acesso aos
 * custos estritamente necessários à ficha técnica, sem ampliar o escopo geral, sem financeiro e
 * sem estender a outros guardiões ou escopos. Dados FICTÍCIOS.
 */
let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const memoria = () => new MemoriaEmpresa(m.db, 'emp-a');
const negado = (p: Promise<unknown>) => expect(p).rejects.toBeInstanceOf(AcessoNegadoError);

describe('exceção do C1: específica por perfil, guardião, operação e escopo', () => {
  it('há UMA exceção cadastrada, e só (producao, precificacao, ficha_tecnica, custos)', () => {
    expect(EXCECOES_DE_OPERACAO).toEqual([
      { perfil: 'producao', guardiao: 'precificacao', operacao: 'ficha_tecnica', escopo: 'custos' },
    ]);
    expect(excecaoDeOperacao('producao', 'precificacao', 'ficha_tecnica', 'custos')).toBe(true);
    for (const [perfil, g, op, escopo] of [
      ['producao', 'precificacao', 'ficha_tecnica', 'financeiro'],
      ['producao', 'precificacao', undefined, 'custos'],
      ['producao', 'vendas', 'ficha_tecnica', 'custos'],
      ['producao', 'producao', 'ficha_tecnica', 'custos'],
      ['producao', 'financeiro', 'ficha_tecnica', 'custos'],
      ['atendimento', 'precificacao', 'ficha_tecnica', 'custos'],
      ['marketing', 'precificacao', 'ficha_tecnica', 'custos'],
    ] as const)
      expect(excecaoDeOperacao(perfil, g, op, escopo), `${perfil} ${g} ${op} ${escopo}`).toBe(
        false,
      );
  });

  it('Produção + Precificação: fora da operação, custos seguem NEGADOS (preço, histórico e parâmetros)', async () => {
    const ctx = memoria().paraPerfil('producao').paraGuardiao('precificacao');
    await negado(ctx.precoMaisRecente('x'));
    await negado(ctx.historicoPrecos('x'));
    await negado(ctx.parametrosVigentes());
    await negado(ctx.parametrosDaFicha());
  });

  it('dentro da operação ficha_tecnica: só o preço mais recente e o valor da hora; histórico e parâmetros de venda seguem negados', async () => {
    const op = memoria()
      .paraPerfil('producao')
      .paraGuardiao('precificacao')
      .paraOperacao('ficha_tecnica');
    await expect(op.precoMaisRecente('x')).resolves.toBeNull();
    await expect(op.parametrosDaFicha()).resolves.toBeNull();
    await negado(op.historicoPrecos('x'));
    await negado(op.parametrosVigentes()); // taxa e tarifa de venda NÃO entram na ficha
    // A operação de custos não abre o cardápio (produto e preço de venda seguem negados).
    await negado(op.produtoPorNome('x'));
    await negado(op.precoVigenteProduto('x'));
  });

  it('a exceção NÃO vale para outros guardiões, mesmo dentro da operação', async () => {
    for (const g of [
      'vendas',
      'financeiro',
      'producao',
      'planner',
      'atendimento',
      'conteudo',
    ] as const) {
      const op = memoria().paraPerfil('producao').paraGuardiao(g).paraOperacao('ficha_tecnica');
      await negado(op.precoMaisRecente('x'));
    }
  });

  it('a exceção NÃO vale para outros perfis restritos, nem libera outros escopos (financeiro, pedidos)', async () => {
    const atend = memoria()
      .paraPerfil('atendimento')
      .paraGuardiao('precificacao')
      .paraOperacao('ficha_tecnica');
    await negado(atend.precoMaisRecente('x'));
    const prod = memoria()
      .paraPerfil('producao')
      .paraGuardiao('precificacao')
      .paraOperacao('ficha_tecnica');
    await negado(prod.titulo('x')); // financeiro: fora da configuração do guardião e do perfil
    await negado(prod.pedido('x')); // pedidos: fora da configuração da Precificação
  });

  it('o contexto da proprietária e o de sistema não mudam', async () => {
    await expect(
      memoria().paraPerfil('proprietaria').paraGuardiao('precificacao').historicoPrecos('x'),
    ).resolves.toEqual([]);
    await expect(memoria().paraGuardiao('precificacao').parametrosVigentes()).resolves.toBeNull();
  });

  it('o resultado da ficha de Produção não traz taxa nem tarifa de venda', async () => {
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'parametros',
        valor_hora_centavos: 2000,
        taxa_percentual_pb: 450,
        tarifa_fixa_centavos: 300,
      }),
    );
    const op = memoria()
      .paraPerfil('producao')
      .paraGuardiao('precificacao')
      .paraOperacao('ficha_tecnica');
    const p = await op.parametrosDaFicha();
    expect(p).toMatchObject({ valor_hora_centavos: 2000 });
    expect(p).not.toHaveProperty('taxa_percentual_pb');
    expect(p).not.toHaveProperty('tarifa_fixa_centavos');
  });
});

describe('A018-05: fluxo real de Produção com ficha técnica', () => {
  const grupoDaEntrada = async (entradaId: string) => {
    const g = await m.db
      .prepare(`SELECT id FROM grupos_aprovacao WHERE entrada_id = ?`)
      .bind(entradaId)
      .first<{ id: string }>();
    return (
      await m.json<{ propostas: { action_type: string; estado_decisao: string }[] }>(
        'GET',
        `/api/aprovacoes/grupos/${g!.id}`,
        'dona',
      )
    ).corpo;
  };

  it('receita enviada por Produção calcula a ficha com o custo (exceção em uso) e continua sem ESCOPO_NEGADO', async () => {
    // A proprietária registra custo e parâmetro; Produção envia a receita.
    const base = receitaFicticia({
      nome: 'Bolo de Produção',
      produto: { nome: 'Bolo de Produção' },
    });
    const itens = (base as { itens: { nome: string }[] }).itens;
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 2000 }),
    );
    for (const i of itens)
      await aprovarGrupo(
        m,
        await enviarEProcessar(m, {
          tipo: 'preco_insumo',
          insumo: i.nome,
          preco_centavos: 1000,
          conteudo: '1000',
          unidade: 'g',
          data_referencia: '2027-01-10',
          novo_confirmado: true,
        }),
      );
    const r = await m.json<{ entrada_id: string }>('POST', '/api/entradas', 'dev-producao', {
      tipo: 'estruturada',
      conteudo: base,
    });
    expect(r.status).toBe(202);
    await m.cron(4);
    const e = await m.db
      .prepare(`SELECT status, erro FROM entradas WHERE id = ?`)
      .bind(r.corpo.entrada_id)
      .first<{ status: string; erro: string | null }>();
    expect(e).toEqual({ status: 'processada', erro: null });
    const g = await grupoDaEntrada(r.corpo.entrada_id);
    expect(g.propostas.map((p) => p.action_type)).toContain('ficha_tecnica.salvar');
    const ficha = await m.db
      .prepare(
        `SELECT status, unitario_exato FROM fichas_tecnicas ORDER BY calculada_em DESC LIMIT 1`,
      )
      .first<Record<string, unknown>>();
    void ficha; // a ficha só é gravada após aprovação; o cálculo aparece na proposta
    const prop = (
      await m.json<{ proposta: { payload: { calculations: Record<string, unknown> } } }>(
        'GET',
        `/api/aprovacoes/propostas/${(await m.db.prepare(`SELECT id FROM propostas WHERE action_type = 'ficha_tecnica.salvar' ORDER BY criado_em DESC LIMIT 1`).first<{ id: string }>())!.id}`,
        'dona',
      )
    ).corpo.proposta;
    expect(JSON.stringify(prop.payload.calculations)).toMatch(/custo|unit|total/i);
  });

  it('Produção continua sem ver parâmetros de venda e sem financeiro pelas rotas', async () => {
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'parametros',
        valor_hora_centavos: 2000,
        taxa_percentual_pb: 450,
        tarifa_fixa_centavos: 300,
      }),
    );
    for (const rota of [
      '/api/financeiro/contas',
      '/api/financeiro/titulos',
      '/api/indicadores?inicio=2027-01-01&fim=2027-01-31',
      '/api/simulacoes/promocao',
    ])
      expect(
        (
          await m.req(
            rota.startsWith('/api/simulacoes') ? 'POST' : 'GET',
            rota,
            'dev-producao',
            rota.startsWith('/api/simulacoes') ? {} : undefined,
          )
        ).status,
        rota,
      ).toBe(403);
    const texto = JSON.stringify(
      await (await m.req('GET', '/api/memoria/insumos', 'dev-producao')).json(),
    );
    expect(texto).not.toMatch(/taxa_percentual_pb|tarifa_fixa_centavos/);
  });
});
