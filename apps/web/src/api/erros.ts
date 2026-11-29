export type TipoErroApi =
  | 'nao-autenticado' // 401
  | 'sem-permissao' // 403
  | 'nao-encontrado' // 404
  | 'conflito' // 409
  | 'requisicao-invalida' // outros 4xx
  | 'servidor' // 5xx
  | 'rede'
  | 'resposta-invalida'
  | 'periodo-divergente' // o servidor respondeu para outro período
  | 'cancelado';

/** Campos do corpo de erro do servidor que a interface aceita (todo o resto é descartado). */
export const CAMPOS_ERRO_ACEITOS = [
  'versao_atual',
  'estado_decisao',
  'estado_execucao',
  'de',
  'para',
  'proposta',
  'recusas',
  'detalhes',
  'permissao',
  'problemas',
  'campo',
] as const;

export interface ExtraErro {
  /** Código do servidor (ex.: VERSAO_OBSOLETA), sem texto livre. */
  codigo?: string | null;
  detalhes?: Readonly<Record<string, unknown>>;
}

export class ErroApi extends Error {
  readonly tipo: TipoErroApi;
  readonly status: number | null;
  readonly codigo: string | null;
  readonly detalhes: Readonly<Record<string, unknown>>;
  constructor(tipo: TipoErroApi, status: number | null = null, extra: ExtraErro = {}) {
    super(`ErroApi:${tipo}${status === null ? '' : `:${status}`}`);
    this.name = 'ErroApi';
    this.tipo = tipo;
    this.status = status;
    this.codigo = extra.codigo ?? null;
    this.detalhes = extra.detalhes ?? {};
  }
}

/** Caminhos (listas de nomes/posições) dos problemas de validação; todo o resto é descartado. */
function soCaminhos(problemas: unknown): (string | number)[][] {
  if (!Array.isArray(problemas)) return [];
  return problemas.slice(0, 10).flatMap((p) => {
    const caminho = (p as { path?: unknown } | null)?.path;
    return Array.isArray(caminho) &&
      caminho.every((x) => (typeof x === 'string' && x.length < 80) || typeof x === 'number')
      ? [caminho as (string | number)[]]
      : [];
  });
}

/** Extrai só o código e os campos estruturados aceitos do corpo de erro. Nunca lança. */
export function extrairExtraErro(corpo: unknown): ExtraErro {
  if (typeof corpo !== 'object' || corpo === null || Array.isArray(corpo)) return {};
  const o = corpo as Record<string, unknown>;
  const codigo =
    typeof o.erro === 'string' && /^[A-Z][A-Z0-9_]{2,60}$/.test(o.erro) ? o.erro : null;
  const detalhes: Record<string, unknown> = {};
  for (const campo of CAMPOS_ERRO_ACEITOS) if (campo in o) detalhes[campo] = o[campo];
  // `problemas` (validação do conteúdo): só o CAMINHO do campo; a mensagem do validador não passa.
  if ('problemas' in detalhes) detalhes.problemas = soCaminhos(detalhes.problemas);
  return { codigo, detalhes };
}

export const tipoPorStatus = (status: number): TipoErroApi =>
  status === 401
    ? 'nao-autenticado'
    : status === 403
      ? 'sem-permissao'
      : status === 404
        ? 'nao-encontrado'
        : status === 409
          ? 'conflito'
          : status >= 500
            ? 'servidor'
            : 'requisicao-invalida';

/** Mensagens em português para a pessoa; sem detalhes técnicos nem conteúdo do servidor. */
export const MENSAGEM_ERRO: Readonly<Record<TipoErroApi, string>> = {
  'nao-autenticado': 'Sessão não identificada.',
  'sem-permissao': 'Seu perfil não tem permissão para ver isto.',
  'nao-encontrado': 'Não encontramos esta informação.',
  conflito: 'A informação mudou enquanto era carregada. Tente de novo.',
  'requisicao-invalida': 'O pedido não foi aceito pelo servidor.',
  servidor: 'O servidor não conseguiu responder agora.',
  rede: 'Sem conexão com o servidor.',
  'resposta-invalida': 'A resposta do servidor veio em um formato inesperado.',
  'periodo-divergente': 'O servidor respondeu para um período diferente do solicitado.',
  cancelado: 'Consulta cancelada.',
};
