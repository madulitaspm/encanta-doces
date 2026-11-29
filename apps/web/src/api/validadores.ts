import { ErroApi } from './erros';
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
export interface PropostaPendente {
  id: string;
  titulo: string;
  tipoAcao: string;
  estadoDecisao: string;
  comBloqueios: boolean;
}

export const LIMITE_APROVACOES = 200; // LIMIT da rota GET /api/aprovacoes
export const LIMITE_LISTAS = 500; // LIMIT das rotas de alertas e compromissos

export function validarPropostas(bruto: unknown): PropostaPendente[] {
  return lista(obj(bruto).propostas).map((p) => {
    const o = obj(p);
    return {
      id: texto(o.id),
      titulo: texto(o.titulo),
      tipoAcao: texto(o.action_type),
      estadoDecisao: texto(o.estado_decisao),
      comBloqueios: Array.isArray(o.bloqueios) && o.bloqueios.length > 0,
    };
  });
}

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
export const PERFIS_COM_TEXTO_LIVRE: readonly Perfil[] = ['proprietaria'];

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
