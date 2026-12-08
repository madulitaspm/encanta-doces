import type { IdGuardiao } from '@encanta/guardians';
import type { SaidaAgente } from '@encanta/schemas';

export type TipoEfeito =
  | 'insumo.criar'
  | 'insumo_alias.criar'
  | 'preco_insumo.registrar'
  | 'produto.criar'
  | 'receita.criar'
  | 'receita_versao.criar'
  | 'ficha.registrar'
  | 'preco_produto.registrar'
  | 'parametros.definir'
  // Fase 02B
  | 'fornecedor.criar'
  | 'compra.registrar'
  | 'lote.criar'
  | 'movimento.registrar'
  | 'reserva.criar'
  | 'reserva.liberar'
  | 'producao.planejar'
  | 'producao.realizar'
  | 'lote.confirmar'
  | 'insumo.parametros'
  // Fase 02C
  | 'preco_acordado.registrar'
  | 'pedido.criar'
  | 'titulo.criar'
  | 'titulo.ajustar'
  | 'reserva_pedido.criar'
  | 'reserva_pedido.liberar'
  | 'venda.baixar'
  | 'entrega.registrar'
  | 'ocorrencia_entrega.registrar'
  | 'pedido.cancelar'
  | 'devolucao.registrar'
  | 'compromisso.criar'
  | 'compromisso.encerrar'
  | 'rotina.criar'
  | 'rotina.estado'
  | 'rotina.ocorrencia'
  | 'conta.criar'
  | 'saldo_inicial.definir'
  | 'movimento_financeiro.registrar'
  | 'transferencia.registrar'
  | 'alocacao.registrar'
  | 'movimento_financeiro.estornar'
  | 'titulo.renegociar'
  | 'fechamento.registrar'
  // Conclusão: conteúdo e metas
  | 'conteudo.salvar'
  | 'meta.salvar'
  | 'meta_registro.registrar'
  | 'metrica_conteudo.registrar'
  | 'material.salvar'
  | 'material.vincular'
  | 'pedido_cliente.vincular'
  | 'pedido_origem.registrar'
  | 'canal_config.salvar'
  | 'limite_automacao.salvar'
  | 'receita_composicao.salvar'
  | 'social.salvar'
  | 'empresa_config.salvar'
  | 'resposta_rapida.salvar'
  | 'inventario.abrir'
  | 'inventario.contar'
  | 'inventario.encerrar'
  | 'cliente.salvar'
  | 'atendimento.salvar';

export interface EfeitoRascunho {
  /** Efeitos da mesma etapa são atômicos; etapas distintas são separáveis (retomáveis). */
  etapa: number;
  tipo: TipoEfeito;
  dados: Record<string, unknown>;
  obrigatorio: boolean;
  /** Só o efeito de preço é excluível ("manter preço"). */
  excluivel?: boolean;
}

/** Proposta montada por um guardião; gravada SOMENTE pelo motor da Central. */
export interface PropostaRascunho {
  chave: string;
  agente: IdGuardiao;
  actionType: string;
  nivel: 'aprovacao' | 'sensivel';
  individual: boolean;
  objetoTipo:
    | 'receita'
    | 'insumo'
    | 'produto'
    | 'parametros'
    | 'compra'
    | 'fornecedor'
    | 'lote'
    | 'producao'
    | 'reserva'
    | 'movimento'
    | 'pedido'
    | 'titulo'
    | 'entrega'
    | 'compromisso'
    | 'rotina'
    | 'material'
    | 'canal_config'
    | 'limite_automacao'
    | 'receita_composicao'
    | 'social'
    | 'empresa_config'
    | 'resposta_rapida'
    | 'inventario'
    | 'conta'
    | 'movimento_financeiro'
    | 'fechamento'
    | 'conteudo'
    | 'cliente'
    | 'meta';
  objetoId: string;
  expectedVersion: number;
  saida: SaidaAgente;
  antes: unknown;
  depois: unknown;
  bloqueios: string[];
  faltantes: string[];
  efeitos: EfeitoRascunho[];
  dependencias: { chave: string; inseparavel: boolean }[];
  /** Ferramentas do guardião efetivamente usadas (auditoria). */
  ferramentas: string[];
  /** Sem expiração padrão (Auditoria 005): só com prazo específico e justificativa. */
  expiracao?: { em: number; justificativa: string };
}

export interface PropostaBanco {
  id: string;
  empresa_id: string;
  grupo_id: string;
  agente_id: IdGuardiao;
  action_type: string;
  nivel: 'aprovacao' | 'sensivel';
  individual: number;
  objeto_tipo: string;
  objeto_id: string;
  expected_version: number;
  payload: string;
  antes: string | null;
  depois: string | null;
  bloqueios: string;
  faltantes: string;
  estado_decisao: string;
  estado_execucao: string;
  motivo_estado: string | null;
  versao: number;
  revisao_de: string | null;
  expira_em: number | null;
  criado_em: number;
}

export interface EfeitoBanco {
  id: string;
  proposta_id: string;
  ordem: number;
  etapa: number;
  tipo: TipoEfeito;
  dados: string;
  chave_idempotencia: string;
  obrigatorio: number;
  excluivel: number;
  estado: 'pendente' | 'concluido' | 'excluido';
}

export class ErroCentral extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409 | 422,
    readonly codigo: string,
    readonly detalhes: Record<string, unknown> = {},
  ) {
    super(codigo);
  }
}
