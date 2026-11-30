import type { NumeroCitado } from './turno';

/**
 * Confiabilidade das respostas, feita pelo SERVIDOR (não pelo modelo):
 *  - NÚMEROS: todo número declarado como "confirmado" (consulta) ou "calculado" (ferramenta de
 *    cálculo) precisa aparecer no resultado de uma ferramenta do tipo correspondente; senão é
 *    rebaixado para "estimado". Estimativa nunca passa por valor confirmado.
 *  - SEGREDOS: credenciais e valores secretos conhecidos são removidos de qualquer texto que saia.
 *  - CONTEXTO: o prompt tem teto de tamanho (descarta o histórico mais antigo primeiro).
 */

/** Corridas de dígitos de um texto (JSON de ferramenta ou número citado). */
const corridas = (t: string): string[] => t.match(/\d+/g) ?? [];

/**
 * O número citado ("R$ 56,00", "1.250,5", "4 unidades") aparece nas evidências? Compara a corrida
 * de dígitos completa (ex.: 5600, o valor em centavos) e a parte inteira (56). Números de 1 dígito
 * não confirmam nada (coincidem com qualquer identificador). Limitação conhecida: não distingue
 * dois campos com o mesmo valor.
 */
export function numeroApareceEm(valor: string, evidencias: readonly string[]): boolean {
  const alvos = new Set<string>();
  const t = valor.trim();
  const todos = t.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (todos.length > 0) alvos.add(todos);
  const m = /^[^\d]*(\d[\d.]*)(?:,\d+)?/.exec(t);
  if (m) {
    const inteira = m[1]!.replace(/\./g, '').replace(/^0+(?=\d)/, '');
    if (inteira.length > 0) alvos.add(inteira);
  }
  const util = [...alvos].filter((x) => x.length >= 2);
  if (util.length === 0) return false;
  const ev = new Set(evidencias.flatMap((e) => corridas(e).map((c) => c.replace(/^0+(?=\d)/, ''))));
  return util.some((x) => ev.has(x));
}

export function conferirNumeros(
  numeros: readonly NumeroCitado[],
  evidencias: { leitura: readonly string[]; calculo: readonly string[] },
): NumeroCitado[] {
  return numeros.map((n) => {
    if (n.tipo === 'estimado') return n;
    const base = n.tipo === 'calculado' ? evidencias.calculo : evidencias.leitura;
    if (numeroApareceEm(n.valor, base)) return n;
    return {
      ...n,
      tipo: 'estimado',
      origem:
        `[não encontrado no resultado de ${n.tipo === 'calculado' ? 'cálculo' : 'consulta'} do sistema; tratado como estimativa] ${n.origem}`.slice(
          0,
          200,
        ),
    };
  });
}

const PADROES_SEGREDO: readonly RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi,
  /\bsk-[A-Za-z0-9_-]{16,}/g,
  /\b(?:cfut|cfk|cfat)_[A-Za-z0-9_-]{16,}/g,
  /\b[A-Za-z0-9_-]{40}\b(?=[^A-Za-z0-9_-]|$)/g,
  /\b(?:api[_-]?key|token|secret|senha|password)\s*[:=]\s*\S{8,}/gi,
];

/** Remove credenciais conhecidas e padrões de credencial. Devolve o texto limpo e se algo saiu. */
export function redigirSegredos(
  texto: string,
  conhecidos: readonly string[] = [],
): { texto: string; removido: boolean } {
  let t = texto;
  let removido = false;
  for (const s of conhecidos) {
    if (s.length >= 8 && t.includes(s)) {
      t = t.split(s).join('[removido]');
      removido = true;
    }
  }
  for (const re of PADROES_SEGREDO) {
    const novo = t.replace(re, '[removido]');
    if (novo !== t) removido = true;
    t = novo;
  }
  return { texto: t, removido };
}

/** Teto de caracteres do prompt: descarta mensagens de histórico (as mais antigas primeiro). */
export function limitarPrompt<T extends { conteudo: string }>(
  fixo: readonly T[],
  historico: readonly T[],
  atual: readonly T[],
  tetoCaracteres: number,
): T[] {
  const tam = (l: readonly T[]) => l.reduce((n, m) => n + m.conteudo.length, 0);
  const h = [...historico];
  while (h.length > 0 && tam(fixo) + tam(h) + tam(atual) > tetoCaracteres) h.shift();
  return [...fixo, ...h, ...atual];
}
