/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, it } from 'vitest';
import { IDS_GUARDIOES, GUARDIOES, type IdGuardiao } from '@encanta/guardians';
import { PERMISSOES_POR_PERFIL, type Perfil } from '../src/auth/rbac';
import { podeNaSala } from '../src/conversas/servico';
import { ferramentasDisponiveis, executarFerramenta } from '../src/agentes/ferramentas';
import { ModeloRoteirizado } from '../src/agentes/modelo';
import { PesquisaIndisponivel } from '../src/agentes/pesquisa';
import type { ConfiguracaoAgentes } from '../src/config';
import {
  aprovarGrupo,
  criarMundo,
  enviarEProcessar,
  receitaFicticia,
  type Mundo,
} from './apoio-02a';

/**
 * Ferramenta `ver_produtos` (IA 004): LEITURA do cardápio pela permissão EXISTENTE `cardapio:ler`.
 * Interseção perfil × escopo do guardião; sem escrita; preço só para quem o filtro de saída permite;
 * busca por NOME; isolamento entre empresas; matriz RBAC inalterada.
 */
const CFG: ConfiguracaoAgentes = {
  modelo: 'roteirizado-de-teste',
  limiteNeuronsDia: 1_000_000,
  limiteChamadasDia: 100,
  neuronsEntradaPorMilhao: 31_818,
  neuronsSaidaPorMilhao: 68_182,
  maxTokensSaida: 700,
  maxPassos: 5,
  formato: 'chat',
  esforco: 'low',
  timeoutMs: 45_000,
  jsonNativo: true,
  enviarEsforco: false,
  limiteNeuronsEmpresaDia: 1_000_000,
};
let m: Mundo | undefined;
afterEach(async () => {
  await m?.fechar();
  m = undefined;
});
async function mundoComProduto(modelo?: ModeloRoteirizado) {
  m = await criarMundo(
    {},
    modelo ? { agentes: { config: CFG, modelo, pesquisa: PesquisaIndisponivel } } : {},
  );
  const g = await enviarEProcessar(
    m,
    receitaFicticia({
      nome: 'Trufa de Maracujá Teste',
      produto: { nome: 'Trufa de Maracujá Teste' },
      preco_venda_centavos: 1450,
    }),
  );
  await aprovarGrupo(m, g);
  const preco = g.propostas.find((p) => p.individual === 1)!;
  const r = await m.json('POST', `/api/aprovacoes/propostas/${preco.id}/decisao`, 'dona', {
    acao: 'aprovar',
    versao: preco.versao,
  });
  expect(r.status).toBe(200);
  await m.cron(3);
  return m;
}
const get = async (u: string, caminho: string) => await m!.json<any>('GET', caminho, u);

