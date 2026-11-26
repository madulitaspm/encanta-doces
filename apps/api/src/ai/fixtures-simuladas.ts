import type { FixtureSimulada } from '@encanta/ai';

/**
 * FIXTURES DA IA SIMULADA — dados FICTÍCIOS, usados somente em development/test.
 * Cada texto conhecido produz um conteúdo estruturado; textos desconhecidos NÃO são
 * interpretados (a entrada falha sem inventar dados).
 */
export const TEXTO_RECEITA_FICTICIA =
  'Receita fictícia de teste: bolo de pote de baunilha, rende 10 potes, 500 g de creme, 300 g de massa, 10 potes plásticos.';

export const FIXTURES_SIMULADAS: readonly FixtureSimulada[] = [
  {
    proposito: 'extrair',
    entrada: TEXTO_RECEITA_FICTICIA,
    conteudo: {
      tipo: 'receita',
      nome: 'Bolo de pote de baunilha (fictício)',
      rendimento_unidades: 10,
      itens: [
        { nome: 'Creme de baunilha fictício', quantidade: '500', unidade: 'g' },
        { nome: 'Massa branca fictícia', quantidade: '300', unidade: 'g' },
        { nome: 'Pote plástico fictício', quantidade: '10', unidade: 'un', tipo: 'embalagem' },
      ],
    },
  },
];
