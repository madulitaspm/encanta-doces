import { z } from 'zod';

/**
 * Conteúdo estruturado de uma entrada da memória empresarial (Fase 02A).
 * Caminho determinístico: dispensa IA. A entrada de texto, quando houver IA simulada, é
 * convertida para este mesmo formato e validada aqui. Valores ausentes ficam "a confirmar"
 * (nunca zero). `estimados` marca campos informados como estimativa.
 */
const inteiroNaoNegativo = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const inteiroPositivo = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const nome = z.string().trim().min(1).max(200);
const decimal = z
  .string()
  .trim()
  .regex(/^\d+(?:[.,]\d+)?$/, 'quantidade decimal positiva');
const unidade = z.enum(['kg', 'g', 'mg', 'L', 'mL', 'un', 'dz']);
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const ItemEntrada = z
  .object({
    nome,
    quantidade: decimal,
    unidade,
    tipo: z.enum(['ingrediente', 'embalagem']).default('ingrediente'),
    /** Resolução explícita de identidade do insumo (confirmação da proprietária). */
    insumo_id: z.string().min(1).max(64).optional(),
    /** Confirma cadastrar como NOVO insumo apesar de nomes semelhantes. */
    novo_confirmado: z.boolean().optional(),
  })
  .strict();

export const IdentidadeConfirmada = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('nova') }).strict(),
  z.object({ tipo: z.literal('revisar'), receita_id: z.string().min(1).max(64) }).strict(),
]);

export const CAMPOS_ESTIMAVEIS = ['preparo', 'rendimento', 'tempo', 'perda', 'energia'] as const;

export const ReceitaEntrada = z
  .object({
    tipo: z.literal('receita'),
    nome,
    produto: z
      .object({
        nome,
        sabor: z.string().max(100).optional(),
        categoria: z.string().max(100).optional(),
      })
      .strict()
      .optional(),
    preparo: z.string().trim().min(1).max(20_000).optional(),
    rendimento_unidades: inteiroPositivo.optional(),
    tempo_minutos: inteiroNaoNegativo.optional(),
    perda_pb: z.number().int().min(0).max(9_999).optional(),
    energia_centavos: inteiroNaoNegativo.optional(),
    embalagem_dispensada: z.boolean().optional(),
    estimados: z.array(z.enum(CAMPOS_ESTIMAVEIS)).max(5).optional(),
    itens: z.array(ItemEntrada).min(1).max(200),
    preco_venda_centavos: inteiroPositivo.optional(),
    identidade: IdentidadeConfirmada.optional(),
  })
  .strict();

/**
 * D15.1: composição de uma receita com sub-receitas (preparos-base: massa, recheio, cobertura).
 * Substitui a composição vigente por inteiro; lista vazia remove as sub-receitas. A quantidade é em
 * milésimos de unidade de rendimento da sub-receita (1000 = 1 unidade rendida). O custo é do servidor.
 */
export const ReceitaComposicaoEntrada = z
  .object({
    tipo: z.literal('receita_composicao'),
    receita_id: z.string().trim().min(1).max(64),
    componentes: z
      .array(
        z
          .object({
            sub_receita_id: z.string().trim().min(1).max(64),
            quantidade_milesimos: inteiroPositivo,
          })
          .strict(),
      )
      .max(20),
    versao_esperada: z.number().int().min(0).optional(),
  })
  .strict();

export const PrecoInsumoEntrada = z
  .object({
    tipo: z.literal('preco_insumo'),
    insumo: nome,
    insumo_id: z.string().min(1).max(64).optional(),
    preco_centavos: inteiroNaoNegativo,
    conteudo: decimal,
    unidade,
    data_referencia: data,
    fornecedor: z.string().trim().max(200).optional(),
    estimado: z.boolean().optional(),
    /** Cadastro de insumo novo confirmado pela proprietária, com seu tipo. */
    novo_confirmado: z.boolean().optional(),
    tipo_insumo: z.enum(['ingrediente', 'embalagem']).optional(),
  })
  .strict();

export const ParametrosEntradaBase = z
  .object({
    tipo: z.literal('parametros'),
    valor_hora_centavos: inteiroNaoNegativo.optional(),
    taxa_percentual_pb: z.number().int().min(0).max(9_999).optional(),
    tarifa_fixa_centavos: inteiroNaoNegativo.optional(),
    /** Q7: imposto sobre a venda (pontos-base); ausente = desconhecido (nunca zero). */
    imposto_pb: z.number().int().min(0).max(9_999).optional(),
    criterio_rateio: z.enum(['por_unidade', 'por_hora', 'percentual_receita']).optional(),
    unidades_mes: z.number().int().positive().max(10_000_000).optional(),
    horas_mes: z.number().int().positive().max(744).optional(),
    /** Limite do alerta de aumento de custo (pontos-base); padrão inicial 500 = 5%. */
    limite_alerta_pb: z.number().int().min(1).max(10_000).optional(),
    despesas_fixas: z
      .array(
        z
          .object({
            id: z.string().trim().min(1).max(64),
            nome: z.string().trim().min(1).max(120),
            valor_mensal_centavos: inteiroNaoNegativo,
            /** Critério exclusivo desta despesa; ausente = parcela não rateada. */
            criterio_rateio: z.enum(['por_unidade', 'por_hora', 'percentual_receita']).optional(),
            ja_contada_no_custo: z.boolean().optional(),
          })
          .strict(),
      )
      .max(50)
      .refine((l) => new Set(l.map((d) => d.id)).size === l.length, 'IDs de despesa repetidos')
      .optional(),
  })
  .strict();

const ALGUM_PARAMETRO = (p: {
  valor_hora_centavos?: unknown;
  taxa_percentual_pb?: unknown;
  tarifa_fixa_centavos?: unknown;
  imposto_pb?: unknown;
  criterio_rateio?: unknown;
  unidades_mes?: unknown;
  horas_mes?: unknown;
  limite_alerta_pb?: unknown;
  despesas_fixas?: unknown;
}) =>
  [
    p.valor_hora_centavos,
    p.taxa_percentual_pb,
    p.tarifa_fixa_centavos,
    p.imposto_pb,
    p.criterio_rateio,
    p.unidades_mes,
    p.horas_mes,
    p.limite_alerta_pb,
    p.despesas_fixas,
  ].some((v) => v !== undefined);

export const ParametrosEntrada = ParametrosEntradaBase.refine(
  ALGUM_PARAMETRO,
  'Informe ao menos um parâmetro',
);

