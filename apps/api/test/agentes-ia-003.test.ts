/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, it } from 'vitest';
import { IDS_GUARDIOES, GUARDIOES } from '@encanta/guardians';
import { ModeloRoteirizado, type ModeloGenerativo, type PedidoModelo } from '../src/agentes/modelo';
import type { DependenciasAgentes } from '../src/agentes/manipulador';
import { PesquisaIndisponivel } from '../src/agentes/pesquisa';
import type { ConfiguracaoAgentes } from '../src/config';
import { compactarDados, ferramentasDisponiveis } from '../src/agentes/ferramentas';
import { personaDe } from '../src/agentes/persona';
import { criarMundo, type Mundo } from './apoio-02a';

/**
 * Integração IA 003: eficiência e calibração dos Guardiões (consultas em lote, orçamento das
 * consultas entre Guardiões, resultados enxutos, orientação de especialista). Modelo ROTEIRIZADO:
 * prova o backend, não a qualidade das respostas (essa é medida em chamadas reais fora do CI).
 */
const CFG: ConfiguracaoAgentes = {
  modelo: 'roteirizado-de-teste',
  limiteNeuronsDia: 1_000_000,
  limiteChamadasDia: 100,
  neuronsEntradaPorMilhao: 31_818,
  neuronsSaidaPorMilhao: 68_182,
  maxTokensSaida: 700,
  maxPassos: 5,
  formato: 'responses',
  esforco: 'low',
  timeoutMs: 45_000,
  jsonNativo: false,
  enviarEsforco: true,
  limiteNeuronsEmpresaDia: 1_000_000,
};
let m: Mundo | undefined;
let seq = 0;
afterEach(async () => {
  await m?.fechar();
  m = undefined;
});
const ferramenta = (nome: string, argumentos: Record<string, unknown> = {}) =>
  JSON.stringify({ acao: 'usar_ferramenta', ferramenta: nome, argumentos });
const responder = (texto: string, fontes: any[] = [], numeros: any[] = []) =>
  JSON.stringify({ acao: 'responder', texto, fontes, numeros });
async function mundo(
  resp: ConstructorParameters<typeof ModeloRoteirizado>[0] | ModeloGenerativo,
  cfg: Partial<ConfiguracaoAgentes> = {},
) {
  const modelo: ModeloGenerativo =
    Array.isArray(resp) || typeof resp === 'string'
      ? new ModeloRoteirizado(resp as any)
      : (resp as ModeloGenerativo);
  const agentes: DependenciasAgentes = {
    config: { ...CFG, ...cfg },
    modelo,
    pesquisa: PesquisaIndisponivel,
  };
  m = await criarMundo({}, { agentes });
  return { modelo: modelo as ModeloRoteirizado };
}
const j = async (u: string, met: string, c: string, b?: unknown) =>
  (await m!.json<any>(met, c, u, b)).corpo;
const conversa = async (u: string, sala: string) =>
  (await j(u, 'POST', '/api/conversas', { sala })).id as string;
const falar = async (u: string, conv: string, texto: string) => {
  const r = await m!.json<any>('POST', `/api/conversas/${conv}/mensagens`, u, {
    texto,
    chave_idempotencia: `chave-${String(++seq).padStart(10, '0')}`,
  });
  expect(r.status).toBe(202);
  await m!.cron(3);
};
const ultima = async (u: string, conv: string) =>
  (await j(u, 'GET', `/api/conversas/${conv}`)).mensagens.at(-1).resposta;
const prompt = (p: PedidoModelo) => p.mensagens.map((x) => x.conteudo).join('\n');

const lote = (...c: [string, Record<string, unknown>?][]) =>
  JSON.stringify({
    acao: 'usar_ferramentas',
    chamadas: c.map(([ferramenta, argumentos]) => ({ ferramenta, argumentos: argumentos ?? {} })),
  });

