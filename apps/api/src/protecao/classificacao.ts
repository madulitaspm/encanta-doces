/**
 * PROJEÇÃO EXPLÍCITA dos textos permitidos a perfis restritos (Auditoria 017, A017-01/02/04).
 *
 * Remover campos por NOME (politica.ts) não basta: uma coluna nova, um texto livre ou um texto
 * gerado por guardião poderia carregar dado protegido. Por isso, para todo perfil restrito, um
 * valor TEXTUAL só sai do servidor se a CHAVE dele estiver classificada aqui (lista positiva).
 * Chave textual não classificada é descartada (negação por padrão). Números, booleanos e nulos
 * não carregam nome nem texto e seguem as regras de valores/preço já existentes.
 *
 * Cada classe diz POR QUE o texto é permitido:
 *  - `identificador`  id opaco de registro (nunca texto digitado)
 *  - `codigo`         vocabulário fechado do sistema (estado, tipo, status, janela, perfil...)
 *  - `data`           data/instante gerado ou validado pelo sistema
 *  - `cadastro`       nome de cadastro mestre (insumo, produto, receita), não dado de cliente
 *  - `sistema`        valor gerado pelo sistema (chaves de deduplicação, causa, assinatura)
 *  - `dominio`        texto do domínio da rota, permitido SÓ nas rotas listadas
 *
 * Texto livre digitado por pessoas e SEM classificação segura permanece BLOQUEADO para perfis
 * restritos: ver `TEXTO_LIVRE_BLOQUEADO`.
 */
export type ClasseTexto = 'identificador' | 'codigo' | 'data' | 'cadastro' | 'sistema';

const lista = (classe: ClasseTexto, chaves: string): [string, ClasseTexto][] =>
  chaves
    .split(/\s+/)
    .filter(Boolean)
    .map((k) => [k, classe]);

/** Classificação INDIVIDUAL de cada chave textual hoje devolvida a perfis restritos. */
export const CLASSIFICACAO_TEXTO: ReadonlyMap<string, ClasseTexto> = new Map([
  ...lista('identificador', 'id autor_id empresa_id entrada_id proposta_id causa'),
  ...lista(
    'codigo',
    `estado tipo status origem origem_tipo modalidade dominio janela item_tipo tipo_compromisso
     responsavel destino_fisico dimensao conservacao_status validade_status situacao_entrega
     situacao_pagamento referencia_tipo insumo_tipo contaminacaoCruzada perfil permissao permissoes
     erro unidade acoes natureza tipo_insumo sala fuso guardiao modo pesquisa_externa situacao_proposta`,
  ),
  ...lista(
    'data',
    'competencia validade prazo hoje fabricado_em data_compra data_efetiva data_entrega_prevista data_pedido data_fabricacao',
  ),
  ...lista(
    'cadastro',
    'nome nome_normalizado insumo_nome produto_nome aliases numero_normalizado serie_normalizada declarados incertos',
  ),
  ...lista('sistema', 'assinatura chave_base chave_dedupe usuario empresa proximo_cursor modelo'),
]);

/** Padrões estruturais (identificadores, instantes e qualidades) para não listar centenas de colunas. */
const PADROES: readonly [RegExp, ClasseTexto][] = [
  [/(^|_)ids?$/, 'identificador'],
  [/^data_/, 'data'],
  [/_em$/, 'data'],
  [/_qualidade$/, 'codigo'],
  [/_status$/, 'codigo'],
];

export function classeDaChave(chave: string): ClasseTexto | null {
  const c = CLASSIFICACAO_TEXTO.get(chave);
  if (c) return c;
  for (const [re, classe] of PADROES) if (re.test(chave)) return classe;
  return null;
}

/**
 * Texto do DOMÍNIO permitido por rota (conteúdo que é o objetivo do perfil naquela tela): o modo
 * de preparo da receita e os avisos que o cálculo da ficha gera sobre ela. Não vale em outras rotas.
 */
export const TEXTO_DE_DOMINIO_POR_ROTA: Readonly<Record<string, readonly string[]>> = {
  // Título SEGURO (códigos das ações, gerado pelo servidor) da situação de uma entrada.
  '/api/entradas/:id': ['titulo'],
  // Texto da PRÓPRIA autora/autor (a conversa é dela) e o título seguro da situação.
  // Conversa: título, mensagem e a resposta do guardião (texto, fonte e resumo do rastro). O que o
  // guardião leu já veio projetado para o perfil, então o texto dele não carrega dado protegido.
  '/api/conversas/:id': [
    'titulo',
    'conteudo',
    'texto',
    'detalhe',
    'resumo',
    'rotulo',
    'valor',
    'origem',
  ],
  '/api/memoria/receitas/:id': [
    'preparo',
    'faltantes',
    'premissas',
    'inconsistencias',
    'precos_usados',
  ],
};

