/** Aritmética de datas AAAA-MM-DD sem depender do fuso do aparelho (só manipula o calendário). */
export function somarDias(dataISO: string, dias: number): string {
  const [a, m, d] = dataISO.split('-').map(Number);
  const t = new Date(Date.UTC(a ?? 1970, (m ?? 1) - 1, (d ?? 1) + dias));
  return t.toISOString().slice(0, 10);
}

/** "qua, 02/12" para uma data AAAA-MM-DD. */
export function rotuloDoDia(dataISO: string): string {
  const [a, m, d] = dataISO.split('-').map(Number);
  const t = new Date(Date.UTC(a ?? 1970, (m ?? 1) - 1, d ?? 1));
  const sem = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' })
    .format(t)
    .replace('.', '');
  return `${sem}, ${dataISO.slice(8, 10)}/${dataISO.slice(5, 7)}`;
}
