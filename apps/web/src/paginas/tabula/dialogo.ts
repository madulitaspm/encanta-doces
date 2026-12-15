/**
 * Diálogo da Tábula em estilo RPG: lógica pura. Só reapresenta o que o servidor registrou. A ordem de
 * fala é a ORDEM DE CONCLUSÃO (`ordem` da fala); "ler" só grava a leitura e NUNCA chama a IA.
 */
export type EstadoMesa = 'aguardando' | 'pensando' | 'pronta' | 'falando' | 'lida' | 'falha';

export const ROTULO_MESA: Readonly<Record<EstadoMesa, string>> = {
  aguardando: 'Aguardando processamento',
  pensando: 'Analisando',
  pronta: 'Pronto para falar',
  falando: 'Falando',
  lida: 'Fala concluída',
  falha: 'Falha no processamento',
};

export interface FalaDoDialogo {
  ordem: number;
  sala: string;
  sintese: boolean;
}
export interface ParticipanteDoDialogo {
  sala: string;
  sintese: boolean;
  /** Estado REAL informado pelo servidor. */
  estado: string;
}

/** Próxima fala a apresentar: a de menor `ordem` que ainda não foi lida. */
export function proximaFala<T extends FalaDoDialogo>(
  falas: readonly T[],
  lidas: ReadonlySet<number>,
): T | null {
  return [...falas].sort((a, b) => a.ordem - b.ordem).find((f) => !lidas.has(f.ordem)) ?? null;
}

/** Estado de cada lugar da mesa (por Guardião; a síntese do Sábio vale depois do parecer dele). */
export function estadosDaMesa(
  participantes: readonly ParticipanteDoDialogo[],
  falas: readonly FalaDoDialogo[],
  lidas: ReadonlySet<number>,
  atual: FalaDoDialogo | null,
): Record<string, EstadoMesa> {
  const saida: Record<string, EstadoMesa> = {};
  for (const p of participantes) {
    const fala = falas.find((f) => f.sala === p.sala && f.sintese === p.sintese);
    let estado: EstadoMesa;
    if (fala) {
      estado = atual?.ordem === fala.ordem ? 'falando' : lidas.has(fala.ordem) ? 'lida' : 'pronta';
    } else if (p.estado === 'falhou') estado = 'falha';
    else if (p.estado === 'pensando') estado = 'pensando';
    else if (p.estado === 'pronta') estado = 'pronta';
    else estado = 'aguardando';
    // O parecer vem antes da síntese: a síntese só substitui o estado quando já existe ou está em curso.
    if (p.sintese && saida[p.sala] && !fala && estado === 'aguardando') continue;
    saida[p.sala] = estado;
  }
  return saida;
}

/** O que dizer enquanto não há fala pronta: só o que o servidor informou. */
export function esperaDaMesa(
  participantes: readonly ParticipanteDoDialogo[],
  estadoDaRodada: string | null,
): 'pensando' | 'falha' | 'nenhuma' {
  if (estadoDaRodada === 'concluida') return 'nenhuma';
  const faltam = participantes.filter((p) => p.estado !== 'pronta');
  if (faltam.some((p) => p.estado === 'pensando' || p.estado === 'aguardando')) return 'pensando';
  if (faltam.some((p) => p.estado === 'falhou')) return 'falha';
  return 'nenhuma';
}