export const PrecoProdutoEntrada = z
  .object({
    tipo: z.literal('preco_produto'),
    produto: nome,
    preco_venda_centavos: inteiroPositivo,
  })
  .strict();

// ---------------- Fase 02B: compras, estoque, produção e validade ----------------
const idE = z.string().min(1).max(64);
const evidencia = z.string().trim().min(3).max(2_000);
const motivo = z.string().trim().min(3).max(500);

export const FornecedorEntrada = z
  .object({
    tipo: z.literal('fornecedor'),
    nome,
    contato_oficial: z.string().trim().max(300).optional(),
    condicoes: z.string().trim().max(1_000).optional(),
    novo_confirmado: z.boolean().optional(),
  })
  .strict();

export const ItemCompraEntrada = z
  .object({
    insumo: nome,
    insumo_id: idE.optional(),
    quantidade: decimal,
    unidade,
    preco_total_centavos: inteiroNaoNegativo,
    lote_fornecedor: z.string().trim().max(100).optional(),
    /** Data informada pela proprietária; ausente fica "a confirmar" (nunca inventada). */
    validade: data.optional(),
    conservacao: z.string().trim().max(300).optional(),
    /** true = adequada; false = inadequada; ausente = a confirmar. */
    conservacao_adequada: z.boolean().optional(),
  })
  .strict();

export const CompraEntrada = z
  .object({
    tipo: z.literal('compra'),
    fornecedor: nome,
    fornecedor_id: idE.optional(),
    novo_fornecedor_confirmado: z.boolean().optional(),
    chave_nfe: z
      .string()
      .trim()
      .regex(/^\d{44}$/)
      .optional(),
    numero: z.string().trim().min(1).max(30).optional(),
    serie: z.string().trim().min(1).max(10).optional(),
    data_compra: data,
    total_centavos: inteiroNaoNegativo.optional(),
    /** Pagamento só INFORMADO; nunca presumido pago (contas a pagar na 02C). */
    pagamento: z
      .object({
        forma: z.string().trim().max(50).optional(),
        parcelas: z.number().int().min(1).max(60).optional(),
      })
      .strict()
      .optional(),
    itens: z.array(ItemCompraEntrada).min(1).max(200),
    /** Confirmação de ocorrência legítima distinta dos candidatos conhecidos. */
    identidade: z
      .object({ tipo: z.literal('distinta'), compras_conhecidas: z.array(idE).max(50) })
      .strict()
      .optional(),
  })
  .strict();

