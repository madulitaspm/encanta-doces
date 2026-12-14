/** Duração em "mm:ss" ou "h:mm:ss" (exibição). */
export function formatarDuracao(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const dois = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${dois(m)}:${dois(r)}` : `${dois(m)}:${dois(r)}`;
}

/** Tempo medido pelo servidor mais o que já passou aqui desde que a resposta chegou (só exibição). */
export function tempoExibido(baseMs: number, correndo: boolean, recebidoEm: number, agora: number) {
  return baseMs + (correndo ? Math.max(0, agora - recebidoEm) : 0);
}
