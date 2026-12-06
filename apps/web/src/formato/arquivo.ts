/** Só formatação de exibição do tamanho de um arquivo (a validação real é do servidor). */
export function formatarTamanho(b: number): string {
  return b >= 1048576
    ? `${(b / 1048576).toFixed(1).replace('.', ',')} MB`
    : `${Math.max(1, Math.round(b / 1024))} KB`;
}
