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
  })
  .strict();

export const ParametrosEntrada = ParametrosEntradaBase.refine(
  (p) =>
    p.valor_hora_centavos !== undefined ||
    p.taxa_percentual_pb !== undefined ||
    p.tarifa_fixa_centavos !== undefined,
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

export const ConteudoEntrada = z
  .discriminatedUnion('tipo', [
    ReceitaEntrada,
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
  ])
  .superRefine((c, ctx) => {
    const erro = (m: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message: m });
    if (
      c.tipo === 'parametros' &&
      c.valor_hora_centavos === undefined &&
      c.taxa_percentual_pb === undefined &&
      c.tarifa_fixa_centavos === undefined
    )
      erro('Informe ao menos um parâmetro');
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