/**
 * Campos de texto livre classificados como BLOQUEADOS para perfis restritos (documentação e teste;
 * a negação já vale para qualquer chave não classificada).
 */
export const TEXTO_LIVRE_BLOQUEADO: readonly { chave: string; motivo: string }[] = [
  {
    chave: 'motivo',
    motivo: 'Digitado por pessoas (cancelamento, devolução, ajuste); sem classe segura',
  },
  {
    chave: 'evidencia',
    motivo: 'Digitado por pessoas (produção, lote, entrega); sem classe segura',
  },
  { chave: 'descricao', motivo: 'Digitado por pessoas (compromissos, títulos, movimentos)' },
  { chave: 'evidencia_conclusao', motivo: 'N6' },
  { chave: 'motivo_cancelamento', motivo: 'N6' },
  { chave: 'condicoes', motivo: 'Condições de compra digitadas; podem citar pessoas' },
  { chave: 'contato_oficial', motivo: 'Contato digitado de fornecedor; tratado como contato (D3)' },
  {
    chave: 'canal',
    motivo: 'Canal do pedido digitado; relacionamento com cliente (só Atendimento)',
  },
  { chave: 'conservacao', motivo: 'Observação digitada de conservação' },
  { chave: 'lote_fornecedor', motivo: 'Código digitado do fornecedor' },
];

/**
 * As 8 exceções operacionais da Auditoria 016, classificadas UMA A UMA (A017-02). Só a última
 * continua liberada: é um objeto ESTRUTURADO gerado pelo sistema (dias, ações, data), sem texto
 * digitado. As demais eram texto livre sem classe segura e passaram a ser bloqueadas.
 */
export const CLASSIFICACAO_DAS_EXCECOES: readonly {
  rota: string;
  caminho: string;
  decisao: 'bloqueada' | 'liberada';
  motivo: string;
}[] = [
  {
    rota: '/api/estoque/movimentos',
    caminho: 'movimentos[].motivo',
    decisao: 'bloqueada',
    motivo: 'Texto digitado em perda, descarte, ajuste e estorno',
  },
  {
    rota: '/api/estoque/movimentos',
    caminho: 'movimentos[].evidencia',
    decisao: 'bloqueada',
    motivo: 'Texto digitado',
  },
  {
    rota: '/api/estoque/lotes/:id',
    caminho: 'movimentos[].motivo',
    decisao: 'bloqueada',
    motivo: 'Idem',
  },
  {
    rota: '/api/estoque/lotes/:id',
    caminho: 'movimentos[].evidencia',
    decisao: 'bloqueada',
    motivo: 'Idem',
  },
  {
    rota: '/api/estoque/lotes/:id',
    caminho: 'confirmacoes[].evidencia',
    decisao: 'bloqueada',
    motivo: 'Texto digitado na confirmação do lote',
  },
  {
    rota: '/api/producoes',
    caminho: 'producoes[].evidencia',
    decisao: 'bloqueada',
    motivo: 'Texto digitado no registro da produção',
  },
  {
    rota: '/api/producoes/:id',
    caminho: 'producao.evidencia',
    decisao: 'bloqueada',
    motivo: 'Idem',
  },
  {
    rota: '/api/alertas',
    caminho: 'alertas[].detalhes',
    decisao: 'liberada',
    motivo:
      'Objeto estruturado do sistema (dias_restantes, acoes, hoje, antecedência); chaves textuais passam pela classificação acima',
  },
];

/** Rotas em que o objeto `detalhes` (estruturado) é permitido a perfis restritos. */
export const ROTAS_COM_DETALHES_ESTRUTURADOS: ReadonlySet<string> = new Set(['/api/alertas']);

// ---------------------------------------------------------------------------------------------
// A018-01: VALIDAÇÃO DO VALOR, não só do nome da chave, e classificação dos NÚMEROS.
// ---------------------------------------------------------------------------------------------

/**
 * Forma esperada do valor de cada classe textual. Um valor que não tem a forma da sua classe
 * (texto com espaços num "id", frase num "estado", texto numa "data") é DESCARTADO, mesmo que a
 * chave esteja classificada: a classe é uma promessa sobre o conteúdo, e aqui ela é conferida.
 * A forma NÃO prova procedência (um nome de cadastro digitado continua sendo um nome); a
 * procedência é garantida pelas colunas de origem (CHECKs do D1 e valores gerados pelo servidor) e
 * pelo inventário, e a limitação está registrada no relatório.
 */
