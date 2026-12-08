/**
 * D16 — lógica pura da reunião visual da Tábula. Só reapresenta o que o servidor JÁ registrou:
 * cada fala real vira um passo. Não há consulta entre Guardiões na Tábula (o servidor as bloqueia
 * nas rodadas), então não existe "destinatário" para mostrar; nada é inventado nem calculado.
 */
export interface FalaReal {
  ordem: number;
  sala: string;
  sintese: boolean;
  estado: string;
  texto: string | null;
  fontes: readonly { tipo: string; detalhe: string }[];
}

export interface Passo {
  ordem: number;
  sala: string;
  /** Nome de quem fala, já legível. */
  autor: string;
  /** Texto COMPLETO da fala registrada (ou o estado registrado quando não houve texto). */
  texto: string;
  /** Verdadeiro se não havia texto e o que aparece é o estado real do parecer. */
  semTexto: boolean;
  fontes: number;
  sintese: boolean;
}

export function passosDaReuniao(
  falas: readonly FalaReal[],
  nomeDe: (sala: string) => string,
): Passo[] {
  return [...falas]
    .sort((a, b) => a.ordem - b.ordem)
    .map((f) => ({
      ordem: f.ordem,
      sala: f.sala,
      autor: f.sintese ? 'Síntese (Sábio)' : nomeDe(f.sala),
      texto: f.texto ?? f.estado.replaceAll('_', ' '),
      semTexto: f.texto === null,
      fontes: f.fontes.length,
      sintese: f.sintese,
    }));
}

export interface EstadoReuniao {
  indice: number;
  tocando: boolean;
}
export type AcaoReuniao =
  | { tipo: 'inicio' }
  | { tipo: 'voltar' }
  | { tipo: 'avancar' }
  | { tipo: 'alternar' }
  | { tipo: 'passo' }
  | { tipo: 'ir'; indice: number };

export const REUNIAO_INICIAL: EstadoReuniao = { indice: 0, tocando: true };

/** Navegar à mão pausa a reprodução visual; só "Do início" e "Continuar" voltam a tocar. */
export function reduzirReuniao(e: EstadoReuniao, a: AcaoReuniao, total: number): EstadoReuniao {
  const ultimo = total > 0 ? total - 1 : 0;
  const atual = e.indice > ultimo ? ultimo : e.indice;
  switch (a.tipo) {
    case 'inicio':
      return { indice: 0, tocando: true };
    case 'voltar':
      return { indice: atual > 0 ? atual - 1 : 0, tocando: false };
    case 'avancar':
      return { indice: atual < ultimo ? atual + 1 : ultimo, tocando: false };
    case 'alternar':
      return { indice: atual, tocando: !e.tocando };
    case 'passo':
      return e.tocando && atual < ultimo ? { indice: atual + 1, tocando: true } : e;
    case 'ir':
      return { indice: a.indice < 0 ? 0 : a.indice > ultimo ? ultimo : a.indice, tocando: false };
  }
}

/** Tempo de leitura de cada balão antes de passar ao próximo (ms). Só afeta a apresentação. */
export const duracaoDoPasso = (texto: string): number => 3500 + texto.length * 25;
