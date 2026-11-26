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

export const ParametrosEntrada = z
  .object({
    tipo: z.literal('parametros'),
    valor_hora_centavos: inteiroNaoNegativo.optional(),
    taxa_percentual_pb: z.number().int().min(0).max(9_999).optional(),
    tarifa_fixa_centavos: inteiroNaoNegativo.optional(),
  })
  .strict()
  .refine(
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

export const ConteudoEntrada = z.union([
  ReceitaEntrada,
  PrecoInsumoEntrada,
  ParametrosEntrada,
  PrecoProdutoEntrada,
]);

export type ConteudoEntrada = z.infer<typeof ConteudoEntrada>;
export type ReceitaEntrada = z.infer<typeof ReceitaEntrada>;
export type PrecoInsumoEntrada = z.infer<typeof PrecoInsumoEntrada>;
export type ParametrosEntrada = z.infer<typeof ParametrosEntrada>;
export type PrecoProdutoEntrada = z.infer<typeof PrecoProdutoEntrada>;
