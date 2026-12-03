/**
 * Catálogo de ferramentas dos guardiões. Toda ferramenta é de LEITURA, CÁLCULO
 * determinístico ou PROPOSTA. Nenhum guardião possui ferramenta de escrita direta:
 * gravações só ocorrem pela execução de propostas aprovadas (p.8, p.16, p.29; CLAUDE.md).
 *
 * `implementacao` aponta para a função exportada por @encanta/domain quando já existe
 * (Fase 01). Ferramentas de leitura de dados e de proposta dependem do esquema de negócio
 * (Fase 02) e estão marcadas como `planejada`.
 */
export type TipoFerramenta = 'leitura' | 'calculo' | 'proposta' | 'redacao';
export type Fase = 'V1' | 'V2' | 'V3';

export interface Ferramenta {
  id: string;
  tipo: TipoFerramenta;
  descricao: string;
  fase: Fase;
  /** Nome da função em @encanta/domain, quando implementada. */
  implementacao: string | null;
  fontes: readonly string[];
}

const f = (
  id: string,
  tipo: TipoFerramenta,
  fase: Fase,
  implementacao: string | null,
  descricao: string,
  fontes: string[],
): Ferramenta => ({ id, tipo, fase, implementacao, descricao, fontes });

export const FERRAMENTAS = [
  // Cálculos determinísticos (implementados na Fase 01)
  f(
    'calcular_custo_receita',
    'calculo',
    'V1',
    'calcularCustoReceita',
    'Custo total e unitário da receita; desconhecido nunca vira zero',
    ['p.6', 'p.10', 'G-01-02'],
  ),
  f('converter_unidades', 'calculo', 'V1', 'paraBase', 'Normaliza quantidades para g, mL, un', [
    'p.10',
    'G-01-03',
  ]),
  f(
    'converter_com_densidade',
    'calculo',
    'V1',
    'converterComDensidade',
    'Massa↔volume só com densidade validada',
    ['p.10', 'G-01-03'],
  ),
  f('avaliar_preco', 'calculo', 'V1', 'avaliarPreco', 'Contribuição, margem, markup e equilíbrio', [
    'p.10',
    'G-01-04',
  ]),
  f(
    'cenarios_margem',
    'calculo',
    'V1',
    'cenariosDeMargem',
    'Cenários de 25%, 35% e 45% ou margem escolhida',
    ['p.10', 'G-01-05'],
  ),
  f(
    'simular_promocao',
    'calculo',
    'V1',
    'simularPromocao',
    'Promoção com perda estimada e decisão excepcional',
    ['p.15', 'T-10'],
  ),
  f(
    'calcular_rendimento',
    'calculo',
    'V1',
    'calcularRendimento',
    'Calculadora de rendimento com arredondamentos',
    ['p.6'],
  ),
  f(
    'aplicar_movimento_estoque',
    'calculo',
    'V1',
    'aplicarMovimento',
    'Valida movimento de estoque sem saldo negativo',
    ['p.12', 'p.20', 'T-08'],
  ),
  f(
    'divergencia_rendimento',
    'calculo',
    'V1',
    'divergenciaRendimento',
    'Rendimento real × previsto',
    ['p.20'],
  ),
  f(
    'avaliar_lote',
    'calculo',
    'V1',
    'avaliarLote',
    'Validade confirmada e bloqueio de lote vencido',
    ['p.17', 'p.20', 'T-09'],
  ),
  f(
    'selecionar_lotes_baixa',
    'calculo',
    'V1',
    'selecionarLotesParaBaixa',
    'Baixa por venda pela validade mais próxima',
    ['p.20', 'p.21'],
  ),
  f('gerar_alertas_prazos', 'calculo', 'V1', 'gerarAlertas', 'Alertas em três domínios separados', [
    'p.17',
    'p.24',
  ]),
  f(
    'avaliar_duplicidade_compra',
    'calculo',
    'V1',
    'avaliarCompra',
    'Duplicidade de compra por chave de negócio',
    ['p.11', 'p.19', 'T-04'],
  ),
  f(
    'avaliar_duplicidade_venda',
    'calculo',
    'V1',
    'avaliarVenda',
    'Duplicidade de venda sem confundir operações legítimas',
    ['p.21', 'T-05'],
  ),
  // Leitura da memória (Fase 02 em diante)
  f('ler_receitas', 'leitura', 'V1', null, 'Receitas aprovadas e versões', ['p.6', 'p.18']),
  f('ler_custos_insumos', 'leitura', 'V1', null, 'Custos com data e fornecedor', ['p.10', 'p.19']),
  f('ler_cardapio', 'leitura', 'V1', null, 'Cardápio e preços aprovados', ['p.13']),
  f('ler_estoque_lotes', 'leitura', 'V1', null, 'Saldos, reservas, lotes e validade', [
    'p.12',
    'p.20',
  ]),
  f('ler_financeiro', 'leitura', 'V1', null, 'Transações, contas, parcelas e saldo', [
    'p.11',
    'p.22',
  ]),
  f('ler_vendas_pedidos', 'leitura', 'V1', null, 'Pedidos, vendas e recebimentos', ['p.21']),
  f('ler_prazos', 'leitura', 'V1', null, 'Prazos dos três domínios', ['p.17']),
  f('ler_propostas_eventos', 'leitura', 'V1', null, 'Propostas, eventos e aprovações', [
    'p.16',
    'p.28',
  ]),
  f('ler_identidade_marca', 'leitura', 'V2', null, 'Identidade visual, tom e mascotes', [
    'p.14',
    'BRAND_GUIDELINES.md',
  ]),
  f('ler_clientes', 'leitura', 'V2', null, 'Clientes com dados mínimos', ['p.13', 'p.26']),
  f('ler_metas_campanhas', 'leitura', 'V2', null, 'Metas, campanhas e calendário', [
    'p.15',
    'p.23',
  ]),
  // Propostas (sempre passam pela Central de Aprovações)
  f('propor_ficha_tecnica', 'proposta', 'V1', null, 'Ficha técnica e alteração de preço sugerida', [
    'p.10',
    'G-01-11',
  ]),
  f(
    'propor_lancamento_financeiro',
    'proposta',
    'V1',
    null,
    'Lançamento, parcela, conciliação ou estorno',
    ['p.11'],
  ),
  f('propor_receita_versao', 'proposta', 'V1', null, 'Nova receita ou versão', ['p.12', 'p.18']),
  // Autorizadas na Auditoria 008 (DECISIONS.md): somente PROPOSTA, sem compra externa nem pagamento.
  f(
    'propor_compra',
    'proposta',
    'V1',
    null,
    'Registro de compra/nota como documento, sem presumir pagamento',
    ['p.11', 'p.19', 'G-02-02', 'G-02-09', 'Auditoria 008'],
  ),
  f(
    'propor_fornecedor',
    'proposta',
    'V1',
    null,
    'Cadastro mínimo de fornecedor (nome e contato oficial)',
    ['p.17', 'p.19', 'Auditoria 008'],
  ),
  // Autorizada pela proprietária (03/12/2026, DECISIONS.md): SÓ proposta, só Mensageiro, sem leitura nova.
  f(
    'propor_cliente',
    'proposta',
    'V2',
    null,
    'Cadastro/alteração de cliente e registro de atendimento (sempre pela Central)',
    ['p.13', 'p.17', 'Decisão 03/12/2026'],
  ),
  f(
    'propor_movimento_estoque',
    'proposta',
    'V1',
    null,
    'Entrada, consumo, perda, ajuste ou baixa',
    ['p.12', 'p.19', 'p.20'],
  ),
  f(
    'propor_lote_producao',
    'proposta',
    'V1',
    null,
    'Produção realizada e lote de produto acabado',
    ['p.20'],
  ),
  f('propor_pedido_venda', 'proposta', 'V1', null, 'Pedido, venda e recebimento vinculados', [
    'p.13',
    'p.21',
  ]),
  f('propor_prazo', 'proposta', 'V1', null, 'Prazo, alerta, tarefa ou combinado', ['p.16', 'p.17']),
  f(
    'consolidar_grupo_aprovacao',
    'proposta',
    'V1',
    null,
    'Agrupa propostas pelo evento de origem',
    ['p.8', 'p.16', 'p.19'],
  ),
  f(
    'propor_plano_producao',
    'proposta',
    'V2',
    null,
    'Plano de trás para frente e lista de compras',
    ['p.12', 'p.20'],
  ),
  f('propor_campanha', 'proposta', 'V2', null, 'Campanha, meta, combo ou promoção', [
    'p.15',
    'p.23',
  ]),
  f('propor_conteudo', 'proposta', 'V2', null, 'Calendário, legenda, roteiro e briefing', ['p.14']),
  // Redação assistida por IA (texto sempre revisado antes de qualquer envio)
  f('redigir_resposta_cliente', 'redacao', 'V2', null, 'Respostas prontas no tom da marca', [
    'p.13',
    'p.60',
  ]),
  f('redigir_conteudo', 'redacao', 'V2', null, 'Legendas, roteiros e briefings', ['p.14', 'p.62']),
  f('redigir_resumo', 'redacao', 'V1', null, 'Resumo diário/semanal a partir de consultas', [
    'p.16',
    'p.23',
  ]),
] as const satisfies readonly Ferramenta[];

export type IdFerramenta = (typeof FERRAMENTAS)[number]['id'];

export const ferramentaPorId = (id: string): Ferramenta | undefined =>
  (FERRAMENTAS as readonly Ferramenta[]).find((x) => x.id === id);