export const EstoqueInicialEntrada = z
  .object({
    tipo: z.literal('estoque_inicial'),
    evidencia,
    itens: z
      .array(
        z
          .object({
            insumo: nome,
            insumo_id: idE.optional(),
            quantidade: decimal,
            unidade,
            validade: data.optional(),
            conservacao: z.string().trim().max(300).optional(),
            conservacao_adequada: z.boolean().optional(),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();

export const MovimentoLoteEntrada = z
  .object({
    tipo: z.enum(['perda', 'descarte', 'ajuste_positivo', 'ajuste_negativo']),
    lote_id: idE,
    quantidade: decimal,
    unidade,
    evidencia,
    motivo,
  })
  .strict();

/** D11: abertura de um inventário físico (retrato do estoque; nada é ajustado). */
export const InventarioAberturaEntrada = z
  .object({
    tipo: z.literal('inventario_abertura'),
    observacao: z.string().trim().max(500).optional(),
  })
  .strict();

/** D11: contagem física por lote. `quantidade` pode ser 0 (lote encontrado vazio). Recontagem = nova entrada. */
export const InventarioContagemEntrada = z
  .object({
    tipo: z.literal('inventario_contagem'),
    /** Ausente = o inventário aberto da empresa. */
    inventario_id: idE.optional(),
    itens: z
      .array(
        z
          .object({
            lote_id: idE,
            quantidade: z
              .string()
              .trim()
              .regex(/^\d+([.,]\d+)?$/, 'Quantidade inválida'),
            unidade,
            justificativa: z.string().trim().min(3).max(500).optional(),
            evidencia: z.string().trim().min(3).max(500).optional(),
            destino: z.enum(['perda', 'descarte']).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(200)
      .refine(
        (l) => new Set(l.map((i) => i.lote_id)).size === l.length,
        'Lote repetido na contagem',
      ),
  })
  .strict();

/** D11: encerra o inventário e propõe, por divergência, o movimento de estoque (decidido na Central). */
export const InventarioEncerramentoEntrada = z
  .object({ tipo: z.literal('inventario_encerramento'), inventario_id: idE })
  .strict();

export const EstornoEntrada = z
  .object({ tipo: z.literal('estorno'), movimento_id: idE, evidencia, motivo })
  .strict();

export const ConfirmacaoLoteEntrada = z
  .object({
    tipo: z.literal('confirmacao_lote'),
    lote_id: idE,
    validade: data.optional(),
    validade_nao_aplicavel: z.boolean().optional(),
    conservacao: z.string().trim().max(300).optional(),
    conservacao_adequada: z.boolean(),
    evidencia,
  })
  .strict();

export const InsumoParametrosEntrada = z
  .object({
    tipo: z.literal('insumo_parametros'),
    insumo: nome,
    insumo_id: idE.optional(),
    validade_aplicavel: z.enum(['obrigatoria', 'nao_aplicavel']).optional(),
    estoque_minimo: z.object({ quantidade: decimal, unidade }).strict().optional(),
    /** Lista CONFIRMADA ([] = confirmado sem alergênicos declarados). */
    alergenicos: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  })
  .strict();

export const ProducaoPlanejadaEntrada = z
  .object({
    tipo: z.literal('producao_planejada'),
    receita_id: idE,
    unidades: inteiroPositivo,
    data,
  })
  .strict();

export const ProducaoRealizadaEntrada = z
  .object({
    tipo: z.literal('producao_realizada'),
    producao_id: idE.optional(),
    receita_id: idE.optional(),
    unidades_produzidas: inteiroNaoNegativo,
    perdas_unidades: inteiroNaoNegativo.optional(),
    data_fabricacao: data,
    validade: data.optional(),
    conservacao: z.string().trim().max(300).optional(),
    conservacao_adequada: z.boolean().optional(),
    evidencia,
    /** Consumo REAL por insumo; lotes efetivamente usados (se ausentes, sugestão FEFO a confirmar). */
    consumos: z
      .array(
        z
          .object({
            insumo_id: idE,
            quantidade: decimal,
            unidade,
            lotes: z
              .array(z.object({ lote_id: idE, quantidade: decimal }).strict())
              .max(50)
              .optional(),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();

export const ReservaEntrada = z
  .object({
    tipo: z.literal('reserva'),
    producao_id: idE,
    itens: z
      .array(z.object({ lote_id: idE, quantidade: decimal }).strict())
      .min(1)
      .max(100),
  })
  .strict();

export const LiberacaoReservaEntrada = z
  .object({ tipo: z.literal('liberacao_reserva'), reserva_id: idE, motivo })
  .strict();

// ---------------- Fase 02C-1: pedidos, entregas, reservas, vendas e faturamento ----------------
const quantidadeUn = z.number().int().positive().max(1_000_000);
const centavos = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const cliente = z
  .object({
    nome: z.string().trim().min(1).max(200).optional(),
    contato: z.string().trim().min(1).max(200).optional(),
  })
  .strict();
const ItemPedidoEntrada = z
  .object({
    produto: nome,
    produto_id: idE.optional(),
    quantidade: quantidadeUn,
    /** Preço diferente do vigente (desconto/exceção): decisão INDIVIDUAL da proprietária. */
    preco_acordado_centavos: centavos.optional(),
    motivo_preco: z.string().trim().min(3).max(500).optional(),
  })
  .strict();
const lotesUsados = z.array(z.object({ lote_id: idE, quantidade: quantidadeUn }).strict()).max(50);

export const PedidoEntrada = z
  .object({
    tipo: z.literal('pedido'),
    cliente: cliente.optional(),
    /** D05: cliente já cadastrado (identificador único). Nunca se vincula por semelhança de nome. */
    cliente_id: idE.optional(),
    canal: z.string().trim().max(50).optional(),
    data_pedido: data,
    data_entrega_prevista: data,
    modalidade: z.enum(['retirada', 'entrega']),
    itens: z.array(ItemPedidoEntrada).min(1).max(100),
    /** Compromisso a receber (B2); ausente → uma parcela no dia previsto da entrega. */
    parcelas: z
      .array(z.object({ vencimento: data, valor_centavos: inteiroPositivo }).strict())
      .max(60)
      .optional(),
    observacoes: z.string().trim().max(1_000).optional(),
    /** Propor reserva dos lotes liberados de produto acabado (pela validade compatível). */
    reservar: z.boolean().optional(),
  })
  .strict();

export const EntregaEntrada = z
  .object({
    tipo: z.literal('entrega'),
    pedido_id: idE,
    /** Data local EFETIVA da entrega/retirada (nunca futura). */
    data_efetiva: data,
    evidencia,
    itens: z
      .array(
        z
          .object({ pedido_item_id: idE, quantidade: quantidadeUn, lotes: lotesUsados.optional() })
          .strict(),
      )
      .min(1)
      .max(100)
      .optional(),
    /** Regularização de ocorrência divergente (B3): data efetiva vem da ocorrência. */
    ocorrencia_id: idE.optional(),
  })
  .strict();

export const VendaBalcaoEntrada = z
  .object({
    tipo: z.literal('venda_balcao'),
    data_efetiva: data,
    evidencia,
    cliente: cliente.optional(),
    canal: z.string().trim().max(50).optional(),
    itens: z
      .array(ItemPedidoEntrada.extend({ lotes: lotesUsados.optional() }).strict())
      .min(1)
      .max(100),
  })
  .strict();

export const CancelamentoPedidoEntrada = z
  .object({
    tipo: z.literal('pedido_cancelamento'),
    pedido_id: idE,
    motivo,
    /** Data local EFETIVA do cancelamento (padrão: hoje; nunca futura). */
    data_efetiva: data.optional(),
    /** Ausente → todo o saldo NÃO entregue. */
    itens: z
      .array(z.object({ pedido_item_id: idE, quantidade: quantidadeUn }).strict())
      .max(100)
      .optional(),
  })
  .strict();

export const DevolucaoEntrada = z
  .object({
    tipo: z.literal('devolucao'),
    entrega_item_id: idE,
    quantidade: quantidadeUn,
    devolucao: z.enum(['comercial', 'fisica']),
    destino_fisico: z.enum(['nao_retornou', 'descarte_registrado']),
    data_efetiva: data,
    motivo,
    evidencia,
  })
  .strict();

export const ReservaPedidoEntrada = z
  .object({
    tipo: z.literal('reserva_pedido'),
    pedido_id: idE,
    itens: z
      .array(z.object({ pedido_item_id: idE, lotes: lotesUsados.optional() }).strict())
      .min(1)
      .max(100),
  })
  .strict();

export const LiberacaoReservaPedidoEntrada = z
  .object({ tipo: z.literal('liberacao_reserva_pedido'), reserva_id: idE, motivo })
  .strict();

// ---------------- Fase 02C-2: financeiro EMPRESARIAL (B1) ----------------
const valorPositivo = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const alocar = z
  .array(z.object({ parcela_id: idE, valor_centavos: valorPositivo }).strict())
  .max(100);
const identidadeMovimento = z
  .object({ tipo: z.literal('distinta'), movimentos_conhecidos: z.array(idE).max(50) })
  .strict();
const baseMovimento = {
  conta_id: idE,
  data: data,
  valor_centavos: valorPositivo,
  evidencia,
  meio: z.string().trim().max(50).optional(),
  identificador: z.string().trim().min(1).max(100).optional(),
  descricao: z.string().trim().max(500).optional(),
  identidade: identidadeMovimento.optional(),
};

export const ContaFinanceiraEntrada = z
  .object({
    tipo: z.literal('conta_financeira'),
    nome,
    tipo_conta: z.enum(['caixa_fisico', 'conta_pagamento', 'conta_bancaria']),
  })
  .strict();

export const SaldoInicialEntrada = z
  .object({
    tipo: z.literal('saldo_inicial'),
    conta_id: idE,
    /** Fronteira: fim do dia local; só movimentos POSTERIORES são somados. */
    data_referencia: data,
    valor_centavos: z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
    evidencia,
  })
  .strict();

export const RecebimentoEntrada = z
  .object({
    tipo: z.literal('recebimento'),
    ...baseMovimento,
    contraparte: z.enum(['cliente', 'terceiro']).optional(),
    /** Alocação explícita, ou pelo pedido (compromisso a receber; parcelas por vencimento). */
    alocar: alocar.optional(),
    pedido_id: idE.optional(),
  })
  .strict();

export const PagamentoEntrada = z
  .object({
    tipo: z.literal('pagamento'),
    ...baseMovimento,
    contraparte: z.enum(['fornecedor', 'terceiro']).optional(),
    alocar: alocar.optional(),
    /** Compras já lançadas (fatura/Pix de várias compras): título a pagar de cada compra. */
    compras: z
      .array(z.object({ compra_id: idE, valor_centavos: valorPositivo }).strict())
      .max(50)
      .optional(),
  })
  .strict();

export const AporteRetiradaEntrada = z
  .object({ tipo: z.enum(['aporte', 'retirada']), ...baseMovimento })
  .strict();

export const TaxaEntrada = z
  .object({ tipo: z.literal('taxa'), ...baseMovimento, movimento_id: idE.optional() })
  .strict();

export const ReembolsoEntrada = z
  .object({ tipo: z.literal('reembolso'), ...baseMovimento, pedido_id: idE, motivo })
  .strict();

export const TransferenciaEntrada = z
  .object({
    tipo: z.literal('transferencia'),
    conta_origem_id: idE,
    conta_destino_id: idE,
    data: data,
    valor_centavos: valorPositivo,
    evidencia,
    identificador: z.string().trim().min(1).max(100).optional(),
    descricao: z.string().trim().max(500).optional(),
  })
  .strict();

export const ConciliacaoEntrada = z
  .object({ tipo: z.literal('conciliacao'), movimento_id: idE, alocar: alocar.min(1) })
  .strict();

export const EstornoFinanceiroEntrada = z
  .object({
    tipo: z.literal('estorno_financeiro'),
    movimento_id: idE,
    motivo,
    evidencia,
    /** Data de caixa do ESTORNO (padrão: hoje). */ data: data.optional(),
  })
  .strict();

const parcelasEntrada = z
  .array(z.object({ vencimento: data, valor_centavos: valorPositivo }).strict())
  .min(1)
  .max(60);

export const TituloEntrada = z
  .object({
    tipo: z.literal('titulo'),
    natureza: z.enum(['pagar', 'receber']),
    descricao: z.string().trim().min(3).max(500),
    categoria: z.string().trim().min(1).max(100).optional(),
    competencia: data,
    contraparte: z.string().trim().max(200).optional(),
    parcelas: parcelasEntrada,
  })
  .strict();

export const ParcelamentoCompraEntrada = z
  .object({ tipo: z.literal('parcelamento_compra'), compra_id: idE, parcelas: parcelasEntrada })
  .strict();

export const RenegociacaoEntrada = z
  .object({ tipo: z.literal('renegociacao'), titulo_id: idE, motivo, parcelas: parcelasEntrada })
  .strict();

// ---------------- Fase 02C-3: compromissos e fechamentos ----------------
export const CompromissoEntrada = z
  .object({
    tipo: z.literal('compromisso'),
    tipo_compromisso: z.enum([
      'entrega',
      'pedido',
      'fornecedor',
      'obrigacao',
      'tarefa',
      'campanha',
    ]),
    descricao: z.string().trim().min(3).max(500),
    /** Ausente → "a confirmar" (alerta pede a data; nada inventado). */
    prazo: data.optional(),
  })
  .strict();

export const EncerramentoCompromissoEntrada = z
  .object({
    tipo: z.enum(['compromisso_conclusao', 'compromisso_cancelamento']),
    compromisso_id: idE,
    /** Conclusão exige evidência; cancelamento exige motivo. */
    evidencia: evidencia.optional(),
    motivo: motivo.optional(),
  })
  .strict();

/**
 * F06: rotina recorrente (tarefa ou lembrete). NENHUM valor de negócio tem padrão: frequência, intervalo,
 * dias, início e fim são sempre informados. `ocorrencia_*` registra o que aconteceu numa data (evidência/motivo).
 */
export const RotinaEntrada = z
  .object({
    tipo: z.literal('rotina'),
    acao: z.enum([
      'criar',
      'pausar',
      'retomar',
      'encerrar',
      'concluir_ocorrencia',
      'dispensar_ocorrencia',
    ]),
    rotina_id: idE.optional(),
    versao_esperada: z.number().int().positive().optional(),
    tipo_rotina: z.enum(['tarefa', 'lembrete']).optional(),
    titulo: z.string().trim().min(3).max(200).optional(),
    descricao: z.string().trim().min(1).max(500).optional(),
    frequencia: z.enum(['diaria', 'semanal', 'mensal', 'personalizada']).optional(),
    intervalo: z.number().int().min(1).max(365).optional(),
    dias_semana: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
    dia_do_mes: z.number().int().min(1).max(31).optional(),
    inicio: data.optional(),
    fim: data.optional(),
    antecedencia_dias: z.number().int().min(0).max(30).optional(),
    data_ocorrencia: data.optional(),
    evidencia: evidencia.optional(),
    motivo: motivo.optional(),
  })
  .strict();

export const FechamentoEntrada = z
  .object({
    tipo: z.literal('fechamento'),
    periodicidade: z.enum(['semanal', 'mensal']),
    inicio: data,
  })
  .strict();

// ---------------- Conclusão: conteúdo e metas ----------------
export const STATUS_CONTEUDO = [
  'ideia',
  'rascunho',
  'revisao',
  'aprovado',
  'programado',
  'publicado',
  'cancelado',
] as const;

/** Publicação ou campanha do calendário editorial. Nada é publicado: o status é registro manual. */
export const ConteudoRegistroEntrada = z
  .object({
    tipo: z.literal('conteudo'),
    /** Ausente = novo; presente = alteração (exige versão esperada). */
    conteudo_id: idE.optional(),
    versao_esperada: z.number().int().positive().optional(),
    categoria: z.enum(['publicacao', 'campanha']),
    titulo: z.string().trim().min(1).max(200),
    plataforma: z.string().trim().min(1).max(60),
    formato: z.string().trim().min(1).max(60),
    data_prevista: data.optional(),
    legenda: z.string().trim().max(2200).optional(),
    objetivo: z.string().trim().max(500).optional(),
    status: z.enum(STATUS_CONTEUDO),
    campanha_id: idE.optional(),
    /** D01: produto ao qual o conteúdo/campanha se refere (opcional). */
    produto_id: idE.optional(),
    /** D09: meta que a campanha apoia (opcional; nenhuma venda é atribuída automaticamente). */
    meta_id: idE.optional(),
  })
  .strict();

export const MetaEntrada = z
  .object({
    tipo: z.literal('meta'),
    meta_id: idE.optional(),
    versao_esperada: z.number().int().positive().optional(),
    categoria: z.enum(['faturamento', 'vendas', 'producao', 'personalizada']),
    nome: z.string().trim().min(1).max(120),
    inicio: data,
    fim: data,
    /** Faturamento: centavos; vendas e produção: unidades; personalizada: na unidade informada. */
    alvo: z.number().int().positive(),
    unidade: z.string().trim().min(1).max(40).optional(),
    status: z.enum(['ativa', 'encerrada', 'cancelada']),
    /** D14: true = esta meta NÃO entra no snapshot dos fechamentos (padrão: entra). */
    fora_do_fechamento: z.boolean().optional(),
  })
  .strict();

export const MetaRegistroEntrada = z
  .object({
    tipo: z.literal('meta_registro'),
    meta_id: idE,
    data,
    valor: z.number().int().min(0),
    evidencia,
  })
  .strict();

const contagem = z.number().int().min(0).max(1_000_000_000);

/**
 * M01–M14: redes sociais (desenvolvimento local; integrações externas desativadas). Uma entrada,
 * quatro ações (campos exigidos por ação são conferidos na proposta, `proporSocial`): cadastrar conta SIMULADA, agendar publicação (a aprovação da proposta é a aprovação
 * da versão exata: legenda, mídia, conta, plataforma e horário), cancelar e resolver resultado incerto.
 */
export const SocialEntrada = z
  .object({
    tipo: z.literal('social'),
    acao: z.enum(['conta', 'agendar', 'cancelar', 'resolver']),
    plataforma: z.enum(['instagram', 'facebook', 'whatsapp']).optional(),
    nome: z.string().trim().min(1).max(120).optional(),
    conteudo_id: idE.optional(),
    conta_id: idE.optional(),
    material_id: idE.optional(),
    /** F02: formato e mídias ordenadas (carrossel até 10). Sem isto vale `material_id` (uma imagem). */
    formato: z.enum(['imagem', 'carrossel', 'reels', 'story', 'video']).optional(),
    materiais_ids: z.array(idE).min(1).max(10).optional(),
    /** Data e hora local da empresa (AAAA-MM-DD e HH:MM). */
    data: data.optional(),
    hora: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .optional(),
    publicacao_id: idE.optional(),
    /** `resolver`: o que a proprietária constatou diretamente na rede. */
    resultado: z.enum(['publicada', 'nao_publicada']).optional(),
    motivo: z.string().trim().min(3).max(500).optional(),
  })
  .strict();

/**
 * D04: métricas MANUAIS de um conteúdo/campanha num período. Campo ausente = não informado (nunca
 * zero). Conversões exigem evidência própria da atribuição. `substitui_id` corrige um registro.
 */
export const MetricaConteudoEntrada = z
  .object({
    tipo: z.literal('metrica_conteudo'),
    conteudo_id: idE,
    periodo_inicio: data,
    periodo_fim: data,
    alcance: contagem.optional(),
    visualizacoes: contagem.optional(),
    curtidas: contagem.optional(),
    comentarios: contagem.optional(),
    compartilhamentos: contagem.optional(),
    conversoes: contagem.optional(),
    evidencia,
    evidencia_conversoes: evidencia.optional(),
    substitui_id: idE.optional(),
  })
  .strict();

export const CATEGORIAS_MATERIAL = [
  'logotipo',
  'fotografia',
  'arte',
  'identidade_visual',
  'referencia',
  'briefing',
  'material_campanha',
  'mascote',
] as const;

/**
 * D03: item da biblioteca de materiais (catálogo: metadados + onde está o original). `aprovado` =
 * ativo oficial e exige localização e hash SHA-256 do original; `referencia` = apenas inspiração.
 */
export const MaterialEntrada = z
  .object({
    tipo: z.literal('material'),
    material_id: idE.optional(),
    versao_esperada: z.number().int().positive().optional(),
    categoria: z.enum(CATEGORIAS_MATERIAL),
    natureza: z.enum(['referencia', 'aprovado']),
    nome: z.string().trim().min(1).max(200),
    descricao: z.string().trim().max(1000).optional(),
    etiquetas: z.string().trim().max(300).optional(),
    formato_arquivo: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]{1,10}$/)
      .optional(),
    localizacao: z.string().trim().min(1).max(500).optional(),
    sha256: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
    status: z.enum(['ativo', 'arquivado']),
  })
  .strict();

/** D03: vincula ou desvincula um material de um conteúdo/campanha. */
export const MaterialVinculoEntrada = z
  .object({
    tipo: z.literal('material_vinculo'),
    conteudo_id: idE,
    material_id: idE,
    acao: z.enum(['vincular', 'desvincular']),
  })
  .strict();

/** D05: vincula um pedido JÁ existente (sem vínculo) a um cliente cadastrado. */
export const PedidoClienteEntrada = z
  .object({
    tipo: z.literal('pedido_cliente'),
    pedido_id: idE,
    cliente_id: idE,
  })
  .strict();

/** F05: origem verificável de um pedido numa campanha (cupom, referência registrada ou link rastreado). */
export const PedidoOrigemEntrada = z
  .object({
    tipo: z.literal('pedido_origem'),
    pedido_id: idE,
    campanha_id: idE,
    evidencia_tipo: z.enum(['cupom', 'referencia', 'link_rastreado']),
    referencia: z.string().trim().min(3).max(120),
  })
  .strict();

export const CANAIS_CONFIGURAVEIS = ['whatsapp', 'instagram', 'email'] as const;
const textoCanal = (max: number) => z.string().trim().max(max);

/**
 * D06: configuração de um canal (tom, horário, mensagens padrão, orientações). Campo ausente = mantém
 * o que já existe; texto vazio = limpa. Só configuração: nada é enviado por este tipo de entrada.
 */
export const CanalConfigEntrada = z
  .object({
    tipo: z.literal('canal_config'),
    canal: z.enum(CANAIS_CONFIGURAVEIS),
    versao_esperada: z.number().int().positive().optional(),
    tom: textoCanal(500).optional(),
    horario_atendimento: textoCanal(300).optional(),
    mensagem_saudacao: textoCanal(1000).optional(),
    mensagem_fora_horario: textoCanal(1000).optional(),
    mensagem_encerramento: textoCanal(1000).optional(),
    orientacoes: textoCanal(2000).optional(),
  })
  .strict();

export const CHAVES_LIMITE_AUTOMACAO = [
  'mensagem_sem_resposta_horas',
  'conteudo_sem_agenda_dias',
] as const;

/**
 * Limite de uma sugestão automática. Sem limite definido a regra fica INATIVA (nada é presumido).
 * `definir` exige o valor (mensagem sem resposta: horas, 1–720; conteúdo sem agenda: dias, 1–60);
 * `desativar` remove o limite e a regra volta a ficar inativa. Só configuração: nada é enviado.
 */
export const LimiteAutomacaoEntrada = z
  .object({
    tipo: z.literal('limite_automacao'),
    chave: z.enum(CHAVES_LIMITE_AUTOMACAO),
    acao: z.enum(['definir', 'desativar']),
    valor: z.number().int().min(1).max(720).optional(),
    versao_esperada: z.number().int().positive().optional(),
  })
  .strict();

export const DOMINIOS_EMPRESA = ['identificacao', 'horarios', 'comunicacao'] as const;
export const CAMPOS_EMPRESA: Record<(typeof DOMINIOS_EMPRESA)[number], readonly string[]> = {
  identificacao: ['nome_fantasia', 'descricao', 'cidade', 'uf', 'contato_comercial'],
  horarios: ['funcionamento', 'observacao_horario'],
  comunicacao: ['assinatura_padrao', 'orientacao_geral'],
};

/**
 * D10: configuração DESCRITIVA da empresa por domínio (proposta do Planner). Campo ausente mantém o
 * valor atual; texto vazio (ou lista vazia) limpa. Sem campos financeiros (esses ficam em `parametros`).
 */
export const EmpresaConfigEntrada = z
  .object({
    tipo: z.literal('empresa_config'),
    dominio: z.enum(DOMINIOS_EMPRESA),
    versao_esperada: z.number().int().positive().optional(),
    nome_fantasia: z.string().trim().max(120).optional(),
    descricao: z.string().trim().max(1000).optional(),
    cidade: z.string().trim().max(100).optional(),
    uf: z
      .string()
      .trim()
      .regex(/^([A-Z]{2})?$/, 'Use a sigla do estado com duas letras maiúsculas')
      .optional(),
    contato_comercial: z.string().trim().max(200).optional(),
    funcionamento: z
      .array(
        z
          .object({
            dia: z.number().int().min(0).max(6),
            abre: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
            fecha: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
          })
          .strict()
          .refine(
            (h) => h.abre < h.fecha,
            'O horário de abertura deve ser anterior ao de fechamento',
          ),
      )
      .max(14)
      .refine((l) => new Set(l.map((h) => h.dia)).size === l.length, 'Dia da semana repetido')
      .optional(),
    observacao_horario: z.string().trim().max(500).optional(),
    assinatura_padrao: z.string().trim().max(300).optional(),
    orientacao_geral: z.string().trim().max(2000).optional(),
  })
  .strict();

/** Variáveis AUTORIZADAS em modelos de mensagem (D06). Qualquer outra é recusada. */
export const VARIAVEIS_MENSAGEM = [
  'nome_cliente',
  'nome_empresa',
  'produto',
  'data_entrega',
  'horario_atendimento',
] as const;
export const variaveisDoTexto = (texto: string): string[] =>
  [...texto.matchAll(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g)].map((m) => m[1]!);

/** D06: modelo de resposta rápida. Sem `resposta_id` cria; com ele altera (versão esperada). Nada é enviado. */
export const RespostaRapidaEntrada = z
  .object({
    tipo: z.literal('resposta_rapida'),
    resposta_id: idE.optional(),
    versao_esperada: z.number().int().positive().optional(),
    titulo: z.string().trim().min(1).max(100).optional(),
    texto: z.string().trim().min(1).max(2000).optional(),
    canal: z.enum(CANAIS_CONFIGURAVEIS).optional(),
    ativa: z.boolean().optional(),
  })
  .strict();

export const CANAIS_ATENDIMENTO = [
  'whatsapp',
  'instagram',
  'telefone',
  'presencial',
  'email',
  'outro',
] as const;

/** Cadastro de cliente (dados pessoais mínimos). Canais são registro manual. */
export const ClienteEntrada = z
  .object({
    tipo: z.literal('cliente'),
    cliente_id: idE.optional(),
    versao_esperada: z.number().int().positive().optional(),
    cliente_nome: z.string().trim().min(1).max(200),
    cliente_contato: z.string().trim().max(200).optional(),
    cliente_observacoes: z.string().trim().max(1_000).optional(),
    canal: z.enum(CANAIS_ATENDIMENTO).optional(),
    ativo: z.boolean(),
  })
  .strict();

/** Registro (manual) de um atendimento, com rascunho de mensagem que NUNCA é enviado. */
export const AtendimentoEntrada = z
  .object({
    tipo: z.literal('atendimento'),
    atendimento_id: idE.optional(),
    versao_esperada: z.number().int().positive().optional(),
    cliente_id: idE,
    canal: z.enum(CANAIS_ATENDIMENTO),
    data,
    observacoes: z.string().trim().min(1).max(2_000),
    cliente_mensagem_rascunho: z.string().trim().max(2_000).optional(),
    status: z.enum(['aberto', 'resolvido']),
    pedido_id: idE.optional(),
  })
  .strict();

export const ConteudoEntrada = z
  .discriminatedUnion('tipo', [
    ReceitaEntrada,
    ReceitaComposicaoEntrada,
    SocialEntrada,
    PrecoInsumoEntrada,
    ParametrosEntradaBase,
    PrecoProdutoEntrada,
    FornecedorEntrada,
    CompraEntrada,
    EstoqueInicialEntrada,
    MovimentoLoteEntrada,
    EstornoEntrada,
    ConfirmacaoLoteEntrada,
    InsumoParametrosEntrada,
    ProducaoPlanejadaEntrada,
    ProducaoRealizadaEntrada,
    ReservaEntrada,
    LiberacaoReservaEntrada,
    PedidoEntrada,
    EntregaEntrada,
    VendaBalcaoEntrada,
    CancelamentoPedidoEntrada,
    DevolucaoEntrada,
    ReservaPedidoEntrada,
    LiberacaoReservaPedidoEntrada,
    ContaFinanceiraEntrada,
    SaldoInicialEntrada,
    RecebimentoEntrada,
    PagamentoEntrada,
    AporteRetiradaEntrada,
    TaxaEntrada,
    ReembolsoEntrada,
    TransferenciaEntrada,
    ConciliacaoEntrada,
    EstornoFinanceiroEntrada,
    TituloEntrada,
    ParcelamentoCompraEntrada,
    RenegociacaoEntrada,
    CompromissoEntrada,
    EncerramentoCompromissoEntrada,
    RotinaEntrada,
    FechamentoEntrada,
    ConteudoRegistroEntrada,
    MetaEntrada,
    MetaRegistroEntrada,
    MetricaConteudoEntrada,
    MaterialEntrada,
    MaterialVinculoEntrada,
    PedidoClienteEntrada,
    PedidoOrigemEntrada,
    CanalConfigEntrada,
    LimiteAutomacaoEntrada,
    EmpresaConfigEntrada,
    RespostaRapidaEntrada,
    InventarioAberturaEntrada,
    InventarioContagemEntrada,
    InventarioEncerramentoEntrada,
    ClienteEntrada,
    AtendimentoEntrada,
  ])
  .superRefine((c, ctx) => {
    const erro = (m: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message: m });
    if (c.tipo === 'receita_composicao') {
      const ids = c.componentes.map((x) => x.sub_receita_id);
      if (new Set(ids).size !== ids.length) erro('Sub-receita repetida na composição');
      if (ids.includes(c.receita_id)) erro('Uma receita não pode conter a si mesma');
    }
    if (c.tipo === 'parametros' && !ALGUM_PARAMETRO(c)) erro('Informe ao menos um parâmetro');
    if (c.tipo === 'resposta_rapida') {
      if (!c.resposta_id && (!c.titulo || !c.texto)) erro('Para criar, informe título e texto');
      if (c.resposta_id && [c.titulo, c.texto, c.canal, c.ativa].every((v) => v === undefined))
        erro('Informe o que mudar');
      for (const v of variaveisDoTexto(c.texto ?? ''))
        if (!(VARIAVEIS_MENSAGEM as readonly string[]).includes(v))
          erro(`Variável não autorizada: {{${v}}}. Use: ${VARIAVEIS_MENSAGEM.join(', ')}`);
    }
    if (c.tipo === 'empresa_config') {
      const permitidos = CAMPOS_EMPRESA[c.dominio];
      const enviados = Object.keys(c).filter(
        (k) =>
          !['tipo', 'dominio', 'versao_esperada'].includes(k) &&
          (c as Record<string, unknown>)[k] !== undefined,
      );
      if (!enviados.length) erro('Informe ao menos um campo da configuração');
      for (const k of enviados)
        if (!permitidos.includes(k)) erro(`O campo ${k} não pertence ao domínio ${c.dominio}`);
    }
    if (c.tipo === 'limite_automacao') {
      if (c.acao === 'definir' && c.valor === undefined) erro('Informe o valor do limite');
      if (c.acao === 'desativar' && c.valor !== undefined) erro('Desativar não leva valor');
      if (c.chave === 'conteudo_sem_agenda_dias' && c.valor !== undefined && c.valor > 60)
        erro('O limite de dias vai de 1 a 60');
    }
    if (
      c.tipo === 'canal_config' &&
      [
        c.tom,
        c.horario_atendimento,
        c.mensagem_saudacao,
        c.mensagem_fora_horario,
        c.mensagem_encerramento,
        c.orientacoes,
      ].every((v) => v === undefined)
    )
      erro('Informe ao menos um campo do canal');
    if (c.tipo === 'material' && c.natureza === 'aprovado' && (!c.localizacao || !c.sha256))
      erro('Ativo aprovado exige a localização do original e o seu hash SHA-256');
    if (c.tipo === 'metrica_conteudo') {
      if (c.periodo_fim < c.periodo_inicio) erro('O fim do período é anterior ao início');
      if (
        [
          c.alcance,
          c.visualizacoes,
          c.curtidas,
          c.comentarios,
          c.compartilhamentos,
          c.conversoes,
        ].every((v) => v === undefined)
      )
        erro('Informe ao menos uma métrica (o que você não souber, deixe em branco)');
      if (c.conversoes !== undefined && !c.evidencia_conversoes)
        erro('Conversões exigem a evidência de como foram atribuídas a este conteúdo');
      if (c.conversoes === undefined && c.evidencia_conversoes)
        erro('Evidência de conversões sem o número de conversões');
    }
    if (c.tipo === 'confirmacao_lote' && c.validade && c.validade_nao_aplicavel)
      erro('Validade e "não aplicável" são excludentes');
    if (
      c.tipo === 'insumo_parametros' &&
      c.validade_aplicavel === undefined &&
      c.estoque_minimo === undefined &&
      c.alergenicos === undefined
    )
      erro('Informe ao menos um parâmetro');
    if (c.tipo === 'producao_realizada' && Boolean(c.producao_id) === Boolean(c.receita_id))
      erro('Informe producao_id OU receita_id');
    if (c.tipo === 'pedido' && c.data_entrega_prevista < c.data_pedido)
      erro('Entrega prevista anterior ao pedido');
    if (
      (c.tipo === 'pedido' || c.tipo === 'venda_balcao') &&
      c.itens.some(
        (i) => (i.preco_acordado_centavos !== undefined) !== (i.motivo_preco !== undefined),
      )
    )
      erro('Preço acordado exige motivo (e vice-versa)');
    if (c.tipo === 'rotina') {
      if (c.acao === 'criar') {
        if (!c.tipo_rotina || !c.titulo || !c.frequencia || !c.inicio)
          erro('Informe tipo, título, frequência e data de início');
        else {
          if (c.frequencia === 'personalizada' && !c.intervalo)
            erro('Frequência personalizada exige o intervalo em dias');
          if (c.frequencia === 'semanal' && !c.dias_semana)
            erro('Frequência semanal exige os dias da semana');
          if (c.frequencia === 'mensal' && !c.dia_do_mes)
            erro('Frequência mensal exige o dia do mês');
          if (c.fim && c.fim < c.inicio) erro('O encerramento não pode ser antes do início');
          if (c.antecedencia_dias !== undefined && c.tipo_rotina !== 'lembrete')
            erro('Antecedência só vale para lembrete');
        }
      } else {
        if (!c.rotina_id || !c.versao_esperada) erro('Informe a rotina e a versão');
        if (c.acao === 'concluir_ocorrencia' && (!c.data_ocorrencia || !c.evidencia))
          erro('Conclusão exige a data da ocorrência e a evidência');
        if (c.acao === 'dispensar_ocorrencia' && (!c.data_ocorrencia || !c.motivo))
          erro('Dispensa exige a data da ocorrência e o motivo');
      }
    }
    if (c.tipo === 'compromisso_conclusao' && !c.evidencia) erro('Conclusão exige evidência');
    if (c.tipo === 'compromisso_cancelamento' && !c.motivo) erro('Cancelamento exige motivo');
    if (c.tipo === 'transferencia' && c.conta_origem_id === c.conta_destino_id)
      erro('Transferência exige contas diferentes');
    if (c.tipo === 'recebimento' && c.alocar && c.pedido_id) erro('Informe alocar OU pedido_id');
    if (c.tipo === 'pagamento' && c.alocar && c.compras) erro('Informe alocar OU compras');
    if (c.tipo === 'entrega' && !c.itens && !c.ocorrencia_id)
      erro('Informe os itens entregues ou a ocorrência a regularizar');
  });

export type ConteudoEntrada = z.infer<typeof ConteudoEntrada>;
export type CompraEntrada = z.infer<typeof CompraEntrada>;
export type FornecedorEntrada = z.infer<typeof FornecedorEntrada>;
export type EstoqueInicialEntrada = z.infer<typeof EstoqueInicialEntrada>;
export type MovimentoLoteEntrada = z.infer<typeof MovimentoLoteEntrada>;
export type EstornoEntrada = z.infer<typeof EstornoEntrada>;
export type ConfirmacaoLoteEntrada = z.infer<typeof ConfirmacaoLoteEntrada>;
export type InsumoParametrosEntrada = z.infer<typeof InsumoParametrosEntrada>;
export type ProducaoPlanejadaEntrada = z.infer<typeof ProducaoPlanejadaEntrada>;
export type ProducaoRealizadaEntrada = z.infer<typeof ProducaoRealizadaEntrada>;
export type ReservaEntrada = z.infer<typeof ReservaEntrada>;
export type LiberacaoReservaEntrada = z.infer<typeof LiberacaoReservaEntrada>;

export type ReceitaEntrada = z.infer<typeof ReceitaEntrada>;
export type SocialEntrada = z.infer<typeof SocialEntrada>;
export type ReceitaComposicaoEntrada = z.infer<typeof ReceitaComposicaoEntrada>;
export type PrecoInsumoEntrada = z.infer<typeof PrecoInsumoEntrada>;
export type ParametrosEntrada = z.infer<typeof ParametrosEntrada>;
export type PrecoProdutoEntrada = z.infer<typeof PrecoProdutoEntrada>;
export type PedidoEntrada = z.infer<typeof PedidoEntrada>;
export type EntregaEntrada = z.infer<typeof EntregaEntrada>;
export type VendaBalcaoEntrada = z.infer<typeof VendaBalcaoEntrada>;
export type CancelamentoPedidoEntrada = z.infer<typeof CancelamentoPedidoEntrada>;
export type DevolucaoEntrada = z.infer<typeof DevolucaoEntrada>;
export type ReservaPedidoEntrada = z.infer<typeof ReservaPedidoEntrada>;
export type LiberacaoReservaPedidoEntrada = z.infer<typeof LiberacaoReservaPedidoEntrada>;
export type ContaFinanceiraEntrada = z.infer<typeof ContaFinanceiraEntrada>;
export type SaldoInicialEntrada = z.infer<typeof SaldoInicialEntrada>;
export type RecebimentoEntrada = z.infer<typeof RecebimentoEntrada>;
export type PagamentoEntrada = z.infer<typeof PagamentoEntrada>;
export type AporteRetiradaEntrada = z.infer<typeof AporteRetiradaEntrada>;
export type TaxaEntrada = z.infer<typeof TaxaEntrada>;
export type ReembolsoEntrada = z.infer<typeof ReembolsoEntrada>;
export type TransferenciaEntrada = z.infer<typeof TransferenciaEntrada>;
export type ConciliacaoEntrada = z.infer<typeof ConciliacaoEntrada>;
export type EstornoFinanceiroEntrada = z.infer<typeof EstornoFinanceiroEntrada>;
export type TituloEntrada = z.infer<typeof TituloEntrada>;
export type ParcelamentoCompraEntrada = z.infer<typeof ParcelamentoCompraEntrada>;
export type RenegociacaoEntrada = z.infer<typeof RenegociacaoEntrada>;
export type ConteudoRegistroEntrada = z.infer<typeof ConteudoRegistroEntrada>;
export type MetaEntrada = z.infer<typeof MetaEntrada>;
export type MetaRegistroEntrada = z.infer<typeof MetaRegistroEntrada>;
export type MetricaConteudoEntrada = z.infer<typeof MetricaConteudoEntrada>;
export type PedidoClienteEntrada = z.infer<typeof PedidoClienteEntrada>;
export type PedidoOrigemEntrada = z.infer<typeof PedidoOrigemEntrada>;
export type CanalConfigEntrada = z.infer<typeof CanalConfigEntrada>;
export type LimiteAutomacaoEntrada = z.infer<typeof LimiteAutomacaoEntrada>;
export type RespostaRapidaEntrada = z.infer<typeof RespostaRapidaEntrada>;
export type EmpresaConfigEntrada = z.infer<typeof EmpresaConfigEntrada>;
export type InventarioAberturaEntrada = z.infer<typeof InventarioAberturaEntrada>;
export type InventarioContagemEntrada = z.infer<typeof InventarioContagemEntrada>;
export type InventarioEncerramentoEntrada = z.infer<typeof InventarioEncerramentoEntrada>;
export type MaterialEntrada = z.infer<typeof MaterialEntrada>;
export type MaterialVinculoEntrada = z.infer<typeof MaterialVinculoEntrada>;
export type ClienteEntrada = z.infer<typeof ClienteEntrada>;
export type AtendimentoEntrada = z.infer<typeof AtendimentoEntrada>;
export type CompromissoEntrada = z.infer<typeof CompromissoEntrada>;
export type RotinaEntrada = z.infer<typeof RotinaEntrada>;
export type EncerramentoCompromissoEntrada = z.infer<typeof EncerramentoCompromissoEntrada>;
export type FechamentoEntrada = z.infer<typeof FechamentoEntrada>;
