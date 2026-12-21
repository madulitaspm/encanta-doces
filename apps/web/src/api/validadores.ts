import { FUSO_PADRAO, fusoReconhecido } from '../formato/fuso';
import { PERFIS_COM_TEXTO_LIVRE } from '../seguranca';
import { ErroApi } from './erros';
import type { Pagina } from './useMaisPaginas';
import {
  ehPerfil,
  ehPermissao,
  type Perfil,
  type Permissao,
  type Sessao,
} from '../sessao/permissoes';

/**
 * Validadores de resposta (03A-5/7). Cada um devolve um objeto NOVO com só os campos que a
 * interface usa: o restante (inclusive textos livres, `detalhes`, `observacoes`, `evidencia*`,
 * `motivo*`) nunca entra no estado nem na árvore de componentes. Isto é REDUÇÃO DE EXPOSIÇÃO no
 * navegador, não proteção: enquanto a regra fixa do servidor (N4, opção A) não existir, o
 * servidor ainda envia esses campos e eles aparecem na aba de rede (matriz V6, "Limite da
 * proteção na interface"). Forma inesperada lança erro (fail-closed).
 */
type Obj = Record<string, unknown>;

const falha = (): never => {
  throw new Error('forma inesperada');
};
export const obj = (x: unknown): Obj =>
  typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Obj) : falha();
export const lista = (x: unknown): unknown[] => (Array.isArray(x) ? x : falha());
export const texto = (x: unknown): string => (typeof x === 'string' ? x : falha());
export const textoOuNulo = (x: unknown): string | null =>
  x === null || x === undefined ? null : texto(x);
export const inteiro = (x: unknown): number =>
  typeof x === 'number' && Number.isSafeInteger(x) ? x : falha();
export const inteiroOuNulo = (x: unknown): number | null => (x === null ? null : inteiro(x));

// ---------- sessão ----------
export function validarSessao(bruto: unknown): Sessao {
  const o = obj(bruto);
  const perfil = o.perfil;
  if (!ehPerfil(perfil)) return falha();
  const permissoes = lista(o.permissoes).filter(ehPermissao); // desconhecida = ignorada (nega)
  return {
    usuario: texto(o.usuario),
    perfil,
    empresa: texto(o.empresa),
    permissoes: permissoes as readonly Permissao[],
    // Fuso informado pelo servidor; ausente ou irreconhecível cai no padrão do produto (mesmo do servidor).
    fuso: fusoReconhecido(o.fuso) ? o.fuso : FUSO_PADRAO,
    nomeExibicao:
      typeof o.nomeExibicao === 'string' && o.nomeExibicao !== '' ? o.nomeExibicao : null,
    tema: o.tema === 'encanta' ? 'encanta' : 'grimorium',
    fundadora: o.fundadora === true,
    fundadoraAberta: o.fundadoraAberta === true,
    empresaNome: typeof o.empresaNome === 'string' ? o.empresaNome : '',
    empresaLogo: o.empresaLogo === true,
    perfilConcluido: typeof o.perfilConcluido === 'boolean' ? o.perfilConcluido : null,
    assinatura:
      o.assinatura === 'bloqueado' || o.assinatura === 'liberado' ? o.assinatura : 'sem_compra',
  };
}

// ---------- indicadores ----------
export interface ValoresAbertos {
  abertoCentavos: number;
  vencidoCentavos: number;
}
export interface IndicadoresPeriodo {
  periodo: { inicio: string; fim: string };
  faturamento: { reconhecidoCentavos: number; devolucoesCentavos: number; liquidoCentavos: number };
  contasAReceber: ValoresAbertos;
  contasAPagar: ValoresAbertos;
  /** Despesas registradas no Financeiro por competência no período (nulo se o servidor não informar). */
  despesasCentavos: number | null;
  caixa: {
    variacaoCentavos: number;
    qualidade: 'confirmado' | 'incompleto';
    contas: { id: string; nome: string; saldoFinalCentavos: number | null }[];
  };
  resultado: { disponivel: false; motivo: string };
  completo: boolean;
  pendencias: string[];
}

