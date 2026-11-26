/**
 * Alergênicos derivados com PROVENIÊNCIA (Auditoria 008). Nunca inferidos e nunca declarada
 * ausência não comprovada: insumo sem confirmação gera incerteza; contaminação cruzada não
 * avaliada é sempre informada.
 */
export interface InsumoAlergenicos {
  insumoId: string;
  nome: string;
  /** Lista confirmada (pode ser vazia = confirmado sem alergênicos); null = não informado. */
  alergenicos: readonly string[] | null;
  qualidade: 'confirmado' | 'estimado' | 'a_confirmar';
}

export interface AlergenicosDerivados {
  declarados: { alergenico: string; origens: string[] }[];
  /** Insumos cujos alergênicos não estão confirmados (a declaração é incompleta). */
  incertos: string[];
  contaminacaoCruzada: 'nao_avaliada';
  /** Sempre false: ausência só seria comprovável com todos confirmados E avaliação de contaminação. */
  ausenciaComprovada: false;
}

export function derivarAlergenicos(insumos: readonly InsumoAlergenicos[]): AlergenicosDerivados {
  const mapa = new Map<string, Set<string>>();
  const incertos: string[] = [];
  for (const i of insumos) {
    if (i.qualidade !== 'confirmado' || i.alergenicos === null) incertos.push(i.insumoId);
    for (const a of i.alergenicos ?? []) {
      const chave = a.trim().toLowerCase();
      if (!chave) continue;
      mapa.set(chave, (mapa.get(chave) ?? new Set()).add(i.insumoId));
    }
  }
  return {
    declarados: [...mapa.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([alergenico, o]) => ({ alergenico, origens: [...o].sort() })),
    incertos: [...new Set(incertos)].sort(),
    contaminacaoCruzada: 'nao_avaliada',
    ausenciaComprovada: false,
  };
}
