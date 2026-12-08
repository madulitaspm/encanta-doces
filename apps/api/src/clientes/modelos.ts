import { variaveisDoTexto, VARIAVEIS_MENSAGEM } from '@encanta/schemas';

/**
 * D06: preenche um modelo de mensagem SÓ com as variáveis autorizadas. Variável sem valor continua
 * visível como {{variavel}} e é listada em `faltando` (nunca vira texto vazio nem valor inventado).
 * Nada é enviado: o resultado é um rascunho para a pessoa revisar.
 */
export interface Preparada {
  texto: string;
  usadas: string[];
  faltando: string[];
  nao_autorizadas: string[];
}

export function prepararMensagem(
  modelo: string,
  valores: Readonly<Partial<Record<(typeof VARIAVEIS_MENSAGEM)[number], string | null>>>,
): Preparada {
  const usadas = [...new Set(variaveisDoTexto(modelo))];
  const autorizadas = new Set<string>(VARIAVEIS_MENSAGEM);
  const nao_autorizadas = usadas.filter((v) => !autorizadas.has(v));
  const faltando = usadas.filter(
    (v) => autorizadas.has(v) && !(valores as Record<string, string | null | undefined>)[v],
  );
  const texto = modelo.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (inteiro, nome: string) => {
    const v = autorizadas.has(nome)
      ? (valores as Record<string, string | null | undefined>)[nome]
      : undefined;
    return v ? v : inteiro;
  });
  return { texto, usadas, faltando, nao_autorizadas };
}
