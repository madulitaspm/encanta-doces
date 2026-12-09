import { lista, obj, texto, textoOuNulo, inteiro } from './validadores';
import { validarEntradaAcompanhada, type EntradaAcompanhada } from './validadores03d';
import { metadadosDePagina } from './validadores';

/**
 * Validadores da Fase 03E (Conselho dos Guardiões). Devolvem só o que a interface usa. O texto
 * da conversa é o da PRÓPRIA pessoa; títulos e perguntas de guardião chegam já projetados pelo
 * servidor (perfil restrito recebe só códigos de ação).
 */
export interface Sala {
  id: string;
  nome: string;
}
export const validarSalas = (bruto: unknown): Sala[] =>
  lista(obj(bruto).salas).map((s) => {
    const o = obj(s);
    return { id: texto(o.id), nome: texto(o.nome) };
  });

export interface ConversaResumo {
  id: string;
  sala: string;
  criadoEm: number;
  totalMensagens: number;
  oculta: boolean;
}
export const validarConversas = (bruto: unknown) => {
  const o = obj(bruto);
  return {
    itens: lista(o.conversas).map((c): ConversaResumo => {
      const x = obj(c);
      return {
        id: texto(x.id),
        sala: texto(x.sala),
        criadoEm: inteiro(x.criado_em),
        totalMensagens: inteiro(x.total_mensagens),
        oculta: x.oculta === true,
      };
    }),
    ...metadadosDePagina(o),
  };
};

export interface FonteResposta {
  tipo: 'banco' | 'pesquisa_externa' | 'conhecimento_geral' | 'hipotese';
  detalhe: string;
}
export interface AcaoDoGuardiao {
  ordem: number;
  guardiao: string;
  tipo: string;
  nome: string;
  estado: 'ok' | 'negada' | 'erro' | 'limite' | 'indisponivel';
  resumo: string;
  entradaId: string | null;
  /** Proposta enviada ≠ aprovada ≠ executada (código do servidor). */
  situacaoProposta: string | null;
}
export interface NumeroDaResposta {
  rotulo: string;
  valor: string;
  tipo: 'confirmado' | 'calculado' | 'estimado';
  origem: string;
}
export interface RespostaDoGuardiao {
  id: string;
  guardiao: string;
  estado: 'pendente' | 'respondida' | 'esclarecimento' | 'indisponivel' | 'falhou';
  texto: string | null;
  fontes: FonteResposta[];
  /** Números citados, com a classificação CONFERIDA pelo servidor. */
  numeros: NumeroDaResposta[];
  /** Código do motivo (indisponibilidade ou falha); nunca texto do provedor. */
  erro: string | null;
  modelo: string | null;
  pareceres: {
    execucao: string;
    solicitante: string;
    destino: string;
    estado: string;
    texto: string | null;
    fontes: string[];
  }[];
  podeRetomar: boolean;
  acoes: AcaoDoGuardiao[];
}
const TIPOS_FONTE = ['banco', 'pesquisa_externa', 'conhecimento_geral', 'hipotese'] as const;
const ESTADOS_RESPOSTA = [
  'pendente',
  'respondida',
  'esclarecimento',
  'indisponivel',
  'falhou',
] as const;
const ESTADOS_ACAO = ['ok', 'negada', 'erro', 'limite', 'indisponivel'] as const;
const dentro = <T extends string>(x: unknown, lista: readonly T[]): T => {
  const t = texto(x);
  return (lista as readonly string[]).includes(t) ? (t as T) : falha();
};
const falha = (): never => {
  throw new Error('forma inesperada');
};
function respostaDe(bruto: unknown): RespostaDoGuardiao | null {
  if (bruto === null || bruto === undefined) return null;
  const x = obj(bruto);
  return {
    id: texto(x.id),
    guardiao: texto(x.guardiao),
    estado: dentro(x.estado, ESTADOS_RESPOSTA),
    texto: textoOuNulo(x.texto),
    fontes: (x.fontes === undefined ? [] : lista(x.fontes)).map((f) => {
      const o = obj(f);
      return { tipo: dentro(o.tipo, TIPOS_FONTE), detalhe: texto(o.detalhe) };
    }),
    numeros: (x.numeros === undefined ? [] : lista(x.numeros)).map((n) => {
      const o = obj(n);
      return {
        rotulo: texto(o.rotulo),
        valor: texto(o.valor),
        tipo: dentro(o.tipo, ['confirmado', 'calculado', 'estimado'] as const),
        origem: texto(o.origem),
      };
    }),
    erro: textoOuNulo(x.erro),
    modelo: textoOuNulo(x.modelo),
    podeRetomar: x.pode_retomar === true,
    pareceres: lista(x.pareceres ?? []).map((p) => {
      const o = obj(p);
      return {
        execucao: texto(o.execucao),
        solicitante: texto(o.solicitante),
        destino: texto(o.destino),
        estado: texto(o.estado),
        texto: textoOuNulo(o.texto),
        fontes: lista(o.fontes).map(texto),
      };
    }),
    acoes: (x.acoes === undefined ? [] : lista(x.acoes)).map((a) => {
      const o = obj(a);
      return {
        ordem: inteiro(o.ordem),
        guardiao: texto(o.guardiao),
        tipo: texto(o.tipo),
        nome: texto(o.nome),
        estado: dentro(o.estado, ESTADOS_ACAO),
        resumo: texto(o.resumo),
        entradaId: textoOuNulo(o.entrada_id),
        situacaoProposta: textoOuNulo(o.situacao_proposta),
      };
    }),
  };
}