describe('GET /api/memoria/produtos — permissão existente cardapio:ler, somente leitura', () => {
  it('proprietária: lista por NOME (busca parcial, sem acento) com o preço vigente e o id do produto', async () => {
    await mundoComProduto();
    const r = await get('dona', '/api/memoria/produtos?busca=maracuja');
    expect(r.status).toBe(200);
    expect(r.corpo.produtos).toHaveLength(1);
    expect(r.corpo.produtos[0]).toMatchObject({
      nome: 'Trufa de Maracujá Teste',
      preco_venda_centavos: 1450,
    });
    expect(typeof r.corpo.produtos[0].id).toBe('string');
    expect((await get('dona', '/api/memoria/produtos')).corpo.produtos).toHaveLength(1);
    expect((await get('dona', '/api/memoria/produtos?busca=inexistente')).corpo.produtos).toEqual(
      [],
    );
  });

  it('Atendimento (tem cardapio:ler): vê os NOMES, mas NÃO o preço de venda', async () => {
    await mundoComProduto();
    const r = await get('dev-atendimento', '/api/memoria/produtos');
    expect(r.status).toBe(200);
    expect(r.corpo.produtos[0].nome).toBe('Trufa de Maracujá Teste');
    expect(JSON.stringify(r.corpo)).not.toMatch(/1450|preco_venda/);
  });

  it('Produção e Marketing (sem cardapio:ler): 403; sem identidade: 401; outra empresa: nada', async () => {
    await mundoComProduto();
    expect((await get('dev-producao', '/api/memoria/produtos')).status).toBe(403);
    expect((await get('dev-marketing', '/api/memoria/produtos')).status).toBe(403);
    expect((await get('inexistente', '/api/memoria/produtos')).status).toBe(401);
    const b = await get('dona-b', '/api/memoria/produtos');
    expect(b.status).toBe(200);
    expect(b.corpo.produtos).toEqual([]);
  });

  it('não existe escrita: POST, PUT, PATCH e DELETE não alteram nada (404/405) e o produto segue igual', async () => {
    await mundoComProduto();
    for (const met of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const r = await m!.req(met, '/api/memoria/produtos', 'dona', {
        nome: 'x',
        preco_venda_centavos: 1,
      });
      expect([404, 405]).toContain(r.status);
    }
    expect(await m!.contar('produtos')).toBe(1);
    expect(await m!.contar('precos_produto', 'preco_centavos = 1450')).toBe(1);
  });

  it('a matriz RBAC NÃO mudou: cardapio:ler segue só da proprietária e do Atendimento', () => {
    const com = (p: Perfil) => PERMISSOES_POR_PERFIL[p].includes('cardapio:ler');
    expect({
      proprietaria: com('proprietaria'),
      atendimento: com('atendimento'),
      producao: com('producao'),
      marketing: com('marketing'),
    }).toEqual({
      proprietaria: true,
      atendimento: true,
      producao: false,
      marketing: false,
    });
    expect(PERMISSOES_POR_PERFIL.producao).toHaveLength(11);
    expect(PERMISSOES_POR_PERFIL.atendimento).toEqual([
      'sessao:ler',
      'clientes:ler',
      'pedidos:ler',
      'pedidos:valores',
      'cardapio:ler',
    ]);
    expect(PERMISSOES_POR_PERFIL.marketing).toEqual([
      'sessao:ler',
      'conteudo:ler',
      'campanhas:ler',
    ]);
  });
});

describe('ferramenta ver_produtos: interseção perfil × escopo do guardião', () => {
  const tem = (g: IdGuardiao, p: Perfil) =>
    ferramentasDisponiveis(g, p).some((f) => f.nome === 'ver_produtos');
  it('só os guardiões com o escopo cardapio recebem a ferramenta, e só para perfis com cardapio:ler', () => {
    const comEscopo = IDS_GUARDIOES.filter((g) =>
      (GUARDIOES[g].leitura as readonly string[]).includes('cardapio'),
    );
    expect(comEscopo.sort()).toEqual(['atendimento', 'conteudo', 'precificacao', 'vendas']);
    for (const g of IDS_GUARDIOES) {
      // proprietária: todas as salas; demais perfis: só as salas a que o perfil tem acesso (regra D1)
      expect([g, 'proprietaria', tem(g, 'proprietaria')]).toEqual([
        g,
        'proprietaria',
        comEscopo.includes(g),
      ]);
      expect([g, 'atendimento', tem(g, 'atendimento')]).toEqual([
        g,
        'atendimento',
        comEscopo.includes(g) && podeNaSala('atendimento', g),
      ]);
      expect([g, 'producao', tem(g, 'producao')]).toEqual([g, 'producao', false]);
      expect([g, 'marketing', tem(g, 'marketing')]).toEqual([g, 'marketing', false]);
    }
  });
  it('é uma ferramenta de LEITURA (nunca proposta, cálculo ou escrita)', () => {
    const f = ferramentasDisponiveis('vendas', 'proprietaria').find(
      (x) => x.nome === 'ver_produtos',
    )!;
    expect(f.tipo).toBe('leitura');
    expect(f.escopos).toEqual(['cardapio']);
  });
  it('perfil sem permissão ou guardião sem escopo: a execução é NEGADA pelo servidor (sem tocar no banco)', async () => {
    await mundoComProduto();
    const ctx = (guardiao: IdGuardiao, perfil: Perfil, ident: string) =>
      ({
        usuario: { tipo: 'usuario', id: ident, perfil, empresaId: 'emp-a' },
        guardiao,
        interno: async () => {
          throw new Error('não deveria chamar a API');
        },
        pesquisa: PesquisaIndisponivel,
        chaveBase: 'x',
        lembrar: async () => undefined,
        consultarGuardiao: async () => '',
      }) as any;
    for (const [g, p] of [
      ['financeiro', 'proprietaria'],
      ['producao', 'proprietaria'],
      ['vendas', 'producao'],
      ['conteudo', 'marketing'],
    ] as const) {
      const r = await executarFerramenta(ctx(g, p, 'u'), 'ver_produtos', {});
      expect([g, p, r.estado]).toEqual([g, p, 'negada']);
    }
  });
  it('argumentos extras são recusados (busca é o único parâmetro) e a rota é só GET', async () => {
    await mundoComProduto();
    const f = ferramentasDisponiveis('vendas', 'proprietaria').find(
      (x) => x.nome === 'ver_produtos',
    )!;
    expect(f.parametros.safeParse({ busca: 'trufa' }).success).toBe(true);
    expect(f.parametros.safeParse({ nome: 'x', preco: 1 }).success).toBe(false);
    expect(f.parametros.safeParse({ busca: '' }).success).toBe(false);
  });
});

