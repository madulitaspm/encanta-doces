/** Data e hora locais da empresa → instante (ms). Sem horário de verão no Brasil desde 2019, mas usa o fuso. */
export function instanteLocal(data: string, hora: string, fuso: string): number | null {
  const [a, m, d] = data.split('-').map(Number);
  const [h, mi] = hora.split(':').map(Number);
  if (!a || !m || !d || h === undefined || mi === undefined) return null;
  const alvoUtc = Date.UTC(a, m - 1, d, h, mi);
  const partes = (t: number) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: fuso,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
        .formatToParts(new Date(t))
        .map((x) => [x.type, x.value]),
    );
    return Date.UTC(
      Number(p.year),
      Number(p.month) - 1,
      Number(p.day),
      Number(p.hour),
      Number(p.minute),
    );
  };
  let t = alvoUtc;
  for (let i = 0; i < 2; i++) t -= partes(t) - alvoUtc;
  const dt = new Date(t);
  return Number.isNaN(dt.getTime()) || partes(t) !== alvoUtc ? null : t;
}
