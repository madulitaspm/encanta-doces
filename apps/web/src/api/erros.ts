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

export class ErroApi extends Error {
  readonly tipo: TipoErroApi;
  readonly status: number | null;
  constructor(tipo: TipoErroApi, status: number | null = null) {
    super(`ErroApi:${tipo}${status === null ? '' : `:${status}`}`);
    this.name = 'ErroApi';
    this.tipo = tipo;
    this.status = status;
  }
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