describe('Estrategista usa ver_produtos → simular_promocao sem conhecer identificadores', () => {
  it('encadeia pelo NOME: o id vem do resultado da ferramenta; rastro com as duas consultas; nenhuma gravação', async () => {
    const modelo = new ModeloRoteirizado([
      JSON.stringify({
        acao: 'usar_ferramenta',
        ferramenta: 'ver_produtos',
        argumentos: { busca: 'trufa' },
      }),
      (p: any) => {
        const texto = p.mensagens.map((x: any) => x.conteudo).join('\n');
        const id = /"id":"([^"]+)","nome":"Trufa/.exec(texto)?.[1] ?? 'nao-achou';
        return JSON.stringify({
          acao: 'usar_ferramenta',
          ferramenta: 'simular_promocao',
          argumentos: { produto_id: id, preco_promocional_centavos: 1160, quantidade: 20 },
        });
      },
      JSON.stringify({
        acao: 'responder',
        texto: 'Simulei a promoção da Trufa.',
        fontes: [{ tipo: 'banco', detalhe: 'ver_produtos e simular_promocao' }],
        numeros: [],
      }),
    ]);
    await mundoComProduto(modelo);
    const antes = await m!.contar('precos_produto');
    const c = (await m!.json<any>('POST', '/api/conversas', 'dona', { sala: 'vendas' })).corpo.id;
    await m!.json('POST', `/api/conversas/${c}/mensagens`, 'dona', {
      texto: 'Vale a pena promover a trufa a 20% off?',
      chave_idempotencia: 'chave-ver-produtos-01',
    });
    await m!.cron(3);
    const r = (await m!.json<any>('GET', `/api/conversas/${c}`, 'dona')).corpo.mensagens.at(
      -1,
    ).resposta;
    expect(r.estado).toBe('respondida');
    expect(r.acoes.map((a: any) => `${a.nome}:${a.estado}`)).toEqual([
      'ver_produtos:ok',
      'simular_promocao:ok',
    ]);
    expect(await m!.contar('precos_produto')).toBe(antes);
    expect(JSON.stringify(modelo.pedidos[1]!.mensagens)).toContain('1450');
  });
});