const abertos = (x: unknown): ValoresAbertos => {
  const o = obj(x);
  return {
    abertoCentavos: inteiro(o.aberto_centavos),
    vencidoCentavos: inteiro(o.vencido_centavos),
  };
};

export function validarIndicadores(bruto: unknown): IndicadoresPeriodo {
  const o = obj(bruto);
  const periodo = obj(o.periodo);
  const fat = obj(o.faturamento);
  const caixa = obj(o.caixa);
  const resultado = obj(o.resultado);
  const qualidade = texto(caixa.qualidade);
  if (qualidade !== 'confirmado' && qualidade !== 'incompleto') return falha();
  // O resultado (lucro/margem) é Q7 pendente: o servidor envia null. Se um dia vier número, esta
  // fase não o exibe (não há regra aprovada): trata como forma inesperada.
  if (resultado.lucro !== null || resultado.margem !== null) return falha();
  return {
    periodo: { inicio: texto(periodo.inicio), fim: texto(periodo.fim) },
    faturamento: {
      reconhecidoCentavos: inteiro(fat.reconhecido_centavos),
      devolucoesCentavos: inteiro(fat.devolucoes_centavos),
      liquidoCentavos: inteiro(fat.liquido_centavos),
    },
    contasAReceber: abertos(o.contas_a_receber),
    contasAPagar: abertos(o.contas_a_pagar),
    despesasCentavos:
      o.despesas_competencia_centavos === undefined
        ? null
        : inteiroOuNulo(o.despesas_competencia_centavos),
    caixa: {
      variacaoCentavos: inteiro(caixa.variacao_centavos),
      qualidade,
      contas: lista(caixa.contas).map((c) => {
        const co = obj(c);
        return {
          id: texto(co.conta_id),
          nome: texto(co.nome),
          saldoFinalCentavos: inteiroOuNulo(co.saldo_final),
        };
      }),
    },
    resultado: { disponivel: false, motivo: texto(resultado.motivo) },
    completo: o.completo === true,
    pendencias: lista(o.pendencias).map(texto),
  };
}

/**
 * Validador do período SOLICITADO: se o servidor responder para outras datas, a resposta é recusada
 * (Auditoria 015). Nada é exibido sob um período que não é o pedido.
 */
export function criarValidadorIndicadores(inicio: string, fim: string) {
  return (bruto: unknown): IndicadoresPeriodo => {
    const r = validarIndicadores(bruto);
    if (r.periodo.inicio !== inicio || r.periodo.fim !== fim)
      throw new ErroApi('periodo-divergente');
    return r;
  };
}

// ---------- aprovações ----------
export const LIMITE_APROVACOES = 200; // LIMIT da rota GET /api/aprovacoes
export const LIMITE_LISTAS = 500; // LIMIT das rotas de alertas e compromissos

// ---------- alertas (por domínio, sempre separados) ----------
export interface AlertaItem {
  id: string;
  rotulo: string; // identificação estruturada do item (nunca texto livre)
  janela: string;
}

/** `detalhes` (JSON livre) é descartado: não há classificação aprovada (N6, C3). */
export function validarAlertasOperacionais(bruto: unknown): AlertaItem[] {
  return lista(obj(bruto).alertas).map((a) => {
    const o = obj(a);
    return {
      id: texto(o.id),
      rotulo: `${texto(o.dominio)} · ${texto(o.item_tipo)} ${texto(o.item_id)}`,
      janela: texto(o.janela),
    };
  });
}

/** Alertas de estoque/validade com os campos estruturados (para a tela de Estoque); `detalhes` descartado. */
export interface AlertaEstoque {
  id: string;
  itemTipo: string;
  itemId: string;
  janela: string;
}
export function validarAlertasDeEstoque(bruto: unknown): AlertaEstoque[] {
  return lista(obj(bruto).alertas).flatMap((a) => {
    const o = obj(a);
    return texto(o.dominio) === 'validade_alimentar'
      ? [
          {
            id: texto(o.id),
            itemTipo: texto(o.item_tipo),
            itemId: texto(o.item_id),
            janela: texto(o.janela),
          },
        ]
      : [];
  });
}