const FORMAS: Readonly<Record<ClasseTexto | 'estruturado', RegExp>> = {
  identificador: /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/,
  codigo: /^[A-Za-z][A-Za-z0-9_:.+/-]{0,63}$/,
  data: /^\d{4}-\d{2}-\d{2}([T ][0-9:.]+Z?)?$/,
  // eslint-disable-next-line no-control-regex -- recusa caracteres de controle (quebra de linha, NUL)
  cadastro: /^[^\u0000-\u001f\u007f]{1,200}$/,
  sistema: /^[A-Za-z0-9._:/@_-]{1,200}$/,
  estruturado: /^[[{]/,
};

/** Chaves cujo valor é um JSON serializado (a projeção percorre o conteúdo por dentro). */
const ESTRUTURADOS: ReadonlySet<string> = new Set(['impressao']);

export const ehEstruturado = (chave: string): boolean => ESTRUTURADOS.has(chave);

/** `true` se o texto tem a forma da classe da chave. Lista de textos: todos precisam ter. */
export function valorTextualValido(chave: string, valor: unknown): boolean {
  const itens = Array.isArray(valor) ? valor : [valor];
  const classe: ClasseTexto | 'estruturado' | null = ESTRUTURADOS.has(chave)
    ? 'estruturado'
    : classeDaChave(chave);
  if (classe === null) return true; // texto de domínio: validado por tamanho em `filtro.ts`
  return itens.every((v) => typeof v !== 'string' || FORMAS[classe].test(v));
}

const norm = (c: string) => c.toLowerCase().replace(/[^a-z0-9]/g, '');
const conj = (...nomes: string[]) => new Set(nomes.map(norm));

/** Números operacionais: contagens, quantidades, versões, instantes e marcadores de estado. */
const NUMEROS_OPERACIONAIS = conj(
  'bloqueado_milesimos',
  'calculada_em',
  'cancelado',
  'concluido_em',
  'contem_estimativa',
  'criada_em',
  'criado_em',
  'delta_fisico',
  'delta_reservado',
  'devolvido',
  'disponivel_milesimos',
  'embalagem_dispensada',
  'entregue',
  'fisico_milesimos',
  'liberado_milesimos',
  'limite',
  'nao_aplicavel_vigente',
  'numero',
  'ordem',
  'perda_pb',
  'qtd_itens',
  'quantidade',
  'quantidade_milesimos',
  'realizada_em',
  'rendimento_unidades',
  'reservado_milesimos',
  'saldo_milesimos',
  'sinal',
  'tempo_minutos',
  'total',
  'unidades_produzidas',
  'versao',
  'individual',
  'simulacao',
  'ativo',
  'provisorio',
  'quantidade_perguntas',
  'total_mensagens',
  'dias_restantes',
  'antecedencia_provisoria_dias',
  'conteudo_milesimos',
  'conteudomilesimos',
  'quantidade_pedida',
  'quantidade_atendida',
  'perdas_unidades',
  'estoque_minimo_milesimos',
  'minimo',
  'disponivel',
  'abaixo',
  'versao_atual',
  'versao_vigente',
  'produto_versao',
);
const PADROES_NUMERICOS: readonly RegExp[] = [
  /_em$/,
  /_milesimos$/,
  /_minutos$/,
  /_unidades$/,
  /^versao/,
  /^dias_/,
];

/**
 * Números FINANCEIROS, por quem pode vê-los (as permissões existentes; nada novo):
 *  - `pedidos`: valores do pedido (preço unitário, total, faturamento líquido, valor relatado):
 *    `pedidos:valores` = proprietária e Atendimento;
 *  - `custos`: custos de cadastro que a ficha técnica e as compras mostram a Produção (D5):
 *    energia, preço de compra do insumo, custo do item.
 * Número fora destas listas e das operacionais é DESCARTADO para perfil restrito.
 */
const NUMEROS_PEDIDOS = conj(
  'preco_unitario_centavos',
  'total_centavos',
  'valor_centavos',
  'excedente_centavos',
  'faturamento_liquido_centavos',
  'valor_relatado_centavos',
);
const NUMEROS_CUSTOS = conj(
  'energia_centavos',
  'preco_total_centavos',
  'preco_centavos',
  'precocentavos',
);

export type PerfilNumerico = 'proprietaria' | 'producao' | 'atendimento' | 'marketing' | string;

/** `true` se um número com esta chave pode sair para o perfil restrito. */
export function numeroPermitido(chave: string, perfil: PerfilNumerico | undefined): boolean {
  const n = norm(chave);
  if (NUMEROS_OPERACIONAIS.has(n) || PADROES_NUMERICOS.some((re) => re.test(chave))) return true;
  if (NUMEROS_PEDIDOS.has(n)) return perfil === 'atendimento';
  if (NUMEROS_CUSTOS.has(n)) return perfil === 'producao';
  return false;
}

/** Lista exportada para o inventário e para o teste de cobertura das chaves numéricas. */
export const CHAVES_NUMERICAS_CLASSIFICADAS = {
  operacionais: [...NUMEROS_OPERACIONAIS],
  pedidos: [...NUMEROS_PEDIDOS],
  custos: [...NUMEROS_CUSTOS],
} as const;