describe('unidades legíveis (servidor) e dicas de erro', () => {
  it('textoDeMilesimos: massa (g/kg), volume (ml/l) e unidades; decimais exatos; sem milésimos soltos', async () => {
    const { textoDeMilesimos } = await import('../src/agentes/ferramentas');
    expect(textoDeMilesimos(1_000_000, 'massa')).toBe('1 kg');
    expect(textoDeMilesimos(3_000_000, 'massa')).toBe('3 kg');
    expect(textoDeMilesimos(2_500_000, 'massa')).toBe('2,5 kg');
    expect(textoDeMilesimos(250_000, 'massa')).toBe('250 g');
    expect(textoDeMilesimos(1_500, 'massa')).toBe('1,5 g');
    expect(textoDeMilesimos(10_000, 'unidade')).toBe('10 un');
    expect(textoDeMilesimos(500, 'unidade')).toBe('0,5 un');
    expect(textoDeMilesimos(750_000, 'volume')).toBe('750 ml');
    expect(textoDeMilesimos(1_250_000, 'volume')).toBe('1,25 l');
    expect(textoDeMilesimos(0, 'massa')).toBe('0 g');
    expect(textoDeMilesimos(5, 'cor')).toBeNull();
    expect(textoDeMilesimos(Number.NaN, 'massa')).toBeNull();
  });
  it('legibilizar: acrescenta _legivel e insumo_nome sem remover nem alterar nenhum campo', async () => {
    const { legibilizar } = await import('../src/agentes/ferramentas');
    const cad = new Map([['i1', { nome: 'Mistura fictícia', dimensao: 'massa' }]]);
    const original = {
      itens: [
        {
          item_tipo: 'insumo',
          item_id: 'i1',
          fisico_milesimos: 3_000_000,
          reservado_milesimos: 0,
          nulo: null,
        },
      ],
    };
    const r = legibilizar(original, cad) as any;
    expect(r.itens[0]).toMatchObject({
      item_id: 'i1',
      fisico_milesimos: 3_000_000,
      fisico_legivel: '3 kg',
      reservado_legivel: '0 g',
      insumo_nome: 'Mistura fictícia',
      nulo: null,
    });
    expect(original.itens[0]).not.toHaveProperty('fisico_legivel');
    // com dimensão no próprio objeto (itens da receita) e sem cadastro
    const rec = legibilizar({
      itens: [{ insumo_nome: 'Pote', quantidade_milesimos: 10_000, dimensao: 'unidade' }],
    }) as any;
    expect(rec.itens[0].quantidade_legivel).toBe('10 un');
    // sem dimensão conhecida: nada é inventado
    expect(legibilizar({ saldo_milesimos: 5 })).toEqual({ saldo_milesimos: 5 });
  });
  it('o Mestre recebe estoque com nome e unidade prontos (a unidade vem do cadastro, só com o escopo receitas)', async () => {
    const modelo = new ModeloRoteirizado([
      JSON.stringify({ acao: 'usar_ferramenta', ferramenta: 'ver_estoque', argumentos: {} }),
      JSON.stringify({ acao: 'responder', texto: 'ok', fontes: [], numeros: [] }),
    ]);
    await mundoComProduto(modelo);
    const g = await enviarEProcessar(m!, {
      tipo: 'compra',
      fornecedor: 'Atacado Fictício',
      novo_fornecedor_confirmado: true,
      numero: '601',
      serie: '1',
      data_compra: '2027-01-10',
      total_centavos: 3000,
      pagamento: { forma: 'pix fictício' },
      itens: [
        {
          insumo: 'Mistura fictícia',
          quantidade: '2',
          unidade: 'kg',
          preco_total_centavos: 3000,
          validade: '2027-03-01',
          conservacao_adequada: true,
        },
      ],
    });
    await aprovarGrupo(m!, g);
    const c = (await m!.json<any>('POST', '/api/conversas', 'dona', { sala: 'producao' })).corpo.id;
    await m!.json('POST', `/api/conversas/${c}/mensagens`, 'dona', {
      texto: 'Como está o estoque?',
      chave_idempotencia: 'chave-legivel-0001',
    });
    await m!.cron(3);
    const prompt = JSON.stringify(modelo.pedidos[1]!.mensagens);
    expect(prompt).toContain('fisico_legivel');
    expect(prompt).toContain('2 kg');
    expect(prompt).toContain('Mistura fictícia');
    // Estoque lido por um guardião SEM o escopo receitas não busca o cadastro (nome/unidade não vêm)
    const ctxSemReceitas: string[] = [];
    const ctx = {
      usuario: { tipo: 'usuario', id: 'u', perfil: 'proprietaria', empresaId: 'emp-a' },
      guardiao: 'vendas',
      interno: async (_u: unknown, _m: string, caminho: string) => {
        ctxSemReceitas.push(caminho);
        return {
          status: 200,
          json: { itens: [{ item_tipo: 'insumo', item_id: 'x', fisico_milesimos: 1000 }] },
        };
      },
      pesquisa: PesquisaIndisponivel,
      chaveBase: 'k',
      lembrar: async () => undefined,
      consultarGuardiao: async () => '',
    } as any;
    const r = await executarFerramenta(ctx, 'ver_estoque', {});
    expect(r.estado).toBe('ok');
    expect(ctxSemReceitas).toEqual(['/api/estoque']);
  });
  it('erros de id trazem a dica para o modelo corrigir (sem expor o corpo do erro)', async () => {
    const { dicaDeErro } = await import('../src/agentes/ferramentas');
    expect(dicaDeErro('ver_receita', 404)).toMatch(/da RECEITA.*listar_receitas/);
    expect(dicaDeErro('calcular_ficha_tecnica', 404)).toMatch(/versao_vigente_id/);
    expect(dicaDeErro('listar_lotes', 404)).toMatch(/campo "id"/);
    expect(dicaDeErro('ver_receita', 500)).toBe('');
    expect(dicaDeErro('ver_receita', 403)).toBe('');
  });
});