export interface EstadoAgentes {
  ativos: boolean;
  modo: 'real' | 'teste' | 'desativado';
  modelo: string | null;
}
export const validarEstadoAgentes = (bruto: unknown): EstadoAgentes => {
  const o = obj(bruto);
  return {
    ativos: o.ativos === true,
    modo: dentro(o.modo, ['real', 'teste', 'desativado'] as const),
    modelo: textoOuNulo(o.modelo),
  };
};

export interface MensagemConversa {
  id: string;
  criadoEm: number;
  /** `null` quando o conteúdo está oculto (a permissão para a sala foi removida). */
  conteudo: string | null;
  conteudoOculto: boolean;
  situacao: EntradaAcompanhada | null;
  /** Resposta do guardião (agente real) a esta mensagem, com o rastro verificável. */
  resposta: RespostaDoGuardiao | null;
}
export interface ConversaDetalhe {
  id: string;
  sala: string;
  criadoEm: number;
  oculta: boolean;
  mensagens: MensagemConversa[];
  /** Total de mensagens da conversa e cursor das ANTERIORES (A018-04: a página traz as mais recentes). */
  totalMensagens: number;
  proximoCursor: string | null;
}
const mensagemDe = (m: unknown): MensagemConversa => {
  const x = obj(m);
  return {
    id: texto(x.id),
    criadoEm: inteiro(x.criado_em),
    conteudo: textoOuNulo(x.conteudo),
    conteudoOculto: x.conteudo_oculto === true,
    situacao:
      x.entrada === null || x.entrada === undefined ? null : validarEntradaAcompanhada(x.entrada),
    resposta: respostaDe(x.resposta),
  };
};
export function validarConversaDetalhe(bruto: unknown): ConversaDetalhe {
  const o = obj(bruto);
  const c = obj(o.conversa);
  return {
    id: texto(c.id),
    sala: texto(c.sala),
    criadoEm: inteiro(c.criado_em),
    oculta: c.oculta === true,
    mensagens: lista(o.mensagens).map(mensagemDe),
    totalMensagens: o.total_mensagens === undefined ? 0 : inteiro(o.total_mensagens),
    proximoCursor: textoOuNulo(o.proximo_cursor),
  };
}

/** Página de mensagens ANTERIORES (mesma forma da conversa; só as mensagens e o cursor interessam). */
export const validarMensagensAnteriores = (
  bruto: unknown,
): { mensagens: MensagemConversa[]; proximoCursor: string | null } => {
  const o = obj(bruto);
  return {
    mensagens: lista(o.mensagens).map(mensagemDe),
    proximoCursor: textoOuNulo(o.proximo_cursor),
  };
};

export const validarConversaCriada = (bruto: unknown): { id: string; sala: string } => {
  const o = obj(bruto);
  const id = texto(o.id);
  if (id === '') throw new Error('conversa sem identificador');
  return { id, sala: texto(o.sala) };
};

export interface MensagemEnviada {
  mensagemId: string;
  entradaId: string | null;
  reenvio: boolean;
}
export const validarMensagemEnviada = (bruto: unknown): MensagemEnviada => {
  const o = obj(bruto);
  const mensagemId = texto(o.mensagem_id);
  if (mensagemId === '') throw new Error('mensagem sem identificador');
  return { mensagemId, entradaId: textoOuNulo(o.entrada_id), reenvio: o.reenvio === true };
};

export interface LinhaConsumoIA {
  rotulo: string;
  respostas: number;
  tokensEntrada: number;
  tokensSaida: number;
  neuronsEstimados: number;
}
export interface ConsumoIA {
  dia: string;
  renovaEm: string;
  chamadas: number;
  limiteChamadas: number;
  neuronsReservados: number;
  neuronsEstimados: number;
  limiteNeurons: number;
  globalChamadas: number;
  globalNeuronsReservados: number;
  globalNeuronsEstimados: number;
  tokensEntrada: number;
  tokensSaida: number;
  modelo: string | null;
  porGuardiao: LinhaConsumoIA[];
  porReuniao: LinhaConsumoIA[];
}
const linhaConsumo = (x: unknown, rotulo: string): LinhaConsumoIA => {
  const o = obj(x);
  return {
    rotulo,
    respostas: inteiro(o.respostas),
    tokensEntrada: inteiro(o.tokens_entrada),
    tokensSaida: inteiro(o.tokens_saida),
    neuronsEstimados: inteiro(o.neurons_estimados),
  };
};
export const validarConsumoIA = (bruto: unknown): ConsumoIA => {
  const o = obj(bruto);
  return {
    dia: texto(o.dia),
    renovaEm: texto(o.renova_em),
    chamadas: inteiro(o.global_chamadas),
    limiteChamadas: inteiro(o.limite_chamadas_dia),
    neuronsReservados: inteiro(o.global_neurons_reservados),
    neuronsEstimados: inteiro(o.global_neurons_estimados),
    limiteNeurons: inteiro(o.limite_neurons_dia),
    globalChamadas: inteiro(o.global_chamadas),
    globalNeuronsReservados: inteiro(o.global_neurons_reservados),
    globalNeuronsEstimados: inteiro(o.global_neurons_estimados),
    tokensEntrada: inteiro(o.tokens_entrada),
    tokensSaida: inteiro(o.tokens_saida),
    modelo: textoOuNulo(o.modelo),
    porGuardiao: lista(o.por_guardiao).map((g) => linhaConsumo(g, texto(obj(g).guardiao))),
    porReuniao: lista(o.por_reuniao).map((r) => linhaConsumo(r, texto(obj(r).id))),
  };
};