export function validarAlertasCompromissos(bruto: unknown): AlertaItem[] {
  return lista(obj(bruto).alertas).map((a) => {
    const o = obj(a);
    return {
      id: texto(o.id),
      rotulo: `${texto(o.tipo_compromisso)} · ${texto(o.responsavel)}`,
      janela: texto(o.janela),
    };
  });
}

export function validarAlertasFinanceiros(bruto: unknown): AlertaItem[] {
  return lista(obj(bruto).alertas).map((a) => {
    const o = obj(a);
    return {
      id: texto(o.id),
      rotulo: `${texto(o.item_tipo)} ${texto(o.item_id)}`,
      janela: texto(o.janela),
    };
  });
}

// ---------- compromissos ----------
export interface Compromisso {
  id: string;
  tipo: string;
  responsavel: string;
  prazo: string | null;
  estado: 'pendente' | 'concluido' | 'cancelado';
  /** Texto livre. Só chega à tela para a proprietária (regra temporária N6 para Produção). */
  descricao: string | null;
}

/**
 * Lista única de campos de texto livre de compromissos (N6): `descricao`,
 * `evidencia_conclusao` e `motivo_cancelamento`. A tela de Minha empresa só usa `descricao`, e só
 * para a proprietária; os outros dois nunca são lidos. Perfil desconhecido recebe o mínimo.
 */
export { PERFIS_COM_TEXTO_LIVRE };

export function criarValidadorCompromissos(perfil: Perfil) {
  const comTexto = PERFIS_COM_TEXTO_LIVRE.includes(perfil);
  return (bruto: unknown): Compromisso[] =>
    lista(obj(bruto).compromissos).map((c) => {
      const o = obj(c);
      const estado = texto(o.estado);
      if (estado !== 'pendente' && estado !== 'concluido' && estado !== 'cancelado') return falha();
      return {
        id: texto(o.id),
        tipo: texto(o.tipo),
        responsavel: texto(o.responsavel),
        prazo: textoOuNulo(o.prazo),
        estado,
        descricao: comTexto ? texto(o.descricao) : null,
      };
    });
}

// ---------- Central de Aprovações (Fase 03B) ----------
export type EstadoDecisao =
  | 'pendente'
  | 'em_revisao'
  | 'aprovada'
  | 'rejeitada'
  | 'adiada'
  | 'invalidada'
  | 'expirada';
export type EstadoExecucao = 'nao_iniciada' | 'executando' | 'concluida' | 'parcial' | 'falhou';

export const ESTADOS_DECISAO: readonly EstadoDecisao[] = [
  'pendente',
  'em_revisao',
  'aprovada',
  'rejeitada',
  'adiada',
  'invalidada',
  'expirada',
];
export const ESTADOS_EXECUCAO: readonly EstadoExecucao[] = [
  'nao_iniciada',
  'executando',
  'concluida',
  'parcial',
  'falhou',
];

const estadoDecisao = (x: unknown): EstadoDecisao => {
  const v = texto(x);
  return (ESTADOS_DECISAO as readonly string[]).includes(v) ? (v as EstadoDecisao) : falha();
};
const estadoExecucao = (x: unknown): EstadoExecucao => {
  const v = texto(x);
  return (ESTADOS_EXECUCAO as readonly string[]).includes(v) ? (v as EstadoExecucao) : falha();
};
const listaDeTextos = (x: unknown): string[] => lista(x).map(texto);

/** Linha da lista da Central (GET /api/aprovacoes). */
export interface PropostaResumo {
  id: string;
  grupoId: string;
  agenteId: string;
  tipoAcao: string;
  objetoTipo: string;
  estadoDecisao: EstadoDecisao;
  estadoExecucao: EstadoExecucao;
  versao: number;
  individual: boolean;
  bloqueios: string[];
  titulo: string;
}