describe('consultas em lote: menos chamadas ao modelo, mesmas conferências por ferramenta', () => {
  it('3 consultas independentes no mesmo passo = 2 chamadas ao modelo (e não 4)', async () => {
    const { modelo } = await mundo([
      lote(['ver_estoque'], ['listar_lotes'], ['ver_alertas_de_estoque']),
      responder('Estoque conferido.', [{ tipo: 'banco', detalhe: 'estoque e lotes' }]),
    ]);
    const c = await conversa('dona', 'producao');
    await falar('dona', c, 'Como está o estoque?');
    const r = await ultima('dona', c);
    expect(r.estado).toBe('respondida');
    expect(r.acoes.map((a: any) => `${a.nome}:${a.estado}`)).toEqual([
      'ver_estoque:ok',
      'listar_lotes:ok',
      'ver_alertas_de_estoque:ok',
    ]);
    expect(modelo.pedidos).toHaveLength(2);
    // os três resultados voltam ao modelo numa só mensagem
    const volta = prompt(modelo.pedidos[1]!);
    expect(volta).toContain('RESULTADO_DA_FERRAMENTA ver_estoque');
    expect(volta).toContain('RESULTADO_DA_FERRAMENTA listar_lotes');
    expect(volta).toContain('RESULTADO_DA_FERRAMENTA ver_alertas_de_estoque');
  });

  it('cada ferramenta do lote passa pelas MESMAS conferências: não autorizada é negada, as demais seguem', async () => {
    await mundo([
      lote(['ver_estoque'], ['ver_contas'], ['listar_lotes']),
      responder('Só posso falar de estoque.', []),
    ]);
    const c = await conversa('dona', 'producao'); // Mestre das Receitas não tem ver_contas
    await falar('dona', c, 'Estoque e contas?');
    const r = await ultima('dona', c);
    expect(r.acoes.map((a: any) => `${a.nome}:${a.estado}`)).toEqual([
      'ver_estoque:ok',
      'ver_contas:negada',
      'listar_lotes:ok',
    ]);
  });

  it('o lote tem no máximo 3 chamadas; mais que isso é saída inválida (reparo e falha explícita)', async () => {
    await mundo([
      lote(['ver_estoque'], ['listar_lotes'], ['ver_alertas_de_estoque'], ['listar_receitas']),
    ]);
    const c = await conversa('dona', 'producao');
    await falar('dona', c, 'oi');
    expect(await ultima('dona', c)).toMatchObject({ estado: 'falhou', erro: 'JSON_INVALIDO' });
  });

  it('chamada repetida dentro do lote não é executada de novo', async () => {
    await mundo([lote(['ver_estoque'], ['ver_estoque']), responder('ok', [])]);
    const c = await conversa('dona', 'producao');
    await falar('dona', c, 'oi');
    const r = await ultima('dona', c);
    expect(r.acoes.filter((a: any) => a.nome === 'ver_estoque')).toHaveLength(1);
  });
});

describe('consultas entre Guardiões: orçamento próprio e sem estourar o turno', () => {
  it('a consulta custa no máximo 3 chamadas; passando disso o consultado falha e o consultante segue', async () => {
    const { modelo } = await mundo([
      ferramenta('consultar_guardiao', { guardiao: 'precificacao', pergunta: 'Qual o custo?' }),
      // consultado: 4 consultas seguidas (sem responder) -> estoura as 3 chamadas da consulta
      ferramenta('listar_receitas'),
      ferramenta('listar_insumos'),
      ferramenta('listar_compras'),
      // volta ao consultante
      responder('Não consegui o custo agora; me diga o que já sabe.', [
        { tipo: 'hipotese', detalhe: 'sem dados' },
      ]),
    ]);
    const c = await conversa('dona', 'vendas');
    await falar('dona', c, 'Vale a pena promover a trufa?');
    const r = await ultima('dona', c);
    expect(r.estado).toBe('respondida');
    expect(r.acoes.find((a: any) => a.nome === 'consultar_guardiao')?.estado).toBe('indisponivel');
    // 1 (consultante) + 3 (consultado) + 1 (consultante responde) = 5, nunca perto de 10
    expect(modelo.pedidos).toHaveLength(5);
  });

  it('o consultado é orientado a responder curto e não recebe a orientação de trabalho do consultante', async () => {
    const { modelo } = await mundo([
      ferramenta('consultar_guardiao', { guardiao: 'financeiro', pergunta: 'Como está o caixa?' }),
      responder('Sem contas cadastradas.', [{ tipo: 'hipotese', detalhe: 'nada consultado' }]),
      responder('O Protetor diz que não há contas.', [{ tipo: 'hipotese', detalhe: 'consulta' }]),
    ]);
    const c = await conversa('dona', 'planner');
    await falar('dona', c, 'Pergunte ao Protetor do Tesouro.');
    const sub = prompt(modelo.pedidos[1]!);
    expect(sub).toContain('máximo 600 caracteres');
    expect(sub).toContain('Outro guardião está consultando você');
    expect(sub).not.toContain('COMO VOCÊ TRABALHA');
  });
});

