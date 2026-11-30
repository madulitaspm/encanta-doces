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

export interface MensagemConversa {
  id: string;
  criadoEm: number;
  /** `null` quando o conteúdo está oculto (a permissão para a sala foi removida). */
  conteudo: string | null;
  conteudoOculto: boolean;
  situacao: EntradaAcompanhada | null;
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