export function validarResumos(bruto: unknown): PropostaResumo[] {
  return lista(obj(bruto).propostas).map((p) => {
    const o = obj(p);
    return {
      id: texto(o.id),
      grupoId: texto(o.grupo_id),
      agenteId: texto(o.agente_id),
      tipoAcao: texto(o.action_type),
      objetoTipo: texto(o.objeto_tipo),
      estadoDecisao: estadoDecisao(o.estado_decisao),
      estadoExecucao: estadoExecucao(o.estado_execucao),
      versao: inteiro(o.versao),
      individual: o.individual === 1 || o.individual === true,
      bloqueios: listaDeTextos(o.bloqueios),
      titulo: texto(o.titulo),
    };
  });
}

/** Metadados de paginação do servidor (aditivos): ausentes → null (comportamento antigo, pelo limite). */
export function metadadosDePagina(o: Record<string, unknown>): {
  total: number | null;
  proximoCursor: string | null;
} {
  const t = o.total;
  const c = o.proximo_cursor;
  return {
    total: typeof t === 'number' && Number.isInteger(t) && t >= 0 ? t : null,
    proximoCursor: typeof c === 'string' && c.length > 0 && c.length < 400 ? c : null,
  };
}

export type PaginaResumos = Pagina<PropostaResumo>;

export function validarPaginaResumos(bruto: unknown): PaginaResumos {
  return { itens: validarResumos(bruto), ...metadadosDePagina(obj(bruto)) };
}

export interface PropostaCompleta {
  id: string;
  grupoId: string;
  agenteId: string;
  tipoAcao: string;
  nivel: 'aprovacao' | 'sensivel';
  individual: boolean;
  objetoTipo: string;
  objetoId: string;
  antes: unknown;
  depois: unknown;
  bloqueios: string[];
  faltantes: string[];
  estadoDecisao: EstadoDecisao;
  estadoExecucao: EstadoExecucao;
  motivoEstado: string | null;
  versao: number;
  revisaoDe: string | null;
  criadoEm: number;
  atualizadoEm: number;
  /** Do `payload` da saída do guardião; ausentes quando o payload não os traz. */
  premissas: string[];
  calculos: Record<string, unknown>;
  confianca: number | null;
  fontes: string[];
}

function proposta(bruto: unknown): PropostaCompleta {
  const o = obj(bruto);
  const nivel = texto(o.nivel);
  if (nivel !== 'aprovacao' && nivel !== 'sensivel') return falha();
  const payload =
    typeof o.payload === 'object' && o.payload !== null && !Array.isArray(o.payload)
      ? (o.payload as Obj)
      : {};
  const calculos = payload.calculations;
  return {
    id: texto(o.id),
    grupoId: texto(o.grupo_id),
    agenteId: texto(o.agente_id),
    tipoAcao: texto(o.action_type),
    nivel,
    individual: o.individual === 1 || o.individual === true,
    objetoTipo: texto(o.objeto_tipo),
    objetoId: texto(o.objeto_id),
    antes: o.antes ?? null,
    depois: o.depois ?? null,
    bloqueios: listaDeTextos(o.bloqueios),
    faltantes: listaDeTextos(o.faltantes),
    estadoDecisao: estadoDecisao(o.estado_decisao),
    estadoExecucao: estadoExecucao(o.estado_execucao),
    motivoEstado: textoOuNulo(o.motivo_estado),
    versao: inteiro(o.versao),
    revisaoDe: textoOuNulo(o.revisao_de),
    criadoEm: inteiro(o.criado_em),
    atualizadoEm: inteiro(o.atualizado_em),
    premissas: Array.isArray(payload.assumptions)
      ? payload.assumptions.filter((x): x is string => typeof x === 'string')
      : [],
    calculos:
      typeof calculos === 'object' && calculos !== null && !Array.isArray(calculos)
        ? (calculos as Record<string, unknown>)
        : {},
    confianca:
      typeof payload.confidence === 'number' && Number.isFinite(payload.confidence)
        ? payload.confidence
        : null,
    fontes: Array.isArray(payload.source_ids)
      ? payload.source_ids.filter((x): x is string => typeof x === 'string')
      : [],
  };
}

