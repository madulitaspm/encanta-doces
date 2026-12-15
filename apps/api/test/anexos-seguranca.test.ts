import { describe, expect, it } from 'vitest';
import { IDS_GUARDIOES, type IdGuardiao } from '@encanta/guardians';
import { escoposExigidos, trechoLiberado } from '../src/anexos/classificacao';

const RECEITA =
  'Ingredientes: 500 g de farinha e 3 ovos. Modo de preparo: bater e assar. Rendimento: 12 unidades.';
const CUSTO = 'Custo dos ingredientes: R$ 18,40. Margem de 60%.';
const VENDA = 'Preço de venda: R$ 7,50 a unidade.';
const FINANCEIRO = 'Lucro do mês e despesas fixas: saldo em caixa de R$ 3.200,00.';
const CLIENTE = 'Cliente Ana, telefone (11) 91234-5678, endereço Rua A.';
const DINHEIRO_SOLTO = 'Bolo de cenoura;12,50;35,00';
const VAGO = 'Anotação qualquer sem nada reconhecível.';

const quem =
  (
    g: IdGuardiao,
    perfil: 'proprietaria' | 'producao' | 'atendimento' | 'marketing' = 'proprietaria',
  ) =>
  (t: string) =>
    trechoLiberado(g, perfil, t);

describe('ANX-SEG: o servidor decide o que cada Guardião recebe', () => {
  it('classifica receitas, custos, vendas, finanças e clientes', () => {
    expect(escoposExigidos(RECEITA)).toContain('receitas');
    expect(escoposExigidos(CUSTO)).toEqual(expect.arrayContaining(['custos']));
    expect(escoposExigidos(VENDA)).toContain('vendas');
    expect(escoposExigidos(FINANCEIRO)).toContain('financeiro');
    expect(escoposExigidos(CLIENTE)).toContain('clientes');
    expect(escoposExigidos(VAGO)).toEqual([]);
  });

  it('dinheiro sem rótulo exige custos, vendas e finanças ao mesmo tempo', () => {
    expect(escoposExigidos(DINHEIRO_SOLTO).sort()).toEqual([
      'custos',
      'financeiro',
      'receitas',
      'vendas',
    ]);
    // Quantidade com duas casas decimais não é dinheiro.
    expect(escoposExigidos('Usar 0,25 kg de manteiga')).not.toContain('financeiro');
  });

  it('cada Guardião só recebe o que o seu escopo de leitura permite', () => {
    // Precificação lê receitas, custos e vendas; não lê financeiro nem clientes.
    const p = quem('precificacao');
    expect(p(RECEITA)).toBe(true);
    expect(p(CUSTO)).toBe(true);
    expect(p(VENDA)).toBe(true);
    expect(p(FINANCEIRO)).toBe(false);
    expect(p(CLIENTE)).toBe(false);
    // Financeiro lê financeiro e vendas; não lê receitas nem custos.
    const f = quem('financeiro');
    expect(f(FINANCEIRO)).toBe(true);
    expect(f(VENDA)).toBe(true);
    expect(f(RECEITA)).toBe(false);
    expect(f(CUSTO)).toBe(false);
    // Produção lê receitas; não lê custos, vendas nem finanças.
    const pr = quem('producao');
    expect(pr(RECEITA)).toBe(true);
    expect(pr(CUSTO)).toBe(false);
    expect(pr(VENDA)).toBe(false);
    expect(pr(FINANCEIRO)).toBe(false);
  });

  it('o perfil de quem conversa também limita (interseção com o escopo do Guardião)', () => {
    // Custos são só da proprietária, mesmo para o Guardião que os lê.
    expect(quem('precificacao', 'producao')(CUSTO)).toBe(false);
    expect(quem('precificacao', 'producao')(RECEITA)).toBe(true);
    // Finanças exigem a permissão financeiro:ler.
    expect(quem('financeiro', 'atendimento')(FINANCEIRO)).toBe(false);
  });

  it('negação por padrão: o que não é identificável não vai a ninguém', () => {
    for (const g of IDS_GUARDIOES) {
      expect(trechoLiberado(g, 'producao', VAGO)).toBe(false);
      expect(trechoLiberado(g, 'atendimento', VAGO)).toBe(false);
      expect(trechoLiberado(g, 'proprietaria', VAGO)).toBe(false);
    }
    // Dinheiro solto não vai a quem não lê os três escopos.
    expect(quem('financeiro')(DINHEIRO_SOLTO)).toBe(false);
    expect(quem('precificacao')(DINHEIRO_SOLTO)).toBe(false);
  });

  it('um trecho que mistura receita e preço exige os dois escopos', () => {
    const misto = `${RECEITA} ${CUSTO}`;
    expect(quem('producao')(misto)).toBe(false);
    expect(quem('precificacao')(misto)).toBe(true);
  });

  it('dados misturados, sem rótulo ou ambíguos nunca vão a quem não pode lê-los', () => {
    const producao = (t: string) => trechoLiberado('producao', 'proprietaria', t);
    const todos = IDS_GUARDIOES.filter((g) => g !== 'planner');
    // Receita com dado sigiloso no mesmo trecho: vale o mais restritivo.
    expect(producao('Massa de bolo: 500 g de farinha. Salário da Ana: 3000 mensais.')).toBe(false);
    expect(producao('Bolo de cenoura, 200 g de açúcar. Senha do wifi: abc123')).toBe(false);
    expect(producao('Forno 180 graus. Cliente Ana mora na Rua das Flores, 10.')).toBe(false);
    expect(producao('Recheio de brigadeiro. Preço de venda R$ 7,50.')).toBe(false);
    // Sem nenhum sinal: ninguém recebe, nem logo depois de um trecho de receita (sem herança).
    for (const g of todos)
      expect(trechoLiberado(g, 'proprietaria', 'Ana 3000 Beatriz 4500')).toBe(false);
    // Valor solto e dado ambíguo exigem os três escopos financeiros.
    expect(producao('Total 1500')).toBe(false);
    expect(producao('12,50 e 35,00')).toBe(false);
    // Credenciais não saem para nenhum Guardião.
    for (const g of todos)
      expect(trechoLiberado(g, 'proprietaria', 'Senha: 1234 e token abc')).toBe(false);
  });
});
