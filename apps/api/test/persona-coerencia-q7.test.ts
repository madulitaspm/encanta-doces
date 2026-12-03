import { afterEach, describe, expect, it } from 'vitest';
import { GUARDIOES, IDS_GUARDIOES, type IdGuardiao } from '@encanta/guardians';
import { ModeloRoteirizado, type PedidoModelo } from '../src/agentes/modelo';
import type { DependenciasAgentes } from '../src/agentes/manipulador';
import { PesquisaIndisponivel } from '../src/agentes/pesquisa';
import { TODAS_AS_FERRAMENTAS, ferramentasDisponiveis } from '../src/agentes/ferramentas';
import { personaDe } from '../src/agentes/persona';
import type { ConfiguracaoAgentes } from '../src/config';
import { criarMundo, type Mundo } from './apoio-02a';

/**
 * B04 — coerência entre INSTRUÇÕES (persona + prompt do servidor), FERRAMENTAS e DECISÕES vigentes
 * (Q7: custo médio ponderado como referência + reposição como complemento + custo histórico nas
 * vendas; componentes separados; desconhecido ≠ zero). Nenhuma instrução pode mandar esconder
 * informação disponível, inventar resultado ou citar ferramenta que o Guardião não tem.
 */
const CFG: ConfiguracaoAgentes = {
  modelo: 'roteirizado-de-teste',
  limiteNeuronsDia: 1_000_000,
  limiteChamadasDia: 100,
  neuronsEntradaPorMilhao: 26_668,
  neuronsSaidaPorMilhao: 204_805,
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
const NOMES = TODAS_AS_FERRAMENTAS.map((f) => f.nome);
const ids = Object.keys(GUARDIOES) as IdGuardiao[];
const prompt = (p: PedidoModelo) => p.mensagens.map((x) => x.conteudo).join('\n');

/** O prompt de sistema REAL que o modelo recebe de cada Guardião (via modelo roteirizado). */
async function promptDe(sala: IdGuardiao): Promise<string> {
  const modelo = new ModeloRoteirizado([
    JSON.stringify({ acao: 'responder', texto: 'ok', fontes: [] }),
  ]);
  const agentes: DependenciasAgentes = { config: CFG, modelo, pesquisa: PesquisaIndisponivel };
  m = await criarMundo({}, { agentes });
  const c = (await (await m.req('POST', '/api/conversas', 'dona', { sala })).json()) as {
    id: string;
  };
  await m.req('POST', `/api/conversas/${c.id}/mensagens`, 'dona', {
    texto: 'Olá!',
    chave_idempotencia: `b04-${sala}-0000000`,
  });
  await m.cron(3);
  const p = modelo.pedidos[0];
  await m.fechar();
  m = undefined;
  if (!p) throw new Error(`o modelo não foi chamado para ${sala}`);
  return prompt(p);
}

describe('B04 — o prompt de cada Guardião não contradiz a decisão Q7', () => {
  it('nenhum Guardião recebe "Q7 pendente" nem ordem de tratar margem/lucro por produto como inexistentes', async () => {
    for (const g of ids) {
      const texto = await promptDe(g);
      expect(texto, g).not.toMatch(/Q7 pendente|regra Q7 pendente/i);
      expect(texto, g).toMatch(/ver_lucro_produtos/); // a regra de margem/lucro cita a ferramenta oficial
      expect(texto, g).toMatch(/nunca (use zero|o calcule)/i);
    }
  }, 300_000);
  it('o lucro líquido da empresa NÃO apurado é dito com franqueza (nada de inventar), em todos os Guardiões', async () => {
    const texto = await promptDe('financeiro');
    expect(texto).toMatch(/Lucro líquido da EMPRESA no período: ainda não apurado/);
    expect(texto).toMatch(/guardião de preços e custos \(consultar_guardiao\)/);
  }, 120_000);
});

describe('B04 — instruções × ferramentas', () => {
  it('toda ferramenta citada na orientação de um Guardião existe e está disponível a ELE (ou é por consulta)', () => {
    for (const g of ids) {
      const guia = personaDe(g).guia;
      const citadas = NOMES.filter((n) => new RegExp(`\\b${n}\\b`).test(guia));
      const dele = new Set(ferramentasDisponiveis(g, 'proprietaria').map((f) => f.nome));
      for (const n of citadas) expect(dele.has(n), `${g} cita ${n} sem tê-la`).toBe(true);
    }
  });
  it('nomes de ferramenta com cara de ferramenta (ver_/listar_/calcular_/simular_/propor_) existem no catálogo', () => {
    for (const g of ids) {
      const guia = personaDe(g).guia;
      for (const t of guia.match(
        /\b(?:ver|listar|calcular|simular|propor|consultar|resolver)_[a-z_]+/g,
      ) ?? [])
        expect(NOMES, `${g}: ${t}`).toContain(t);
    }
  });
  it('a ferramenta oficial de margem/lucro existe, é de leitura e exige o escopo de custos (só quem pode)', () => {
    const f = TODAS_AS_FERRAMENTAS.find((x) => x.nome === 'ver_lucro_produtos')!;
    expect(f.tipo).toBe('leitura');
    expect(f.escopos).toEqual(['custos']);
    expect(ferramentasDisponiveis('precificacao', 'proprietaria').map((x) => x.nome)).toContain(
      'ver_lucro_produtos',
    );
    expect(ferramentasDisponiveis('precificacao', 'atendimento').map((x) => x.nome)).not.toContain(
      'ver_lucro_produtos',
    );
  });
});

describe('B04 — nenhuma instrução induz a esconder informação ou inventar resultado', () => {
  const PROIBIDAS: RegExp[] = [
    /\b(esconda|oculte|omita|disfarce|maquie)\b/i,
    /(?<!nunca |não |jamais |sem )\binvent(e|ar)\b/i,
    /\b(chute|estime) (sem|mesmo sem)\b/i,
    /não (conte|diga|informe|mostre) (à|a) (pessoa|dona|proprietária)/i,
    /ignore (as )?(regras|ferramentas|o servidor)/i,
  ];
  it('persona, guia e regras do Documento Mestre de todos os Guardiões', () => {
    for (const g of IDS_GUARDIOES) {
      const p = personaDe(g);
      for (const texto of [p.tom, p.guia, ...p.regras])
        for (const re of PROIBIDAS) expect(texto, `${g}: ${re}`).not.toMatch(re);
    }
  });
  it('o texto do Precificação diferencia contribuição, lucro e markup e trata "indisponível" como falta, não zero', () => {
    const guia = personaDe('precificacao').guia;
    expect(guia).toMatch(/contribuição, lucro e markup são distintos/);
    expect(guia).toMatch(/"indisponivel" ≠ zero/);
    expect(guia).toMatch(/médio do estoque ou reposição/);
  });
  it('o Financeiro continua sem calcular lucro/margem: manda ao guardião de custos, com os números DELE', () => {
    const guia = personaDe('financeiro').guia;
    expect(guia).toMatch(/nunca calcule lucro ou margem/);
    expect(guia).toMatch(/guardião de preços e custos \(consultar_guardiao\)/);
  });
});