export interface GrupoCompleto {
  grupo: {
    id: string;
    titulo: string;
    entradaId: string | null;
    perguntas: string[];
    criadoEm: number;
  };
  propostas: PropostaCompleta[];
  dependencias: { propostaId: string; dependeDeId: string; inseparavel: boolean }[];
}

export function validarGrupo(bruto: unknown): GrupoCompleto {
  const o = obj(bruto);
  const g = obj(o.grupo);
  return {
    grupo: {
      id: texto(g.id),
      titulo: texto(g.titulo),
      entradaId: textoOuNulo(g.entrada_id),
      perguntas: listaDeTextos(g.perguntas),
      criadoEm: inteiro(g.criado_em),
    },
    propostas: lista(o.propostas).map(proposta),
    dependencias: lista(o.dependencias).map((d) => {
      const x = obj(d);
      return {
        propostaId: texto(x.proposta_id),
        dependeDeId: texto(x.depende_de_id),
        inseparavel: x.inseparavel === 1 || x.inseparavel === true,
      };
    }),
  };
}

export interface Efeito {
  id: string;
  ordem: number;
  etapa: number;
  tipo: string;
  obrigatorio: boolean;
  excluivel: boolean;
  estado: 'pendente' | 'concluido' | 'excluido';
  concluidoEm: number | null;
}
export interface RegistroDecisao {
  acao: string;
  usuarioId: string;
  versaoProposta: number;
  motivo: string | null;
  loteId: string | null;
  criadoEm: number;
}
export interface DetalheProposta {
  proposta: PropostaCompleta;
  efeitos: Efeito[];
  decisoes: RegistroDecisao[];
  consultasAnteriores: { nome: string; tipo: string }[];
}

export function validarDetalheProposta(bruto: unknown): DetalheProposta {
  const o = obj(bruto);
  return {
    proposta: proposta(o.proposta),
    consultasAnteriores: lista(o.consultas_anteriores ?? []).map((c) => {
      const x = obj(c);
      return { nome: texto(x.nome), tipo: texto(x.tipo) };
    }),
    efeitos: lista(o.efeitos).map((e) => {
      const x = obj(e);
      const estado = texto(x.estado);
      if (estado !== 'pendente' && estado !== 'concluido' && estado !== 'excluido') return falha();
      return {
        id: texto(x.id),
        ordem: inteiro(x.ordem),
        etapa: inteiro(x.etapa),
        tipo: texto(x.tipo),
        obrigatorio: x.obrigatorio === 1 || x.obrigatorio === true,
        excluivel: x.excluivel === 1 || x.excluivel === true,
        estado,
        concluidoEm:
          x.concluido_em === null || x.concluido_em === undefined ? null : inteiro(x.concluido_em),
      };
    }),
    decisoes: lista(o.decisoes).map((d) => {
      const x = obj(d);
      return {
        acao: texto(x.acao),
        usuarioId: texto(x.usuario_id),
        versaoProposta: inteiro(x.versao_proposta),
        motivo: textoOuNulo(x.motivo),
        loteId: textoOuNulo(x.lote_id),
        criadoEm: inteiro(x.criado_em),
      };
    }),
  };
}

/** Resposta de POST de decisão e de lote. */
export interface ResultadoDecisao {
  status: 'decidida' | 'ja_decidida';
  propostas: { id: string; estadoDecisao: EstadoDecisao; versao: number }[];
}

export function validarResultadoDecisao(bruto: unknown): ResultadoDecisao {
  const o = obj(bruto);
  const status = texto(o.status);
  if (status !== 'decidida' && status !== 'ja_decidida') return falha();
  return {
    status,
    propostas: lista(o.propostas).map((p) => {
      const x = obj(p);
      return {
        id: texto(x.id),
        estadoDecisao: estadoDecisao(x.estado_decisao),
        versao: inteiro(x.versao),
      };
    }),
  };
}

export const validarRetomada = (bruto: unknown): { tarefa: string } => ({
  tarefa: texto(obj(bruto).tarefa),
});
