import { describe, expect, it } from 'vitest';
import { IDS_GUARDIOES } from '@encanta/guardians';
import { buscarMetodos, CARTOES, cartoesDo } from '../src/conhecimento/marketing';
import { ferramentasDisponiveis } from '../src/agentes/ferramentas';

describe('conhecimento de marketing por especialidade (Marketing Skills, MIT)', () => {
  it('cobre as 13 especialidades pedidas, cada uma com origem registrada', () => {
    expect(new Set(CARTOES.map((c) => c.id)).size).toBe(13);
    for (const c of CARTOES) {
      expect(c.fonte).toContain('marketingskills@7f27586');
      expect(c.texto.length).toBeLessThan(1200);
    }
  });
  it('só Feiticeiro (conteudo), Estrategista (vendas), Mensageiro (atendimento) e Sábio (planner) recebem o método', () => {
    for (const g of IDS_GUARDIOES) {
      const tem = ferramentasDisponiveis(g, 'proprietaria').some(
        (f) => f.nome === 'consultar_metodo',
      );
      expect(tem, g).toBe(['conteudo', 'vendas', 'atendimento', 'planner'].includes(g));
      if (!tem) expect(cartoesDo(g)).toHaveLength(0);
    }
  });
  it('recupera só o necessário (até 3 cartões), por especialidade do guardião', () => {
    const a = buscarMetodos('conteudo', 'legenda para post de Instagram da Páscoa');
    expect(a.length).toBeGreaterThan(0);
    expect(a.length).toBeLessThanOrEqual(2);
    expect(buscarMetodos('atendimento', 'cliente achou caro, objeção de preço')[0]?.id).toBe(
      'apoio_a_vendas',
    );
    expect(buscarMetodos('vendas', 'xyz', { limite: 9 })).toHaveLength(0);
    expect(buscarMetodos('planner', 'posicionamento da marca')[0]?.id).toBe('marketing_de_produto');
    // atendimento não recebe o plano de marketing nem atribuição
    expect(
      buscarMetodos('atendimento', 'plano atribuição', { especialidade: 'plano_de_marketing' }),
    ).toHaveLength(0);
  });
  it('regras da casa: nada de escassez/prova inventadas', () => {
    const todo = CARTOES.map((c) => c.texto).join(' ');
    expect(todo).toMatch(/nunca invente|Nunca crie escassez|Nunca declare/i);
  });
});
