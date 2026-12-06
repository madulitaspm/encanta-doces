import type { ConteudoItem, PublicacaoSocial } from '../../api/validadoresConclusao';

export const ROTULO_ESTADO_SOCIAL: Record<string, string> = {
  agendada: 'Agendada',
  publicando: 'Publicando',
  publicada: 'Publicada',
  incerta: 'Resultado incerto',
  requer_intervencao: 'Precisa da sua decisão',
  falhou: 'Falhou',
  cancelada: 'Cancelada',
  nao_publicada: 'Não publicada',
};

export interface EventoEditorial {
  id: string;
  title: string;
  start: string | Date;
  allDay: boolean;
  classNames: string[];
  extendedProps: {
    tipo: 'conteudo' | 'publicacao';
    publicacaoId: string | null;
    estado: string;
    legenda: string | null;
    observacao: string | null;
  };
}

const hora = (ms: number, fuso: string) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, hour: '2-digit', minute: '2-digit' }).format(
    new Date(ms),
  );

/**
 * Junta o calendário editorial (conteúdos com data prevista) e a fila de publicação (versões já
 * aprovadas, com hora). Conteúdo que já tem publicação ativa aparece só como publicação. O estado vem
 * SEMPRE no texto do título (cor nunca é a única pista).
 */
export function montarEventos(
  conteudos: readonly ConteudoItem[],
  publicacoes: readonly PublicacaoSocial[],
  fuso: string,
): EventoEditorial[] {
  const comPublicacao = new Set(
    publicacoes.filter((p) => p.estado !== 'cancelada').map((p) => p.conteudoId),
  );
  const eventos: EventoEditorial[] = [];
  for (const c of conteudos) {
    if (c.categoria !== 'publicacao' || !c.dataPrevista) continue;
    if (['publicado', 'cancelado'].includes(c.status) || comPublicacao.has(c.id)) continue;
    eventos.push({
      id: `c:${c.id}`,
      title: `Planejado · ${c.titulo} (${c.plataforma})`,
      start: c.dataPrevista,
      allDay: true,
      classNames: ['ev-conteudo'],
      extendedProps: {
        tipo: 'conteudo',
        publicacaoId: null,
        estado: c.status,
        legenda: c.legenda,
        observacao: null,
      },
    });
  }
  for (const p of publicacoes) {
    eventos.push({
      id: `p:${p.id}`,
      title: `${ROTULO_ESTADO_SOCIAL[p.estado] ?? p.estado} · ${hora(p.agendadaPara, fuso)} ${p.titulo ?? 'Publicação'} (${p.plataforma})`,
      start: new Date(p.agendadaPara),
      allDay: false,
      classNames: [`ev-${p.estado}`],
      extendedProps: {
        tipo: 'publicacao',
        publicacaoId: p.id,
        estado: p.estado,
        legenda: p.legenda,
        observacao: p.observacao,
      },
    });
  }
  return eventos.sort((a, b) => String(a.start).localeCompare(String(b.start)));
}