describe('resultados enxutos sem mudar o significado', () => {
  it('textos longos são cortados; listas grandes mostram quantos itens foram omitidos', () => {
    const r = compactarDados({
      t: 'x'.repeat(500),
      l: Array.from({ length: 50 }, (_, i) => i),
    }) as any;
    expect(r.t.length).toBe(301);
    expect(r.l).toHaveLength(41);
    expect(r.l.at(-1)).toEqual({ _itens_omitidos: 10 });
  });
  it('null (desconhecido), zero, lista vazia ("nada falta") e texto vazio são preservados', () => {
    const o = { custo: null, qtd: 0, faltantes: [], nota: '' };
    expect(compactarDados(o)).toEqual(o);
  });
});

describe('calibração: orientação de especialista, sem respostas fixas', () => {
  it('cada Guardião tem uma orientação de trabalho própria, distinta e que cita só ferramentas que ele pode ter', () => {
    const guias = IDS_GUARDIOES.map((g) => personaDe(g).guia);
    expect(new Set(guias).size).toBe(7);
    const todas = new Set(
      IDS_GUARDIOES.flatMap((g) => ferramentasDisponiveis(g, 'proprietaria').map((f) => f.nome)),
    );
    for (const g of IDS_GUARDIOES) {
      const meus = new Set(ferramentasDisponiveis(g, 'proprietaria').map((f) => f.nome));
      for (const nome of personaDe(g).guia.match(/\b[a-z]+_[a-z_]+\b/g) ?? [])
        if (todas.has(nome)) expect([g, nome, meus.has(nome)]).toEqual([g, nome, true]);
    }
  });
  it.each(IDS_GUARDIOES)(
    '%s: o prompt traz papel, orientação, regras do servidor, formato e economia',
    async (g) => {
      const { modelo } = await mundo([responder('Olá!', [])]);
      const c = await conversa('dona', g);
      await falar('dona', c, 'Oi');
      const p = prompt(modelo.pedidos[0]!);
      expect(p).toContain(`Você é ${GUARDIOES[g].titulo}`);
      expect(p).toContain(`COMO VOCÊ TRABALHA: ${personaDe(g).guia}`);
      expect(p).toContain('Nunca peça nem escreva IDs internos');
      expect(p).toContain('usar_ferramentas');
      expect(p).toContain('ECONOMIA');
    },
  );
  it('o prompt informa a data de HOJE (fuso da empresa), o período padrão e a regra dos milésimos', async () => {
    const { modelo } = await mundo([responder('Olá!', [])]);
    const c = await conversa('dona', 'financeiro');
    await falar('dona', c, 'Como está o caixa?');
    const p = prompt(modelo.pedidos[0]!);
    expect(p).toMatch(/HOJE: 2027-01-1[56] /);
    expect(p).toContain('use o mês corrente');
    expect(p).toContain('terminados em _legivel');
    expect(p).toContain('até cerca de 150 palavras');
  });
  it('o prompt fixo ficou enxuto: nenhum Guardião passa de 9.000 caracteres (era 5.700–7.400 + ferramentas)', async () => {
    for (const g of IDS_GUARDIOES) {
      const { modelo } = await mundo([responder('Olá!', [])]);
      const c = await conversa('dona', g);
      await falar('dona', c, 'Oi');
      expect(modelo.pedidos[0]!.mensagens[0]!.conteudo.length, g).toBeLessThan(9000);
      await m!.fechar();
      m = undefined;
    }
  }, 120_000);
});
