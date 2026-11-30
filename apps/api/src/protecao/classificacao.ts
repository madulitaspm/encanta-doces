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
  ...lista('identificador', 'id autor_id empresa_id entrada_id proposta_id causa impressao'),
  ...lista(
    'codigo',
    `estado tipo status origem origem_tipo modalidade dominio janela item_tipo tipo_compromisso
     responsavel destino_fisico dimensao conservacao_status validade_status situacao_entrega
     situacao_pagamento referencia_tipo insumo_tipo contaminacaoCruzada perfil permissao permissoes
     erro unidade acoes natureza tipo_insumo sala`,
  ),
  ...lista(
    'data',
    'competencia validade prazo hoje fabricado_em data_compra data_efetiva data_entrega_prevista data_pedido data_fabricacao fuso',
  ),
  ...lista(
    'cadastro',
    'nome nome_normalizado insumo_nome produto_nome aliases numero_normalizado serie_normalizada declarados incertos',
  ),
  ...lista('sistema', 'assinatura chave_base chave_dedupe usuario empresa'),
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
  '/api/conversas/:id': ['titulo', 'conteudo'],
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
