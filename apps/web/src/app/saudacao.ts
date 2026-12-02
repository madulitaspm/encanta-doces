import { FUSO_PADRAO, fusoReconhecido } from '../formato/fuso';

/** Hora (0–23) do instante no fuso da empresa — independe do fuso do aparelho. */
export function horaNoFuso(instante: Date, fuso: string): number {
  const h = new Intl.DateTimeFormat('en-GB', {
    timeZone: fusoReconhecido(fuso) ? fuso : FUSO_PADRAO,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(instante);
  return parseInt(h, 10);
}

/** "Bom dia!" (5h–11h59), "Boa tarde!" (12h–17h59) ou "Boa noite!". Sem nome: não há nome cadastrado. */
export function saudacaoDoDia(instante: Date, fuso: string): string {
  const h = horaNoFuso(instante, fuso);
  if (h >= 5 && h < 12) return 'Bom dia!';
  if (h >= 12 && h < 18) return 'Boa tarde!';
  return 'Boa noite!';
}

/** "quarta-feira, 2 de dezembro de 2026", no fuso da empresa. */
export function dataPorExtenso(instante: Date, fuso: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: fusoReconhecido(fuso) ? fuso : FUSO_PADRAO,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(instante);
}
