import type { PropostaCompleta } from '../../api/validadores';
import { centavosDeReais, inteiroDe } from '../../formato/centavos';
import { pode, type Permissao, type Sessao } from '../../sessao/permissoes';

/**
 * Formulários por tipo de entrada (Fase 03D). Cada formulário monta o MESMO conteúdo estruturado
 * que o servidor valida (`POST /api/entradas`, tipo "estruturada"); o servidor continua sendo a
 * autoridade (conteúdo, permissão por tipo, identidade, duplicidade). A interface só confere o que
 * evita um pedido que o servidor recusaria (campo obrigatório, tamanho, formato de data e de
 * quantidade) e NUNCA calcula: nada aqui altera valores.
 *
 * Tipos NÃO implementados ficam bloqueados e documentados em `TIPOS_BLOQUEADOS`.
 */
export type TipoCampo =
  | 'texto'
  | 'textoLongo'
  | 'decimal'
  | 'inteiro'
  | 'dinheiro'
  | 'data'
  | 'selecao'
  | 'lote'
  | 'compromisso'
  /** Seletores de cadastros que já existem (o servidor continua validando a identidade). */
  | 'receita'
  | 'produto'
  | 'insumo'
  | 'fornecedor'
  | 'conta'
  | 'pedido'
  | 'cliente'
  | 'respostaRapida'
  | 'conteudoItem'
  | 'material'
  | 'meta'
  | 'movimento'
  | 'contaSocial'
  | 'publicacaoSocial'
  | 'pedidoItem'
  /** Grupo repetível de linhas (itens do pedido, da compra, consumos da produção...). */
  | 'itens';

/** Fontes de nomes para montar o conteúdo (a interface só repassa identificadores e nomes). */
export type FonteDeNome = 'produto' | 'insumo' | 'fornecedor';

export interface ContextoMontagem {
  /** Nome de um cadastro já carregado na tela (vazio se desconhecido). */
  nome: (fonte: FonteDeNome, id: string) => string;
}

export interface OpcaoCampo {
  valor: string;
  rotulo: string;
}

export interface CampoDef {
  id: string;
  rotulo: string;
  tipo: TipoCampo;
  obrigatorio: boolean;
  /** Campo simples que se torna obrigatório se o campo de referência estiver vazio. */
  obrigatorioSem?: string;
  ajuda?: string;
  minimo?: number;
  maximo?: number;
  /** Opções fixas (ou, quando função, dependentes da sessão). */
  opcoes?: readonly OpcaoCampo[] | ((s: Sessao) => readonly OpcaoCampo[]);
  /** `itens`: colunas de cada linha e limites de linhas. */
  colunas?: readonly CampoDef[];
  minimoLinhas?: number;
  maximoLinhas?: number;
  /** Valor inicial: a data de hoje no fuso da empresa (só preenche; nada é calculado). */
  padrao?: 'hoje';
  /** `pedidoItem`: campo (do mesmo formulário) que escolhe o pedido cujos itens são listados. */
  dependeDe?: string;
  /** Nome do texto fixo de apoio quando a lista de opções está vazia. */
  vazioAjuda?: string;
}

export type Valores = Readonly<Record<string, string>>;

export interface FormularioDef {
  id: string;
  titulo: string;
  resumo: string;
  /** Permissões adicionais (a de criar entradas é sempre exigida). */
  exige: readonly Permissao[];
  campos: readonly CampoDef[];
  /** Conteúdo estruturado da entrada, exatamente no formato do servidor. */
  montar: (v: Valores, ctx: ContextoMontagem) => Record<string, unknown>;
  validar?: (v: Valores) => Record<string, string>;
}

const vazio = (v: string | undefined): boolean => v === undefined || v.trim() === '';
/** Seletores de registros versionados trazem "id@versão"; o servidor confere a versão. */
const dividir = (v: string | undefined): { id: string; versao: number } | null => {
  const [id, versao] = (v ?? '').split('@');
  return id && versao ? { id, versao: inteiroDe(versao) } : null;
};
const comAlvo = (chave: string, v: string | undefined): Record<string, unknown> => {
  const a = dividir(v);
  return a ? { [chave]: a.id, versao_esperada: a.versao } : {};
};

const opc = (v: string | undefined): string | undefined => (vazio(v) ? undefined : v!.trim());

/** Linhas de um campo `itens` (guardadas como JSON em `Valores`). Forma inesperada → lista vazia. */
export function linhasDe(bruto: string | undefined): Valores[] {
  if (!bruto) return [];
  try {
    const v: unknown = JSON.parse(bruto);
    return Array.isArray(v)
      ? v.filter((x): x is Valores => typeof x === 'object' && x !== null && !Array.isArray(x))
      : [];
  } catch {
    return [];
  }
}
/** "1,5" → 1500 (milésimos, sem ponto flutuante); texto inválido → NaN (o servidor recusa). */
export function milesimosDe(texto: string | undefined): number {
  const m = /^(\d+)(?:[.,](\d{1,3}))?$/.exec((texto ?? '').trim());
  return m ? Number(m[1]) * 1000 + Number((m[2] ?? '').padEnd(3, '0')) : Number.NaN;
}
export const serializarLinhas = (l: readonly Valores[]): string => JSON.stringify(l);

export { centavosDeReais, inteiroDe };

export const UNIDADES: readonly OpcaoCampo[] = [
  { valor: 'kg', rotulo: 'kg' },
  { valor: 'g', rotulo: 'g' },
  { valor: 'mg', rotulo: 'mg' },
  { valor: 'L', rotulo: 'L' },
  { valor: 'mL', rotulo: 'mL' },
  { valor: 'un', rotulo: 'unidade(s)' },
  { valor: 'dz', rotulo: 'dúzia(s)' },
];

const TIPOS_COMPROMISSO: readonly OpcaoCampo[] = [
  { valor: 'entrega', rotulo: 'Entrega' },
  { valor: 'pedido', rotulo: 'Pedido' },
  { valor: 'fornecedor', rotulo: 'Fornecedor' },
  { valor: 'tarefa', rotulo: 'Tarefa' },
];
/** Tipos financeiros e de marketing: só quem lê o financeiro (a proprietária). */
const TIPOS_COMPROMISSO_RESTRITOS: readonly OpcaoCampo[] = [
  { valor: 'obrigacao', rotulo: 'Obrigação (imposto, taxa, prazo legal)' },
  { valor: 'campanha', rotulo: 'Campanha' },
];

const CANAIS: readonly OpcaoCampo[] = [
  { valor: 'whatsapp', rotulo: 'WhatsApp (registro manual)' },
  { valor: 'instagram', rotulo: 'Instagram (registro manual)' },
  { valor: 'telefone', rotulo: 'Telefone' },
  { valor: 'presencial', rotulo: 'Presencial' },
  { valor: 'email', rotulo: 'E-mail' },
  { valor: 'outro', rotulo: 'Outro' },
];

const SIM_NAO: readonly OpcaoCampo[] = [
  { valor: 'sim', rotulo: 'Sim' },
  { valor: 'nao', rotulo: 'Não' },
];
/** "sim" → true, "não" → false, vazio → ausente ("a confirmar"): nunca presume. */
const simNao = (chave: string, v: string | undefined): Record<string, boolean> =>
  v === 'sim' ? { [chave]: true } : v === 'nao' ? { [chave]: false } : {};

export const FORMULARIOS: readonly FormularioDef[] = [
  {
    id: 'compromisso',
    titulo: 'Novo compromisso ou prazo',
    resumo: 'Registra uma tarefa, entrega ou obrigação com prazo. A Central pede sua aprovação.',
    exige: ['alertas:ler'],
    campos: [
      {
        id: 'tipo_compromisso',
        rotulo: 'Tipo',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: (s) =>
          pode(s, 'financeiro:ler')
            ? [...TIPOS_COMPROMISSO, ...TIPOS_COMPROMISSO_RESTRITOS]
            : TIPOS_COMPROMISSO,
      },
      {
        id: 'descricao',
        rotulo: 'O que precisa ser feito',
        tipo: 'texto',
        obrigatorio: true,
        minimo: 3,
        maximo: 500,
      },
      {
        id: 'prazo',
        rotulo: 'Prazo',
        tipo: 'data',
        obrigatorio: false,
        ajuda: 'Sem prazo, o compromisso fica "a confirmar": nada é inventado.',
      },
    ],
    montar: (v) => ({
      tipo: 'compromisso',
      tipo_compromisso: v.tipo_compromisso,
      descricao: v.descricao?.trim(),
      ...(opc(v.prazo) ? { prazo: opc(v.prazo) } : {}),
    }),
  },
  {
    id: 'rotina',
    titulo: 'Nova rotina (tarefa ou lembrete recorrente)',
    resumo:
      'Cria uma tarefa ou lembrete que se repete. Você escolhe tudo: frequência, intervalo, dias, início e fim. O sistema não presume nenhum valor. A Central pede sua aprovação.',
    exige: ['alertas:ler'],
    campos: [
      {
        id: 'tipo_rotina',
        rotulo: 'Tipo',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'tarefa', rotulo: 'Tarefa' },
          { valor: 'lembrete', rotulo: 'Lembrete' },
        ],
      },
      { id: 'titulo', rotulo: 'Título', tipo: 'texto', obrigatorio: true, minimo: 3, maximo: 200 },
      { id: 'descricao', rotulo: 'Detalhes', tipo: 'texto', obrigatorio: false, maximo: 500 },
      {
        id: 'frequencia',
        rotulo: 'Frequência',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'diaria', rotulo: 'Diária' },
          { valor: 'semanal', rotulo: 'Semanal' },
          { valor: 'mensal', rotulo: 'Mensal' },
          { valor: 'personalizada', rotulo: 'Personalizada (a cada N dias)' },
        ],
      },
      {
        id: 'intervalo',
        rotulo: 'A cada quantos (dias, semanas ou meses)',
        tipo: 'inteiro',
        obrigatorio: false,
        ajuda:
          'Obrigatório na frequência personalizada (em dias). Nas demais, em branco significa a cada 1.',
      },
      {
        id: 'dias_semana',
        rotulo: 'Dias da semana (frequência semanal)',
        tipo: 'itens',
        obrigatorio: false,
        minimoLinhas: 0,
        maximoLinhas: 7,
        colunas: [
          {
            id: 'dia',
            rotulo: 'Dia',
            tipo: 'selecao',
            obrigatorio: true,
            opcoes: [
              { valor: '0', rotulo: 'Domingo' },
              { valor: '1', rotulo: 'Segunda-feira' },
              { valor: '2', rotulo: 'Terça-feira' },
              { valor: '3', rotulo: 'Quarta-feira' },
              { valor: '4', rotulo: 'Quinta-feira' },
              { valor: '5', rotulo: 'Sexta-feira' },
              { valor: '6', rotulo: 'Sábado' },
            ],
          },
        ],
      },
      {
        id: 'dia_do_mes',
        rotulo: 'Dia do mês (frequência mensal)',
        tipo: 'inteiro',
        obrigatorio: false,
        ajuda: 'Em mês mais curto vale o último dia do mês.',
      },
      { id: 'inicio', rotulo: 'Data de início', tipo: 'data', obrigatorio: true },
      {
        id: 'fim',
        rotulo: 'Data de encerramento',
        tipo: 'data',
        obrigatorio: false,
        ajuda: 'Em branco: a rotina segue até você encerrá-la.',
      },
      {
        id: 'antecedencia_dias',
        rotulo: 'Avisar quantos dias antes (só lembrete)',
        tipo: 'inteiro',
        obrigatorio: false,
        ajuda: 'Em branco: avisa só no dia.',
      },
    ],
    montar: (v) => ({
      tipo: 'rotina',
      acao: 'criar',
      tipo_rotina: v.tipo_rotina,
      titulo: v.titulo?.trim(),
      ...(opc(v.descricao) ? { descricao: opc(v.descricao) } : {}),
      frequencia: v.frequencia,
      ...(opc(v.intervalo) ? { intervalo: inteiroDe(v.intervalo) } : {}),
      ...(linhasDe(v.dias_semana).length
        ? { dias_semana: linhasDe(v.dias_semana).map((l) => inteiroDe(l.dia)) }
        : {}),
      ...(opc(v.dia_do_mes) ? { dia_do_mes: inteiroDe(v.dia_do_mes) } : {}),
      inicio: v.inicio,
      ...(opc(v.fim) ? { fim: opc(v.fim) } : {}),
      ...(opc(v.antecedencia_dias) ? { antecedencia_dias: inteiroDe(v.antecedencia_dias) } : {}),
    }),
  },
  {
    id: 'rotina_acao',
    titulo: 'Registrar ocorrência, pausar ou encerrar uma rotina',
    resumo:
      'Concluir uma ocorrência exige evidência; dispensar exige motivo. Pausar, retomar e encerrar valem para a rotina inteira. Normalmente você chega aqui pelo botão da agenda.',
    exige: ['alertas:ler'],
    campos: [
      {
        id: 'rotina',
        rotulo: 'Rotina (código@versão, preenchido pela agenda)',
        tipo: 'texto',
        obrigatorio: true,
        maximo: 80,
      },
      {
        id: 'acao',
        rotulo: 'O que fazer',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'concluir_ocorrencia', rotulo: 'Concluir uma ocorrência (com evidência)' },
          { valor: 'dispensar_ocorrencia', rotulo: 'Dispensar uma ocorrência (com motivo)' },
          { valor: 'pausar', rotulo: 'Pausar a rotina' },
          { valor: 'retomar', rotulo: 'Retomar a rotina' },
          { valor: 'encerrar', rotulo: 'Encerrar a rotina' },
        ],
      },
      { id: 'data_ocorrencia', rotulo: 'Data da ocorrência', tipo: 'data', obrigatorio: false },
      {
        id: 'evidencia',
        rotulo: 'Evidência (para concluir)',
        tipo: 'textoLongo',
        obrigatorio: false,
        maximo: 2000,
      },
      {
        id: 'motivo',
        rotulo: 'Motivo (para dispensar)',
        tipo: 'textoLongo',
        obrigatorio: false,
        maximo: 500,
      },
    ],
    montar: (v) => ({
      tipo: 'rotina',
      acao: v.acao,
      ...comAlvo('rotina_id', v.rotina),
      ...(opc(v.data_ocorrencia) ? { data_ocorrencia: opc(v.data_ocorrencia) } : {}),
      ...(opc(v.evidencia) ? { evidencia: opc(v.evidencia) } : {}),
      ...(opc(v.motivo) ? { motivo: opc(v.motivo) } : {}),
    }),
  },
  {
    id: 'compromisso_conclusao',
    titulo: 'Concluir compromisso',
    resumo: 'Registra que um compromisso foi cumprido, com a evidência. Nunca é inferido.',
    exige: ['alertas:ler'],
    campos: [
      { id: 'compromisso_id', rotulo: 'Compromisso', tipo: 'compromisso', obrigatorio: true },
      {
        id: 'evidencia',
        rotulo: 'Evidência da conclusão',
        tipo: 'textoLongo',
        obrigatorio: true,
        minimo: 3,
        maximo: 2000,
      },
    ],
    montar: (v) => ({
      tipo: 'compromisso_conclusao',
      compromisso_id: v.compromisso_id,
      evidencia: v.evidencia?.trim(),
    }),
  },
  {
    id: 'compromisso_cancelamento',
    titulo: 'Cancelar compromisso',
    resumo: 'Registra que um compromisso não será mais cumprido, com o motivo.',
    exige: ['alertas:ler'],
    campos: [
      { id: 'compromisso_id', rotulo: 'Compromisso', tipo: 'compromisso', obrigatorio: true },
      {
        id: 'motivo',
        rotulo: 'Motivo do cancelamento',
        tipo: 'textoLongo',
        obrigatorio: true,
        minimo: 3,
        maximo: 500,
      },
    ],
    montar: (v) => ({
      tipo: 'compromisso_cancelamento',
      compromisso_id: v.compromisso_id,
      motivo: v.motivo?.trim(),
    }),
  },
  {
    id: 'movimento_lote',
    titulo: 'Perda, descarte ou ajuste de lote',
    resumo:
      'Registra uma perda, um descarte ou um ajuste de saldo de um lote, com evidência e motivo.',
    exige: ['estoque:ler'],
    campos: [
      {
        id: 'tipo',
        rotulo: 'O que aconteceu',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'perda', rotulo: 'Perda' },
          { valor: 'descarte', rotulo: 'Descarte' },
          { valor: 'ajuste_negativo', rotulo: 'Ajuste para menos' },
          { valor: 'ajuste_positivo', rotulo: 'Ajuste para mais' },
        ],
      },
      { id: 'lote_id', rotulo: 'Lote', tipo: 'lote', obrigatorio: true },
      {
        id: 'quantidade',
        rotulo: 'Quantidade',
        tipo: 'decimal',
        obrigatorio: true,
        ajuda: 'Número positivo, com vírgula ou ponto (ex.: 2,5).',
      },
      { id: 'unidade', rotulo: 'Unidade', tipo: 'selecao', obrigatorio: true, opcoes: UNIDADES },
      {
        id: 'evidencia',
        rotulo: 'Evidência',
        tipo: 'textoLongo',
        obrigatorio: true,
        minimo: 3,
        maximo: 2000,
      },
      {
        id: 'motivo',
        rotulo: 'Motivo',
        tipo: 'textoLongo',
        obrigatorio: true,
        minimo: 3,
        maximo: 500,
      },
    ],
    montar: (v) => ({
      tipo: v.tipo,
      lote_id: v.lote_id,
      quantidade: v.quantidade?.trim(),
      unidade: v.unidade,
      evidencia: v.evidencia?.trim(),
      motivo: v.motivo?.trim(),
    }),
  },
  {
    id: 'fornecedor',
    titulo: 'Novo fornecedor',
    resumo:
      'Cadastra um fornecedor. Nomes parecidos com um já existente exigem sua confirmação na Central.',
    exige: ['compras:ler'],
    campos: [
      {
        id: 'nome',
        rotulo: 'Nome do fornecedor',
        tipo: 'texto',
        obrigatorio: true,
        minimo: 1,
        maximo: 200,
      },
      {
        id: 'contato_oficial',
        rotulo: 'Contato oficial',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 300,
      },
      {
        id: 'condicoes',
        rotulo: 'Condições de compra',
        tipo: 'textoLongo',
        obrigatorio: false,
        maximo: 1000,
      },
    ],
    montar: (v) => ({
      tipo: 'fornecedor',
      nome: v.nome?.trim(),
      ...(opc(v.contato_oficial) ? { contato_oficial: opc(v.contato_oficial) } : {}),
      ...(opc(v.condicoes) ? { condicoes: opc(v.condicoes) } : {}),
    }),
  },
  {
    id: 'conta_financeira',
    titulo: 'Nova conta da empresa',
    resumo:
      'Cadastra um caixa ou conta da empresa. O saldo inicial é outro registro, com evidência.',
    exige: ['financeiro:ler'],
    campos: [
      {
        id: 'nome',
        rotulo: 'Nome da conta',
        tipo: 'texto',
        obrigatorio: true,
        minimo: 1,
        maximo: 200,
      },
      {
        id: 'tipo_conta',
        rotulo: 'Tipo',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'caixa_fisico', rotulo: 'Caixa físico' },
          { valor: 'conta_pagamento', rotulo: 'Conta de pagamento (Pix, maquininha)' },
          { valor: 'conta_bancaria', rotulo: 'Conta bancária' },
        ],
      },
    ],
    montar: (v) => ({ tipo: 'conta_financeira', nome: v.nome?.trim(), tipo_conta: v.tipo_conta }),
  },
  // ---------------- Conclusão operacional: cadastros e fluxos do dia a dia ----------------
  {
    id: 'receita',
    titulo: 'Nova receita (e produto do cardápio)',
    resumo:
      'Cadastra uma receita com os insumos. O servidor cria o produto e propõe a ficha técnica e o preço; nada vale sem a sua decisão na Central.',
    exige: ['receitas:propor'],
    campos: [
      {
        id: 'nome',
        rotulo: 'Nome da receita',
        tipo: 'texto',
        obrigatorio: true,
        minimo: 1,
        maximo: 200,
      },
      {
        id: 'produto_nome',
        rotulo: 'Nome do produto no cardápio',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 200,
        ajuda: 'Se ficar vazio, usa o nome da receita.',
      },
      {
        id: 'preparo',
        rotulo: 'Modo de preparo',
        tipo: 'textoLongo',
        obrigatorio: false,
        maximo: 20000,
      },
      {
        id: 'rendimento_unidades',
        rotulo: 'Rendimento (unidades que a receita produz)',
        tipo: 'inteiro',
        obrigatorio: false,
        ajuda: 'Sem rendimento, o custo fica "a confirmar": nada é inventado.',
      },
      {
        id: 'tempo_minutos',
        rotulo: 'Tempo de preparo (minutos)',
        tipo: 'inteiro',
        obrigatorio: false,
      },
      {
        id: 'preco_venda',
        rotulo: 'Preço de venda por unidade (R$)',
        tipo: 'dinheiro',
        obrigatorio: false,
        ajuda: 'Vira uma proposta de preço, que exige a sua decisão individual.',
      },
      {
        id: 'itens',
        rotulo: 'Insumos da receita',
        tipo: 'itens',
        obrigatorio: true,
        minimoLinhas: 1,
        maximoLinhas: 200,
        colunas: [
          {
            id: 'nome',
            rotulo: 'Insumo',
            tipo: 'texto',
            obrigatorio: true,
            minimo: 1,
            maximo: 200,
          },
          { id: 'quantidade', rotulo: 'Quantidade', tipo: 'decimal', obrigatorio: true },
          {
            id: 'unidade',
            rotulo: 'Unidade',
            tipo: 'selecao',
            obrigatorio: true,
            opcoes: UNIDADES,
          },
          {
            id: 'tipo',
            rotulo: 'Tipo',
            tipo: 'selecao',
            obrigatorio: false,
            opcoes: [
              { valor: 'ingrediente', rotulo: 'Ingrediente' },
              { valor: 'embalagem', rotulo: 'Embalagem' },
            ],
          },
        ],
      },
    ],
    montar: (v) => ({
      tipo: 'receita',
      nome: v.nome?.trim(),
      produto: { nome: opc(v.produto_nome) ?? v.nome?.trim() },
      ...(opc(v.preparo) ? { preparo: opc(v.preparo) } : {}),
      ...(opc(v.rendimento_unidades)
        ? { rendimento_unidades: inteiroDe(v.rendimento_unidades) }
        : {}),
      ...(opc(v.tempo_minutos) ? { tempo_minutos: inteiroDe(v.tempo_minutos) } : {}),
      ...(centavosDeReais(v.preco_venda) !== null
        ? { preco_venda_centavos: centavosDeReais(v.preco_venda) }
        : {}),
      itens: linhasDe(v.itens).map((l) => ({
        nome: l.nome?.trim(),
        quantidade: l.quantidade?.trim(),
        unidade: l.unidade,
        tipo: opc(l.tipo) ?? 'ingrediente',
      })),
    }),
  },
  {
    id: 'compra',
    titulo: 'Compra de insumos',
    resumo:
      'Registra uma compra feita a um fornecedor já cadastrado, com os insumos já cadastrados. Entra no estoque só depois da sua aprovação. O pagamento não é presumido.',
    exige: ['compras:ler'],
    campos: [
      {
        id: 'fornecedor_id',
        rotulo: 'Fornecedor',
        tipo: 'fornecedor',
        obrigatorio: true,
        vazioAjuda: 'Nenhum fornecedor cadastrado. Cadastre antes em "Novo fornecedor".',
      },
      {
        id: 'data_compra',
        rotulo: 'Data da compra',
        tipo: 'data',
        obrigatorio: true,
        padrao: 'hoje',
      },
      {
        id: 'numero',
        rotulo: 'Número da nota ou pedido',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 30,
      },
      { id: 'serie', rotulo: 'Série', tipo: 'texto', obrigatorio: false, maximo: 10 },
      {
        id: 'forma_pagamento',
        rotulo: 'Forma de pagamento informada',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 50,
      },
      {
        id: 'itens',
        rotulo: 'Itens comprados',
        tipo: 'itens',
        obrigatorio: true,
        minimoLinhas: 1,
        maximoLinhas: 200,
        colunas: [
          {
            id: 'insumo_id',
            rotulo: 'Insumo',
            tipo: 'insumo',
            obrigatorio: true,
            vazioAjuda: 'Nenhum insumo cadastrado. Insumos nascem ao cadastrar uma receita.',
          },
          { id: 'quantidade', rotulo: 'Quantidade', tipo: 'decimal', obrigatorio: true },
          {
            id: 'unidade',
            rotulo: 'Unidade',
            tipo: 'selecao',
            obrigatorio: true,
            opcoes: UNIDADES,
          },
          {
            id: 'preco_total',
            rotulo: 'Preço total do item (R$)',
            tipo: 'dinheiro',
            obrigatorio: true,
          },
          {
            id: 'validade',
            rotulo: 'Validade',
            tipo: 'data',
            obrigatorio: false,
            ajuda: 'Sem validade informada, fica "a confirmar".',
          },
          {
            id: 'conservacao',
            rotulo: 'Conservação adequada?',
            tipo: 'selecao',
            obrigatorio: false,
            opcoes: SIM_NAO,
          },
        ],
      },
    ],
    montar: (v, c) => ({
      tipo: 'compra',
      fornecedor: c.nome('fornecedor', v.fornecedor_id ?? ''),
      fornecedor_id: v.fornecedor_id,
      data_compra: v.data_compra,
      ...(opc(v.numero) ? { numero: opc(v.numero) } : {}),
      ...(opc(v.serie) ? { serie: opc(v.serie) } : {}),
      ...(opc(v.forma_pagamento) ? { pagamento: { forma: opc(v.forma_pagamento) } } : {}),
      itens: linhasDe(v.itens).map((l) => ({
        insumo: c.nome('insumo', l.insumo_id ?? ''),
        insumo_id: l.insumo_id,
        quantidade: l.quantidade?.trim(),
        unidade: l.unidade,
        preco_total_centavos: centavosDeReais(l.preco_total),
        ...(opc(l.validade) ? { validade: opc(l.validade) } : {}),
        ...simNao('conservacao_adequada', l.conservacao),
      })),
    }),
  },
  {
    id: 'producao_realizada',
    titulo: 'Produção realizada',
    resumo:
      'Registra o que foi produzido e quanto de cada insumo foi realmente consumido. Baixa o estoque e cria o lote do produto só depois da sua aprovação.',
    exige: ['producao:ler'],
    campos: [
      {
        id: 'receita_id',
        rotulo: 'Receita produzida',
        tipo: 'receita',
        obrigatorio: true,
        vazioAjuda: 'Nenhuma receita cadastrada. Cadastre antes em "Nova receita".',
      },
      {
        id: 'unidades_produzidas',
        rotulo: 'Unidades produzidas',
        tipo: 'inteiro',
        obrigatorio: true,
      },
      {
        id: 'perdas_unidades',
        rotulo: 'Unidades perdidas na produção',
        tipo: 'inteiro',
        obrigatorio: false,
      },
      {
        id: 'data_fabricacao',
        rotulo: 'Data de fabricação',
        tipo: 'data',
        obrigatorio: true,
        padrao: 'hoje',
      },
      {
        id: 'validade',
        rotulo: 'Validade do produto',
        tipo: 'data',
        obrigatorio: false,
        ajuda: 'Sem validade informada, fica "a confirmar".',
      },
      {
        id: 'conservacao',
        rotulo: 'Conservação adequada?',
        tipo: 'selecao',
        obrigatorio: false,
        opcoes: SIM_NAO,
      },
      {
        id: 'evidencia',
        rotulo: 'Evidência do registro',
        tipo: 'textoLongo',
        obrigatorio: true,
        minimo: 3,
        maximo: 2000,
      },
      {
        id: 'consumos',
        rotulo: 'Insumos realmente consumidos',
        tipo: 'itens',
        obrigatorio: true,
        minimoLinhas: 1,
        maximoLinhas: 200,
        colunas: [
          { id: 'insumo_id', rotulo: 'Insumo', tipo: 'insumo', obrigatorio: true },
          { id: 'quantidade', rotulo: 'Quantidade consumida', tipo: 'decimal', obrigatorio: true },
          {
            id: 'unidade',
            rotulo: 'Unidade',
            tipo: 'selecao',
            obrigatorio: true,
            opcoes: UNIDADES,
          },
        ],
      },
    ],
    montar: (v) => ({
      tipo: 'producao_realizada',
      receita_id: v.receita_id,
      unidades_produzidas: inteiroDe(v.unidades_produzidas),
      ...(opc(v.perdas_unidades) ? { perdas_unidades: inteiroDe(v.perdas_unidades) } : {}),
      data_fabricacao: v.data_fabricacao,
      ...(opc(v.validade) ? { validade: opc(v.validade) } : {}),
      ...simNao('conservacao_adequada', v.conservacao),
      evidencia: v.evidencia?.trim(),
      consumos: linhasDe(v.consumos).map((l) => ({
        insumo_id: l.insumo_id,
        quantidade: l.quantidade?.trim(),
        unidade: l.unidade,
      })),
    }),
  },
  {
    id: 'pedido',
    titulo: 'Novo pedido de cliente',
    resumo:
      'Registra um pedido com os produtos do cardápio. O preço vem do cardápio vigente (nunca é calculado aqui); um preço diferente exige a sua decisão individual na Central.',
    exige: ['pedidos:valores'],
    campos: [
      {
        id: 'cliente_ref',
        rotulo: 'Cliente já cadastrado (opcional; vincula por identificador, nunca pelo nome)',
        tipo: 'cliente',
        obrigatorio: false,
      },
      {
        id: 'cliente_nome',
        rotulo: 'Nome do cliente',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 200,
      },
      {
        id: 'cliente_contato',
        rotulo: 'Contato do cliente',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 200,
      },
      {
        id: 'canal',
        rotulo: 'Canal (WhatsApp, balcão...)',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 50,
      },
      {
        id: 'data_pedido',
        rotulo: 'Data do pedido',
        tipo: 'data',
        obrigatorio: true,
        padrao: 'hoje',
      },
      {
        id: 'data_entrega_prevista',
        rotulo: 'Data prevista de entrega ou retirada',
        tipo: 'data',
        obrigatorio: true,
      },
      {
        id: 'modalidade',
        rotulo: 'Modalidade',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'retirada', rotulo: 'Retirada' },
          { valor: 'entrega', rotulo: 'Entrega' },
        ],
      },
      {
        id: 'itens',
        rotulo: 'Produtos do pedido',
        tipo: 'itens',
        obrigatorio: true,
        minimoLinhas: 1,
        maximoLinhas: 100,
        colunas: [
          {
            id: 'produto_id',
            rotulo: 'Produto',
            tipo: 'produto',
            obrigatorio: true,
            vazioAjuda: 'Nenhum produto no cardápio. Cadastre antes em "Nova receita".',
          },
          { id: 'quantidade', rotulo: 'Quantidade', tipo: 'inteiro', obrigatorio: true },
          {
            id: 'preco_acordado',
            rotulo: 'Preço acordado diferente do cardápio (R$)',
            tipo: 'dinheiro',
            obrigatorio: false,
            ajuda: 'Só preencha para desconto ou exceção; exige motivo.',
          },
          {
            id: 'motivo_preco',
            rotulo: 'Motivo do preço acordado',
            tipo: 'texto',
            obrigatorio: false,
            minimo: 3,
            maximo: 500,
          },
        ],
      },
      {
        id: 'observacoes',
        rotulo: 'Observações',
        tipo: 'textoLongo',
        obrigatorio: false,
        maximo: 1000,
      },
    ],
    montar: (v, c) => {
      const nome = opc(v.cliente_nome);
      const contato = opc(v.cliente_contato);
      return {
        tipo: 'pedido',
        ...(dividir(v.cliente_ref) ? { cliente_id: dividir(v.cliente_ref)!.id } : {}),
        ...(nome || contato
          ? { cliente: { ...(nome ? { nome } : {}), ...(contato ? { contato } : {}) } }
          : {}),
        ...(opc(v.canal) ? { canal: opc(v.canal) } : {}),
        data_pedido: v.data_pedido,
        data_entrega_prevista: v.data_entrega_prevista,
        modalidade: v.modalidade,
        itens: linhasDe(v.itens).map((l) => ({
          produto: c.nome('produto', l.produto_id ?? ''),
          produto_id: l.produto_id,
          quantidade: inteiroDe(l.quantidade),
          ...(centavosDeReais(l.preco_acordado) !== null
            ? {
                preco_acordado_centavos: centavosDeReais(l.preco_acordado),
                ...(opc(l.motivo_preco) ? { motivo_preco: opc(l.motivo_preco) } : {}),
              }
            : {}),
        })),
        ...(opc(v.observacoes) ? { observacoes: opc(v.observacoes) } : {}),
      };
    },
  },
  {
    id: 'entrega',
    titulo: 'Entrega ou retirada de pedido',
    resumo:
      'Registra que um pedido foi entregue ou retirado, com os itens e quantidades entregues e a evidência. Nunca é inferido: a entrega parcial é simplesmente menos itens ou menos unidades.',
    exige: ['pedidos:valores'],
    campos: [
      {
        id: 'pedido_id',
        rotulo: 'Pedido',
        tipo: 'pedido',
        obrigatorio: true,
        vazioAjuda: 'Nenhum pedido registrado.',
      },
      {
        id: 'data_efetiva',
        rotulo: 'Data em que foi entregue ou retirado',
        tipo: 'data',
        obrigatorio: true,
        padrao: 'hoje',
        ajuda: 'Nunca pode ser uma data futura.',
      },
      {
        id: 'evidencia',
        rotulo: 'Evidência',
        tipo: 'textoLongo',
        obrigatorio: true,
        minimo: 3,
        maximo: 2000,
      },
      {
        id: 'itens',
        rotulo: 'Itens entregues',
        tipo: 'itens',
        obrigatorio: true,
        minimoLinhas: 1,
        maximoLinhas: 100,
        colunas: [
          {
            id: 'pedido_item_id',
            rotulo: 'Item do pedido',
            tipo: 'pedidoItem',
            obrigatorio: true,
            dependeDe: 'pedido_id',
          },
          { id: 'quantidade', rotulo: 'Quantidade entregue', tipo: 'inteiro', obrigatorio: true },
        ],
      },
    ],
    montar: (v) => {
      const itens = linhasDe(v.itens);
      return {
        tipo: 'entrega',
        pedido_id: v.pedido_id,
        data_efetiva: v.data_efetiva,
        evidencia: v.evidencia?.trim(),
        ...(itens.length > 0
          ? {
              itens: itens.map((l) => ({
                pedido_item_id: l.pedido_item_id,
                quantidade: inteiroDe(l.quantidade),
              })),
            }
          : {}),
      };
    },
  },
  {
    id: 'recebimento',
    titulo: 'Recebimento (dinheiro que entrou)',
    resumo:
      'Registra um valor recebido em uma conta da empresa, com a evidência. Ligado a um pedido, é alocado ao compromisso a receber; nada é presumido.',
    exige: ['financeiro:ler'],
    campos: [
      {
        id: 'conta_id',
        rotulo: 'Conta que recebeu',
        tipo: 'conta',
        obrigatorio: true,
        vazioAjuda: 'Nenhuma conta cadastrada. Cadastre antes em "Nova conta da empresa".',
      },
      {
        id: 'data',
        rotulo: 'Data do recebimento',
        tipo: 'data',
        obrigatorio: true,
        padrao: 'hoje',
      },
      { id: 'valor', rotulo: 'Valor recebido (R$)', tipo: 'dinheiro', obrigatorio: true },
      {
        id: 'pedido_id',
        rotulo: 'Pedido a que se refere (opcional)',
        tipo: 'pedido',
        obrigatorio: false,
      },
      {
        id: 'meio',
        rotulo: 'Meio (Pix, dinheiro, cartão...)',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 50,
      },
      {
        id: 'evidencia',
        rotulo: 'Evidência (comprovante)',
        tipo: 'textoLongo',
        obrigatorio: true,
        minimo: 3,
        maximo: 2000,
      },
    ],
    montar: (v) => ({
      tipo: 'recebimento',
      conta_id: v.conta_id,
      data: v.data,
      valor_centavos: centavosDeReais(v.valor),
      evidencia: v.evidencia?.trim(),
      ...(opc(v.meio) ? { meio: opc(v.meio) } : {}),
      ...(opc(v.pedido_id) ? { pedido_id: opc(v.pedido_id) } : {}),
    }),
  },
  {
    id: 'conteudo',
    titulo: 'Planejar ou alterar publicação ou campanha',
    resumo:
      'Registra no calendário editorial uma publicação ou campanha. O sistema NÃO publica em redes sociais: você publica à mão e depois registra. Vale só depois da sua aprovação.',
    exige: ['conteudo:ler'],
    campos: [
      {
        id: 'existente',
        rotulo: 'Item a alterar (deixe em branco para criar novo)',
        tipo: 'conteudoItem',
        obrigatorio: false,
      },
      {
        id: 'categoria',
        rotulo: 'Tipo',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'publicacao', rotulo: 'Publicação' },
          { valor: 'campanha', rotulo: 'Campanha' },
        ],
      },
      { id: 'titulo', rotulo: 'Título', tipo: 'texto', obrigatorio: true, minimo: 1, maximo: 200 },
      {
        id: 'plataforma',
        rotulo: 'Plataforma (ex.: Instagram, WhatsApp)',
        tipo: 'texto',
        obrigatorio: true,
        minimo: 1,
        maximo: 60,
      },
      {
        id: 'formato',
        rotulo: 'Formato (ex.: foto, vídeo curto, carrossel)',
        tipo: 'texto',
        obrigatorio: true,
        minimo: 1,
        maximo: 60,
      },
      { id: 'data_prevista', rotulo: 'Data prevista', tipo: 'data', obrigatorio: false },
      { id: 'legenda', rotulo: 'Legenda', tipo: 'textoLongo', obrigatorio: false, maximo: 2200 },
      { id: 'objetivo', rotulo: 'Objetivo', tipo: 'texto', obrigatorio: false, maximo: 500 },
      {
        id: 'produto_id',
        rotulo: 'Produto relacionado (opcional)',
        tipo: 'produto',
        obrigatorio: false,
        vazioAjuda: 'Nenhum produto no cardápio ainda; o vínculo é opcional.',
      },
      {
        id: 'meta_ref',
        rotulo: 'Meta que esta campanha apoia (opcional)',
        tipo: 'meta',
        obrigatorio: false,
      },
      {
        id: 'status',
        rotulo: 'Situação',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'ideia', rotulo: 'Ideia' },
          { valor: 'rascunho', rotulo: 'Rascunho' },
          { valor: 'revisao', rotulo: 'Revisão' },
          { valor: 'aprovado', rotulo: 'Aprovado' },
          { valor: 'programado', rotulo: 'Programado (anotação minha; o sistema não agenda)' },
          { valor: 'publicado', rotulo: 'Publicado (por mim, à mão)' },
          { valor: 'cancelado', rotulo: 'Cancelado' },
        ],
      },
    ],
    montar: (v) => ({
      tipo: 'conteudo',
      ...comAlvo('conteudo_id', v.existente),
      categoria: v.categoria,
      titulo: v.titulo?.trim(),
      plataforma: v.plataforma?.trim(),
      formato: v.formato?.trim(),
      status: v.status,
      ...(opc(v.data_prevista) ? { data_prevista: opc(v.data_prevista) } : {}),
      ...(opc(v.legenda) ? { legenda: opc(v.legenda) } : {}),
      ...(opc(v.objetivo) ? { objetivo: opc(v.objetivo) } : {}),
      ...(opc(v.produto_id) ? { produto_id: opc(v.produto_id) } : {}),
      ...(dividir(v.meta_ref) ? { meta_id: dividir(v.meta_ref)!.id } : {}),
    }),
  },
  {
    id: 'meta',
    titulo: 'Definir ou alterar meta',
    resumo:
      'Meta de faturamento (em reais), de vendas ou produção (em unidades) ou personalizada. O progresso é calculado pelo sistema só com resultados já registrados. Vale só depois da sua aprovação.',
    exige: ['financeiro:ler'],
    campos: [
      {
        id: 'existente',
        rotulo: 'Meta a alterar (deixe em branco para criar nova)',
        tipo: 'meta',
        obrigatorio: false,
      },
      {
        id: 'categoria',
        rotulo: 'Tipo de meta',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'faturamento', rotulo: 'Faturamento (R$)' },
          { valor: 'vendas', rotulo: 'Vendas (unidades entregues)' },
          { valor: 'producao', rotulo: 'Produção (unidades)' },
          { valor: 'personalizada', rotulo: 'Personalizada' },
        ],
      },
      {
        id: 'nome',
        rotulo: 'Nome da meta',
        tipo: 'texto',
        obrigatorio: true,
        minimo: 1,
        maximo: 120,
      },
      { id: 'inicio', rotulo: 'Início', tipo: 'data', obrigatorio: true },
      { id: 'fim', rotulo: 'Fim', tipo: 'data', obrigatorio: true },
      {
        id: 'alvo_reais',
        rotulo: 'Alvo em reais (só faturamento)',
        tipo: 'dinheiro',
        obrigatorio: false,
      },
      {
        id: 'alvo_unidades',
        rotulo: 'Alvo em unidades (vendas, produção, personalizada)',
        tipo: 'inteiro',
        obrigatorio: false,
        minimo: 1,
      },
      {
        id: 'status_meta',
        rotulo: 'Situação da meta',
        tipo: 'selecao',
        obrigatorio: false,
        opcoes: [
          { valor: 'ativa', rotulo: 'Em andamento' },
          { valor: 'encerrada', rotulo: 'Encerrada' },
          { valor: 'cancelada', rotulo: 'Cancelada' },
        ],
      },
      {
        id: 'entra_fechamento',
        rotulo: 'Entra nos fechamentos do período?',
        tipo: 'selecao',
        obrigatorio: false,
        opcoes: [
          { valor: 'sim', rotulo: 'Sim (padrão)' },
          { valor: 'nao', rotulo: 'Não, deixar esta meta fora dos fechamentos' },
        ],
      },
      {
        id: 'unidade',
        rotulo: 'Unidade (só personalizada, ex.: indicações)',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 40,
      },
    ],
    montar: (v) => ({
      tipo: 'meta',
      ...comAlvo('meta_id', v.existente),
      categoria: v.categoria,
      nome: v.nome?.trim(),
      inicio: v.inicio,
      fim: v.fim,
      status: v.status_meta || 'ativa',
      ...(v.entra_fechamento ? { fora_do_fechamento: v.entra_fechamento === 'nao' } : {}),
      alvo:
        v.categoria === 'faturamento' ? centavosDeReais(v.alvo_reais) : inteiroDe(v.alvo_unidades),
      ...(opc(v.unidade) ? { unidade: opc(v.unidade) } : {}),
    }),
  },
  {
    id: 'meta_registro',
    titulo: 'Registrar progresso de meta personalizada',
    resumo:
      'Soma um resultado real (com evidência) a uma meta personalizada. Metas de faturamento, vendas e produção se calculam sozinhas. Vale só depois da sua aprovação.',
    exige: ['financeiro:ler'],
    campos: [
      { id: 'meta', rotulo: 'Meta', tipo: 'meta', obrigatorio: true },
      { id: 'data', rotulo: 'Data do resultado', tipo: 'data', obrigatorio: true },
      {
        id: 'valor',
        rotulo: 'Quanto foi alcançado (unidades)',
        tipo: 'inteiro',
        obrigatorio: true,
        minimo: 0,
      },
      {
        id: 'evidencia',
        rotulo: 'Evidência (o que comprova)',
        tipo: 'texto',
        obrigatorio: true,
        minimo: 3,
        maximo: 2000,
      },
    ],
    montar: (v) => ({
      tipo: 'meta_registro',
      meta_id: dividir(v.meta)?.id,
      data: v.data,
      valor: inteiroDe(v.valor),
      evidencia: v.evidencia?.trim(),
    }),
  },
  {
    id: 'metrica_conteudo',
    titulo: 'Registrar métricas de um conteúdo ou campanha',
    resumo:
      'Números que você leu na própria rede social. Preencha só o que souber: o que ficar em branco é "não informado", não zero. Conversões só com a evidência de como foram ligadas a este conteúdo. Vale só depois da sua aprovação.',
    exige: ['conteudo:ler'],
    campos: [
      { id: 'conteudo', rotulo: 'Conteúdo ou campanha', tipo: 'conteudoItem', obrigatorio: true },
      { id: 'periodo_inicio', rotulo: 'Início do período', tipo: 'data', obrigatorio: true },
      { id: 'periodo_fim', rotulo: 'Fim do período', tipo: 'data', obrigatorio: true },
      { id: 'alcance', rotulo: 'Alcance', tipo: 'inteiro', obrigatorio: false, minimo: 0 },
      {
        id: 'visualizacoes',
        rotulo: 'Visualizações',
        tipo: 'inteiro',
        obrigatorio: false,
        minimo: 0,
      },
      { id: 'curtidas', rotulo: 'Curtidas', tipo: 'inteiro', obrigatorio: false, minimo: 0 },
      { id: 'comentarios', rotulo: 'Comentários', tipo: 'inteiro', obrigatorio: false, minimo: 0 },
      {
        id: 'compartilhamentos',
        rotulo: 'Compartilhamentos',
        tipo: 'inteiro',
        obrigatorio: false,
        minimo: 0,
      },
      {
        id: 'conversoes',
        rotulo: 'Conversões (pedidos ou contatos ligados a este conteúdo)',
        tipo: 'inteiro',
        obrigatorio: false,
        minimo: 0,
      },
      {
        id: 'evidencia',
        rotulo: 'Onde você viu esses números (ex.: painel do Instagram, print)',
        tipo: 'texto',
        obrigatorio: true,
        minimo: 3,
        maximo: 2000,
      },
      {
        id: 'evidencia_conversoes',
        rotulo:
          'Como as conversões foram ligadas a este conteúdo (obrigatório se informar conversões)',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 2000,
      },
    ],
    montar: (v) => ({
      tipo: 'metrica_conteudo',
      conteudo_id: dividir(v.conteudo)?.id,
      periodo_inicio: v.periodo_inicio,
      periodo_fim: v.periodo_fim,
      ...Object.fromEntries(
        ['alcance', 'visualizacoes', 'curtidas', 'comentarios', 'compartilhamentos', 'conversoes']
          .filter((k) => !vazio(v[k]))
          .map((k) => [k, inteiroDe(v[k])]),
      ),
      evidencia: v.evidencia?.trim(),
      ...(opc(v.evidencia_conversoes) ? { evidencia_conversoes: opc(v.evidencia_conversoes) } : {}),
    }),
  },
  {
    id: 'material',
    titulo: 'Cadastrar ou alterar material da biblioteca',
    resumo:
      'Registra as informações de um logotipo, foto, arte, referência, briefing ou mascote. O sistema não guarda o arquivo: você diz onde ele está. "Ativo aprovado" exige a localização e o hash SHA-256 do original. Vale só depois da sua aprovação.',
    exige: ['conteudo:ler'],
    campos: [
      {
        id: 'existente',
        rotulo: 'Material a alterar (deixe em branco para cadastrar novo)',
        tipo: 'material',
        obrigatorio: false,
      },
      {
        id: 'categoria',
        rotulo: 'Categoria',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'logotipo', rotulo: 'Logotipo' },
          { valor: 'fotografia', rotulo: 'Fotografia' },
          { valor: 'arte', rotulo: 'Arte' },
          { valor: 'identidade_visual', rotulo: 'Identidade visual' },
          { valor: 'referencia', rotulo: 'Referência' },
          { valor: 'briefing', rotulo: 'Briefing' },
          { valor: 'material_campanha', rotulo: 'Material de campanha' },
          { valor: 'mascote', rotulo: 'Mascote' },
        ],
      },
      {
        id: 'natureza',
        rotulo: 'É ativo oficial aprovado ou só referência?',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'referencia', rotulo: 'Só referência (inspiração)' },
          { valor: 'aprovado', rotulo: 'Ativo oficial aprovado' },
        ],
      },
      { id: 'nome', rotulo: 'Nome', tipo: 'texto', obrigatorio: true, minimo: 1, maximo: 200 },
      {
        id: 'descricao',
        rotulo: 'Descrição',
        tipo: 'textoLongo',
        obrigatorio: false,
        maximo: 1000,
      },
      {
        id: 'etiquetas',
        rotulo: 'Etiquetas (separadas por vírgula)',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 300,
      },
      {
        id: 'formato_arquivo',
        rotulo: 'Formato do arquivo (ex.: png, pdf)',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 10,
      },
      {
        id: 'localizacao',
        rotulo: 'Onde está o arquivo original (obrigatório para ativo aprovado)',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 500,
      },
      {
        id: 'sha256',
        rotulo: 'Hash SHA-256 do original, 64 caracteres (obrigatório para ativo aprovado)',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 64,
      },
      {
        id: 'status',
        rotulo: 'Situação',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'ativo', rotulo: 'Ativo' },
          { valor: 'arquivado', rotulo: 'Arquivado' },
        ],
      },
    ],
    montar: (v) => ({
      tipo: 'material',
      ...comAlvo('material_id', v.existente),
      categoria: v.categoria,
      natureza: v.natureza,
      nome: v.nome?.trim(),
      status: v.status,
      ...(opc(v.descricao) ? { descricao: opc(v.descricao) } : {}),
      ...(opc(v.etiquetas) ? { etiquetas: opc(v.etiquetas) } : {}),
      ...(opc(v.formato_arquivo) ? { formato_arquivo: opc(v.formato_arquivo) } : {}),
      ...(opc(v.localizacao) ? { localizacao: opc(v.localizacao) } : {}),
      ...(opc(v.sha256) ? { sha256: opc(v.sha256) } : {}),
    }),
  },
  {
    id: 'material_vinculo',
    titulo: 'Vincular ou desvincular material de um conteúdo',
    resumo:
      'Liga um material da biblioteca a uma publicação ou campanha (ou desfaz a ligação). O material continua na biblioteca. Vale só depois da sua aprovação.',
    exige: ['conteudo:ler'],
    campos: [
      { id: 'conteudo', rotulo: 'Conteúdo ou campanha', tipo: 'conteudoItem', obrigatorio: true },
      { id: 'material', rotulo: 'Material', tipo: 'material', obrigatorio: true },
      {
        id: 'acao',
        rotulo: 'O que fazer',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'vincular', rotulo: 'Vincular' },
          { valor: 'desvincular', rotulo: 'Desvincular' },
        ],
      },
    ],
    montar: (v) => ({
      tipo: 'material_vinculo',
      conteudo_id: dividir(v.conteudo)?.id,
      material_id: dividir(v.material)?.id,
      acao: v.acao,
    }),
  },
  {
    id: 'pedido_cliente',
    titulo: 'Vincular pedido a um cliente cadastrado',
    resumo:
      'Liga um pedido que já existe a um cliente do cadastro, pelo identificador (nunca pelo nome). O vínculo é definitivo e vale só depois da sua aprovação.',
    exige: ['clientes:ler'],
    campos: [
      {
        id: 'pedido_id',
        rotulo: 'Pedido',
        tipo: 'pedido',
        obrigatorio: true,
        vazioAjuda: 'Nenhum pedido registrado.',
      },
      { id: 'cliente', rotulo: 'Cliente', tipo: 'cliente', obrigatorio: true },
    ],
    montar: (v) => ({
      tipo: 'pedido_cliente',
      pedido_id: v.pedido_id,
      cliente_id: dividir(v.cliente)?.id,
    }),
  },
  {
    id: 'pedido_origem',
    titulo: 'Registrar a origem de um pedido (campanha)',
    resumo:
      'Liga um pedido a uma campanha por uma EVIDÊNCIA: cupom usado, referência registrada ou link rastreado. Só assim a venda é atribuída à campanha. Definitivo; vale depois da sua aprovação.',
    exige: ['clientes:ler'],
    campos: [
      {
        id: 'pedido_id',
        rotulo: 'Pedido',
        tipo: 'pedido',
        obrigatorio: true,
        vazioAjuda: 'Nenhum pedido registrado.',
      },
      { id: 'campanha', rotulo: 'Campanha', tipo: 'conteudoItem', obrigatorio: true },
      {
        id: 'evidencia_tipo',
        rotulo: 'Tipo de evidência',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'cupom', rotulo: 'Cupom usado' },
          { valor: 'referencia', rotulo: 'Referência registrada' },
          { valor: 'link_rastreado', rotulo: 'Link rastreado' },
        ],
      },
      {
        id: 'referencia',
        rotulo: 'Código, referência ou link',
        tipo: 'texto',
        obrigatorio: true,
        minimo: 3,
        maximo: 120,
      },
    ],
    montar: (v) => ({
      tipo: 'pedido_origem',
      pedido_id: v.pedido_id,
      campanha_id: dividir(v.campanha)?.id,
      evidencia_tipo: v.evidencia_tipo,
      referencia: v.referencia?.trim(),
    }),
  },
  {
    id: 'canal_config',
    titulo: 'Configurar um canal de atendimento',
    resumo:
      'Tom de voz, horário e mensagens padrão de WhatsApp, Instagram ou E-mail, para o Mensageiro escrever no seu jeito. Só configuração: nada é enviado. O que ficar em branco continua como está. Vale só depois da sua aprovação.',
    exige: ['clientes:ler'],
    campos: [
      {
        id: 'canal',
        rotulo: 'Canal',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'whatsapp', rotulo: 'WhatsApp' },
          { valor: 'instagram', rotulo: 'Instagram' },
          { valor: 'email', rotulo: 'E-mail' },
        ],
      },
      {
        id: 'versao',
        rotulo: 'Versão atual da configuração (só se já existir; veja na tela de Atendimento)',
        tipo: 'inteiro',
        obrigatorio: false,
        minimo: 1,
      },
      { id: 'tom', rotulo: 'Tom de voz', tipo: 'texto', obrigatorio: false, maximo: 500 },
      {
        id: 'horario',
        rotulo: 'Horário de atendimento (como você quer que apareça)',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 300,
      },
      {
        id: 'saudacao',
        rotulo: 'Mensagem de saudação padrão',
        tipo: 'textoLongo',
        obrigatorio: false,
        maximo: 1000,
      },
      {
        id: 'fora_horario',
        rotulo: 'Mensagem fora do horário',
        tipo: 'textoLongo',
        obrigatorio: false,
        maximo: 1000,
      },
      {
        id: 'encerramento',
        rotulo: 'Mensagem de encerramento',
        tipo: 'textoLongo',
        obrigatorio: false,
        maximo: 1000,
      },
      {
        id: 'orientacoes',
        rotulo: 'Orientações para o Mensageiro neste canal',
        tipo: 'textoLongo',
        obrigatorio: false,
        maximo: 2000,
      },
    ],
    montar: (v) => ({
      tipo: 'canal_config',
      canal: v.canal,
      ...(opc(v.versao) ? { versao_esperada: inteiroDe(v.versao) } : {}),
      ...(opc(v.tom) ? { tom: opc(v.tom) } : {}),
      ...(opc(v.horario) ? { horario_atendimento: opc(v.horario) } : {}),
      ...(opc(v.saudacao) ? { mensagem_saudacao: opc(v.saudacao) } : {}),
      ...(opc(v.fora_horario) ? { mensagem_fora_horario: opc(v.fora_horario) } : {}),
      ...(opc(v.encerramento) ? { mensagem_encerramento: opc(v.encerramento) } : {}),
      ...(opc(v.orientacoes) ? { orientacoes: opc(v.orientacoes) } : {}),
    }),
  },
  {
    id: 'limite_automacao',
    titulo: 'Definir ou desativar limite de sugestão automática',
    resumo:
      'Diga a partir de quanto tempo o sistema deve sugerir uma ação (mensagem sem resposta, conteúdo sem agenda). Enquanto nenhum limite for definido, a sugestão fica desligada. Só configuração: nada é enviado nem publicado. Vale só depois da sua aprovação.',
    exige: ['clientes:ler'],
    campos: [
      {
        id: 'chave',
        rotulo: 'Sugestão',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'mensagem_sem_resposta_horas', rotulo: 'Mensagem sem resposta (em horas)' },
          { valor: 'conteudo_sem_agenda_dias', rotulo: 'Conteúdo aprovado sem agenda (em dias)' },
        ],
      },
      {
        id: 'acao',
        rotulo: 'O que fazer',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'definir', rotulo: 'Definir ou alterar o limite' },
          { valor: 'desativar', rotulo: 'Desativar (voltar a ficar desligada)' },
        ],
      },
      {
        id: 'valor',
        rotulo: 'Valor do limite (horas ou dias, conforme a sugestão)',
        tipo: 'inteiro',
        obrigatorio: false,
        ajuda:
          'Obrigatório ao definir. Deixe em branco ao desativar. Dias: de 1 a 60; horas: de 1 a 720.',
      },
      {
        id: 'versao',
        rotulo: 'Versão atual do limite',
        tipo: 'inteiro',
        obrigatorio: false,
        ajuda:
          'Só ao alterar ou desativar um limite que já existe; aparece na tela de Atendimento.',
      },
    ],
    montar: (v) => ({
      tipo: 'limite_automacao',
      chave: v.chave,
      acao: v.acao,
      ...(opc(v.valor) ? { valor: inteiroDe(v.valor) } : {}),
      ...(opc(v.versao) ? { versao_esperada: inteiroDe(v.versao) } : {}),
    }),
  },
  {
    id: 'empresa_config',
    titulo: 'Configurar a empresa',
    resumo:
      'Identificação, horários de funcionamento ou preferências de comunicação da empresa. Preencha só os campos do bloco escolhido; o que ficar em branco continua como está. Não altera preços, custos nem regras financeiras. Vale só depois da sua aprovação.',
    exige: ['configuracoes:alterar'],
    campos: [
      {
        id: 'dominio',
        rotulo: 'O que você quer configurar',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'identificacao', rotulo: 'Identificação da empresa' },
          { valor: 'horarios', rotulo: 'Horários de funcionamento' },
          { valor: 'comunicacao', rotulo: 'Preferências de comunicação' },
        ],
      },
      {
        id: 'versao',
        rotulo: 'Versão atual (só se já existir; veja em Configurações)',
        tipo: 'inteiro',
        obrigatorio: false,
        minimo: 1,
      },
      {
        id: 'nome_fantasia',
        rotulo: 'Nome fantasia (identificação)',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 120,
      },
      {
        id: 'descricao',
        rotulo: 'Descrição da empresa (identificação)',
        tipo: 'textoLongo',
        obrigatorio: false,
        maximo: 1000,
      },
      {
        id: 'cidade',
        rotulo: 'Cidade (identificação)',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 100,
      },
      {
        id: 'uf',
        rotulo: 'Estado, duas letras maiúsculas (identificação)',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 2,
      },
      {
        id: 'contato_comercial',
        rotulo: 'Contato comercial (identificação)',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 200,
      },
      {
        id: 'funcionamento',
        rotulo: 'Dias e horários (horários) — um por dia',
        tipo: 'itens',
        obrigatorio: false,
        minimoLinhas: 0,
        maximoLinhas: 7,
        colunas: [
          {
            id: 'dia',
            rotulo: 'Dia da semana',
            tipo: 'selecao',
            obrigatorio: true,
            opcoes: [
              { valor: '0', rotulo: 'Domingo' },
              { valor: '1', rotulo: 'Segunda' },
              { valor: '2', rotulo: 'Terça' },
              { valor: '3', rotulo: 'Quarta' },
              { valor: '4', rotulo: 'Quinta' },
              { valor: '5', rotulo: 'Sexta' },
              { valor: '6', rotulo: 'Sábado' },
            ],
          },
          {
            id: 'abre',
            rotulo: 'Abre (HH:MM)',
            tipo: 'texto',
            obrigatorio: true,
            minimo: 5,
            maximo: 5,
          },
          {
            id: 'fecha',
            rotulo: 'Fecha (HH:MM)',
            tipo: 'texto',
            obrigatorio: true,
            minimo: 5,
            maximo: 5,
          },
        ],
      },
      {
        id: 'observacao_horario',
        rotulo: 'Observações de horário (horários)',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 500,
      },
      {
        id: 'assinatura_padrao',
        rotulo: 'Assinatura padrão (comunicação)',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 300,
      },
      {
        id: 'orientacao_geral',
        rotulo: 'Orientações gerais (comunicação)',
        tipo: 'textoLongo',
        obrigatorio: false,
        maximo: 2000,
      },
    ],
    montar: (v) => {
      const horarios = linhasDe(v.funcionamento).map((l) => ({
        dia: inteiroDe(l.dia),
        abre: l.abre?.trim(),
        fecha: l.fecha?.trim(),
      }));
      const por: Record<string, Record<string, unknown>> = {
        identificacao: {
          nome_fantasia: opc(v.nome_fantasia),
          descricao: opc(v.descricao),
          cidade: opc(v.cidade),
          uf: opc(v.uf),
          contato_comercial: opc(v.contato_comercial),
        },
        horarios: {
          ...(horarios.length ? { funcionamento: horarios } : {}),
          observacao_horario: opc(v.observacao_horario),
        },
        comunicacao: {
          assinatura_padrao: opc(v.assinatura_padrao),
          orientacao_geral: opc(v.orientacao_geral),
        },
      };
      const campos = Object.fromEntries(
        Object.entries(por[v.dominio ?? ''] ?? {}).filter(([, x]) => x !== undefined && x !== ''),
      );
      return {
        tipo: 'empresa_config',
        dominio: v.dominio,
        ...(opc(v.versao) ? { versao_esperada: inteiroDe(v.versao) } : {}),
        ...campos,
      };
    },
  },
  {
    id: 'inventario_abertura',
    titulo: 'Abrir inventário (contagem física)',
    resumo:
      'Tira um retrato do estoque atual para você contar fisicamente. Nada é alterado. Só pode haver um inventário aberto por vez. Vale só depois da sua aprovação.',
    exige: ['estoque:ler'],
    campos: [
      {
        id: 'observacao',
        rotulo: 'Observação (opcional)',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 500,
      },
    ],
    montar: (v) => ({
      tipo: 'inventario_abertura',
      ...(opc(v.observacao) ? { observacao: opc(v.observacao) } : {}),
    }),
  },
  {
    id: 'inventario_contagem',
    titulo: 'Registrar contagem do inventário',
    resumo:
      'Informe o que você contou em cada lote (pode ser 0). Se a contagem for diferente do registro, escreva a justificativa e a evidência. Lote não contado continua como está (nunca vira zero). Vale só depois da sua aprovação.',
    exige: ['estoque:ler'],
    campos: [
      {
        id: 'itens',
        rotulo: 'Lotes contados',
        tipo: 'itens',
        obrigatorio: true,
        minimoLinhas: 1,
        maximoLinhas: 200,
        colunas: [
          { id: 'lote_id', rotulo: 'Lote', tipo: 'lote', obrigatorio: true },
          { id: 'quantidade', rotulo: 'Quantidade contada', tipo: 'decimal', obrigatorio: true },
          {
            id: 'unidade',
            rotulo: 'Unidade',
            tipo: 'selecao',
            obrigatorio: true,
            opcoes: UNIDADES,
          },
          {
            id: 'justificativa',
            rotulo: 'Justificativa (se divergir)',
            tipo: 'texto',
            obrigatorio: false,
            minimo: 3,
            maximo: 500,
          },
          {
            id: 'evidencia',
            rotulo: 'Evidência (se divergir)',
            tipo: 'texto',
            obrigatorio: false,
            minimo: 3,
            maximo: 500,
          },
          {
            id: 'destino',
            rotulo: 'Se faltar, foi',
            tipo: 'selecao',
            obrigatorio: false,
            opcoes: [
              { valor: 'perda', rotulo: 'Perda' },
              { valor: 'descarte', rotulo: 'Descarte' },
            ],
          },
        ],
      },
    ],
    montar: (v) => ({
      tipo: 'inventario_contagem',
      itens: linhasDe(v.itens).map((l) => ({
        lote_id: l.lote_id,
        quantidade: l.quantidade?.trim(),
        unidade: l.unidade,
        ...(opc(l.justificativa) ? { justificativa: opc(l.justificativa) } : {}),
        ...(opc(l.evidencia) ? { evidencia: opc(l.evidencia) } : {}),
        ...(opc(l.destino) ? { destino: opc(l.destino) } : {}),
      })),
    }),
  },
  {
    id: 'inventario_encerramento',
    titulo: 'Encerrar inventário e propor ajustes',
    resumo:
      'Compara o contado com o registrado. Cada diferença vira uma proposta de ajuste, perda ou descarte para você decidir; o estoque só muda depois da sua aprovação.',
    exige: ['estoque:ler'],
    campos: [],
    montar: () => ({ tipo: 'inventario_encerramento' }),
  },
  {
    id: 'resposta_rapida',
    titulo: 'Criar, alterar ou desativar resposta rápida',
    resumo:
      'Deixe o modelo em branco para criar. Ao alterar, preencha só o que quer mudar. Variáveis autorizadas: {{nome_cliente}}, {{nome_empresa}}, {{produto}}, {{data_entrega}} e {{horario_atendimento}}. Nada é enviado. Vale só depois da sua aprovação na Central.',
    exige: ['clientes:ler'],
    campos: [
      {
        id: 'existente',
        rotulo: 'Modelo existente',
        tipo: 'respostaRapida',
        obrigatorio: false,
        vazioAjuda: 'Nenhum modelo cadastrado. Preencha título e texto para criar.',
      },
      {
        id: 'titulo',
        rotulo: 'Título do modelo',
        tipo: 'texto',
        obrigatorio: false,
        obrigatorioSem: 'existente',
        minimo: 1,
        maximo: 100,
      },
      {
        id: 'texto',
        rotulo: 'Texto da mensagem',
        tipo: 'textoLongo',
        obrigatorio: false,
        obrigatorioSem: 'existente',
        minimo: 1,
        maximo: 2000,
      },
      {
        id: 'canal',
        rotulo: 'Canal',
        tipo: 'selecao',
        obrigatorio: false,
        opcoes: [
          { valor: 'whatsapp', rotulo: 'WhatsApp' },
          { valor: 'instagram', rotulo: 'Instagram' },
          { valor: 'email', rotulo: 'E-mail' },
        ],
      },
      {
        id: 'situacao',
        rotulo: 'Situação do modelo',
        tipo: 'selecao',
        obrigatorio: false,
        opcoes: [
          { valor: 'ativa', rotulo: 'Ativar' },
          { valor: 'inativa', rotulo: 'Desativar' },
        ],
      },
    ],
    montar: (v) => ({
      tipo: 'resposta_rapida',
      ...comAlvo('resposta_id', v.existente),
      ...(opc(v.titulo) ? { titulo: opc(v.titulo) } : {}),
      ...(opc(v.texto) ? { texto: opc(v.texto) } : {}),
      ...(opc(v.canal) ? { canal: opc(v.canal) } : {}),
      ...(v.situacao === 'ativa' || v.situacao === 'inativa'
        ? { ativa: v.situacao === 'ativa' }
        : {}),
    }),
    validar: (v) => {
      if (vazio(v.existente)) return {};
      const alvo = dividir(v.existente);
      if (!alvo || !Number.isSafeInteger(alvo.versao) || alvo.versao < 1)
        return { existente: 'Selecione novamente um modelo da lista.' };
      if ([v.titulo, v.texto, v.canal, v.situacao].every(vazio))
        return { existente: 'Informe ao menos uma alteração no modelo.' };
      return {};
    },
  },
  {
    id: 'cliente',
    titulo: 'Cadastrar ou alterar cliente',
    resumo:
      'Cadastro manual de cliente (canal só registrado, nada é enviado). Passa pela Central de Aprovações.',
    exige: ['clientes:ler'],
    campos: [
      {
        id: 'existente',
        rotulo: 'Cliente a alterar (deixe em branco para cadastrar novo)',
        tipo: 'cliente',
        obrigatorio: false,
      },
      { id: 'nome', rotulo: 'Nome', tipo: 'texto', obrigatorio: true, minimo: 1, maximo: 200 },
      { id: 'contato', rotulo: 'Contato', tipo: 'texto', obrigatorio: false, maximo: 200 },
      {
        id: 'canal',
        rotulo: 'Canal preferido',
        tipo: 'selecao',
        obrigatorio: false,
        opcoes: CANAIS,
      },
      { id: 'obs', rotulo: 'Observações', tipo: 'textoLongo', obrigatorio: false, maximo: 1000 },
      {
        id: 'ativo',
        rotulo: 'Cliente ativo?',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'sim', rotulo: 'Sim' },
          { valor: 'nao', rotulo: 'Não' },
        ],
      },
    ],
    montar: (v) => ({
      tipo: 'cliente',
      ...comAlvo('cliente_id', v.existente),
      cliente_nome: v.nome?.trim(),
      ...(opc(v.contato) ? { cliente_contato: opc(v.contato) } : {}),
      ...(opc(v.canal) ? { canal: opc(v.canal) } : {}),
      ...(opc(v.obs) ? { cliente_observacoes: opc(v.obs) } : {}),
      ativo: v.ativo !== 'nao',
    }),
  },
  {
    id: 'atendimento',
    titulo: 'Registrar atendimento',
    resumo:
      'Registro manual de um atendimento (por qualquer canal). O rascunho de mensagem fica guardado e NÃO é enviado.',
    exige: ['clientes:ler'],
    campos: [
      { id: 'cliente', rotulo: 'Cliente', tipo: 'cliente', obrigatorio: true },
      { id: 'canal', rotulo: 'Canal', tipo: 'selecao', obrigatorio: true, opcoes: CANAIS },
      { id: 'data', rotulo: 'Data', tipo: 'data', obrigatorio: true, padrao: 'hoje' },
      {
        id: 'obs',
        rotulo: 'O que foi tratado',
        tipo: 'textoLongo',
        obrigatorio: true,
        minimo: 1,
        maximo: 2000,
      },
      {
        id: 'rascunho',
        rotulo: 'Rascunho de mensagem (opcional)',
        tipo: 'textoLongo',
        obrigatorio: false,
        maximo: 2000,
      },
      {
        id: 'status',
        rotulo: 'Situação',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'aberto', rotulo: 'Em aberto' },
          { valor: 'resolvido', rotulo: 'Resolvido' },
        ],
      },
    ],
    montar: (v) => ({
      tipo: 'atendimento',
      cliente_id: dividir(v.cliente)?.id,
      canal: v.canal,
      data: v.data,
      observacoes: v.obs?.trim(),
      ...(opc(v.rascunho) ? { cliente_mensagem_rascunho: opc(v.rascunho) } : {}),
      status: v.status,
    }),
  },
  {
    id: 'producao_planejada',
    titulo: 'Planejar produção',
    resumo:
      'Planeja quantas unidades de uma receita produzir e quando. O plano não baixa estoque: só a produção realizada (com consumo real) altera o estoque.',
    exige: ['producao:ler'],
    campos: [
      {
        id: 'receita_id',
        rotulo: 'Receita',
        tipo: 'receita',
        obrigatorio: true,
        vazioAjuda: 'Nenhuma receita cadastrada. Cadastre antes em "Nova receita".',
      },
      {
        id: 'unidades',
        rotulo: 'Unidades a produzir',
        tipo: 'inteiro',
        obrigatorio: true,
        minimo: 1,
      },
      { id: 'data', rotulo: 'Data prevista', tipo: 'data', obrigatorio: true },
    ],
    montar: (v) => ({
      tipo: 'producao_planejada',
      receita_id: v.receita_id,
      unidades: inteiroDe(v.unidades),
      data: v.data,
    }),
  },
  {
    id: 'estoque_inicial',
    titulo: 'Inventário inicial de estoque',
    resumo:
      'Registra o que existe em estoque agora (contagem inicial), com a evidência de como foi contado. Entra no estoque só depois da sua aprovação.',
    exige: ['estoque:ler', 'memoria:ler'],
    campos: [
      {
        id: 'evidencia',
        rotulo: 'Como foi contado (evidência)',
        tipo: 'textoLongo',
        obrigatorio: true,
        minimo: 3,
        maximo: 2000,
      },
      {
        id: 'itens',
        rotulo: 'Itens contados',
        tipo: 'itens',
        obrigatorio: true,
        minimoLinhas: 1,
        maximoLinhas: 200,
        colunas: [
          {
            id: 'insumo_id',
            rotulo: 'Insumo',
            tipo: 'insumo',
            obrigatorio: true,
            vazioAjuda: 'Nenhum insumo cadastrado. Insumos nascem ao cadastrar uma receita.',
          },
          { id: 'quantidade', rotulo: 'Quantidade contada', tipo: 'decimal', obrigatorio: true },
          {
            id: 'unidade',
            rotulo: 'Unidade',
            tipo: 'selecao',
            obrigatorio: true,
            opcoes: UNIDADES,
          },
          { id: 'validade', rotulo: 'Validade', tipo: 'data', obrigatorio: false },
          {
            id: 'conservacao',
            rotulo: 'Conservação adequada?',
            tipo: 'selecao',
            obrigatorio: false,
            opcoes: SIM_NAO,
          },
        ],
      },
    ],
    montar: (v, c) => ({
      tipo: 'estoque_inicial',
      evidencia: v.evidencia?.trim(),
      itens: linhasDe(v.itens).map((l) => ({
        insumo: c.nome('insumo', l.insumo_id ?? ''),
        insumo_id: l.insumo_id,
        quantidade: l.quantidade?.trim(),
        unidade: l.unidade,
        ...(opc(l.validade) ? { validade: opc(l.validade) } : {}),
        ...simNao('conservacao_adequada', l.conservacao),
      })),
    }),
  },
  {
    id: 'saldo_inicial',
    titulo: 'Saldo inicial de uma conta',
    resumo:
      'Informa quanto havia na conta numa data (fim do dia). É a base da conciliação; só movimentos depois dessa data são somados. Exige evidência.',
    exige: ['financeiro:ler'],
    campos: [
      {
        id: 'conta_id',
        rotulo: 'Conta',
        tipo: 'conta',
        obrigatorio: true,
        vazioAjuda: 'Nenhuma conta cadastrada. Cadastre antes em "Nova conta da empresa".',
      },
      {
        id: 'data_referencia',
        rotulo: 'Data de referência',
        tipo: 'data',
        obrigatorio: true,
        padrao: 'hoje',
      },
      { id: 'valor', rotulo: 'Saldo nessa data (R$)', tipo: 'dinheiro', obrigatorio: true },
      {
        id: 'evidencia',
        rotulo: 'Evidência (extrato, contagem do caixa...)',
        tipo: 'textoLongo',
        obrigatorio: true,
        minimo: 3,
        maximo: 2000,
      },
    ],
    montar: (v) => ({
      tipo: 'saldo_inicial',
      conta_id: v.conta_id,
      data_referencia: v.data_referencia,
      valor_centavos: centavosDeReais(v.valor),
      evidencia: v.evidencia?.trim(),
    }),
  },
  {
    id: 'titulo',
    titulo: 'Conta a pagar ou a receber',
    resumo:
      'Registra uma obrigação ou um valor a receber, com as parcelas e vencimentos. A baixa (pagamento ou recebimento) é outro registro, com evidência.',
    exige: ['financeiro:ler'],
    campos: [
      {
        id: 'natureza',
        rotulo: 'Natureza',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'pagar', rotulo: 'A pagar' },
          { valor: 'receber', rotulo: 'A receber' },
        ],
      },
      {
        id: 'descricao',
        rotulo: 'Descrição',
        tipo: 'texto',
        obrigatorio: true,
        minimo: 3,
        maximo: 500,
      },
      { id: 'categoria', rotulo: 'Categoria', tipo: 'texto', obrigatorio: false, maximo: 100 },
      {
        id: 'contraparte',
        rotulo: 'Quem paga ou recebe',
        tipo: 'texto',
        obrigatorio: false,
        maximo: 200,
      },
      {
        id: 'competencia',
        rotulo: 'Data de competência',
        tipo: 'data',
        obrigatorio: true,
        padrao: 'hoje',
      },
      {
        id: 'parcelas',
        rotulo: 'Parcelas',
        tipo: 'itens',
        obrigatorio: true,
        minimoLinhas: 1,
        maximoLinhas: 60,
        colunas: [
          { id: 'vencimento', rotulo: 'Vencimento', tipo: 'data', obrigatorio: true },
          { id: 'valor', rotulo: 'Valor (R$)', tipo: 'dinheiro', obrigatorio: true },
        ],
      },
    ],
    montar: (v) => ({
      tipo: 'titulo',
      natureza: v.natureza,
      descricao: v.descricao?.trim(),
      ...(opc(v.categoria) ? { categoria: opc(v.categoria) } : {}),
      ...(opc(v.contraparte) ? { contraparte: opc(v.contraparte) } : {}),
      competencia: v.competencia,
      parcelas: linhasDe(v.parcelas).map((l) => ({
        vencimento: l.vencimento,
        valor_centavos: centavosDeReais(l.valor),
      })),
    }),
  },
  {
    id: 'transferencia',
    titulo: 'Transferência entre contas',
    resumo:
      'Registra dinheiro que saiu de uma conta e entrou em outra (não é receita nem despesa). Exige evidência.',
    exige: ['financeiro:ler'],
    campos: [
      { id: 'origem', rotulo: 'Conta de origem', tipo: 'conta', obrigatorio: true },
      { id: 'destino', rotulo: 'Conta de destino', tipo: 'conta', obrigatorio: true },
      { id: 'data', rotulo: 'Data', tipo: 'data', obrigatorio: true, padrao: 'hoje' },
      { id: 'valor', rotulo: 'Valor (R$)', tipo: 'dinheiro', obrigatorio: true },
      {
        id: 'evidencia',
        rotulo: 'Evidência',
        tipo: 'textoLongo',
        obrigatorio: true,
        minimo: 3,
        maximo: 2000,
      },
    ],
    montar: (v) => ({
      tipo: 'transferencia',
      conta_origem_id: v.origem,
      conta_destino_id: v.destino,
      data: v.data,
      valor_centavos: centavosDeReais(v.valor),
      evidencia: v.evidencia?.trim(),
    }),
  },
  {
    id: 'conciliacao',
    titulo: 'Conciliar movimento com parcela',
    resumo:
      'Liga um movimento de caixa a uma parcela de título (pagamento ou recebimento). Use o botão "Conciliar" na tela do título: ele já traz a parcela. O servidor confere os valores.',
    exige: ['financeiro:ler'],
    campos: [
      {
        id: 'parcela_id',
        rotulo: 'Código da parcela (vem do botão Conciliar)',
        tipo: 'texto',
        obrigatorio: true,
        minimo: 8,
        maximo: 64,
      },
      {
        id: 'movimento_id',
        rotulo: 'Movimento de caixa',
        tipo: 'movimento',
        obrigatorio: true,
        vazioAjuda: 'Nenhum movimento de caixa registrado ainda.',
      },
      { id: 'valor', rotulo: 'Valor alocado (R$)', tipo: 'dinheiro', obrigatorio: true },
    ],
    montar: (v) => ({
      tipo: 'conciliacao',
      movimento_id: v.movimento_id,
      alocar: [{ parcela_id: v.parcela_id?.trim(), valor_centavos: centavosDeReais(v.valor) }],
    }),
  },
  {
    id: 'preco_produto',
    titulo: 'Propor novo preço de venda',
    resumo:
      'Propõe o preço de venda de um produto do cardápio. A mudança de preço exige a sua decisão individual na Central; custo e margem são recalculados pelo servidor.',
    exige: ['financeiro:ler'],
    campos: [
      {
        id: 'produto_id',
        rotulo: 'Produto',
        tipo: 'produto',
        obrigatorio: true,
        vazioAjuda: 'Nenhum produto no cardápio. Cadastre antes em "Nova receita".',
      },
      { id: 'preco', rotulo: 'Novo preço de venda (R$)', tipo: 'dinheiro', obrigatorio: true },
    ],
    montar: (v, c) => ({
      tipo: 'preco_produto',
      produto: c.nome('produto', v.produto_id ?? ''),
      preco_venda_centavos: centavosDeReais(v.preco),
    }),
  },
  {
    id: 'social_conta',
    titulo: 'Cadastrar conta de rede social (simulada)',
    resumo:
      'Registra uma conta de Instagram, Facebook ou WhatsApp Business no modo SIMULADO. Nenhuma conta real é conectada e nada é publicado fora do sistema. Vale só depois da sua aprovação.',
    exige: ['conteudo:ler'],
    campos: [
      {
        id: 'plataforma',
        rotulo: 'Rede',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'instagram', rotulo: 'Instagram' },
          { valor: 'facebook', rotulo: 'Facebook' },
          { valor: 'whatsapp', rotulo: 'WhatsApp Business' },
        ],
      },
      { id: 'nome', rotulo: 'Nome da conta', tipo: 'texto', obrigatorio: true },
    ],
    montar: (v) => ({ tipo: 'social', acao: 'conta', plataforma: v.plataforma, nome: v.nome }),
  },
  {
    id: 'social_agendar',
    titulo: 'Agendar publicação de conteúdo aprovado',
    resumo:
      'Aprovar esta proposta aprova a versão EXATA: legenda do conteúdo, mídia, conta, rede e horário. Se qualquer um mudar, é preciso uma nova proposta. A publicação automática segue desativada: hoje só roda no modo simulado.',
    exige: ['conteudo:ler'],
    campos: [
      { id: 'conteudo', rotulo: 'Conteúdo (com legenda)', tipo: 'conteudoItem', obrigatorio: true },
      { id: 'conta', rotulo: 'Conta', tipo: 'contaSocial', obrigatorio: true },
      {
        id: 'formato',
        rotulo: 'Formato',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'imagem', rotulo: 'Imagem' },
          { valor: 'carrossel', rotulo: 'Carrossel (2 a 10 imagens, só Instagram)' },
          { valor: 'reels', rotulo: 'Reels (um vídeo)' },
          { valor: 'story', rotulo: 'Story (imagem ou vídeo)' },
          { valor: 'video', rotulo: 'Vídeo' },
        ],
      },
      {
        id: 'midias',
        rotulo: 'Mídias aprovadas, na ordem de publicação',
        tipo: 'itens',
        obrigatorio: false,
        minimoLinhas: 0,
        maximoLinhas: 10,
        colunas: [
          { id: 'material', rotulo: 'Mídia (ativo aprovado)', tipo: 'material', obrigatorio: true },
        ],
      },
      { id: 'data', rotulo: 'Data', tipo: 'data', obrigatorio: true },
      {
        id: 'hora',
        rotulo: 'Hora (HH:MM)',
        tipo: 'texto',
        obrigatorio: true,
        ajuda: 'No horário da empresa. Ex.: 10:30',
      },
    ],
    montar: (v) => ({
      tipo: 'social',
      acao: 'agendar',
      conteudo_id: dividir(v.conteudo)?.id,
      conta_id: v.conta,
      formato: v.formato,
      ...(linhasDe(v.midias).length
        ? { materiais_ids: linhasDe(v.midias).map((l) => dividir(l.material)?.id) }
        : {}),
      data: v.data,
      hora: v.hora,
    }),
  },
  {
    id: 'social_cancelar',
    titulo: 'Cancelar publicação agendada',
    resumo: 'Só vale para publicação que ainda está agendada.',
    exige: ['conteudo:ler'],
    campos: [
      { id: 'publicacao', rotulo: 'Publicação', tipo: 'publicacaoSocial', obrigatorio: true },
      { id: 'motivo', rotulo: 'Motivo', tipo: 'texto', obrigatorio: true },
    ],
    montar: (v) => ({
      tipo: 'social',
      acao: 'cancelar',
      publicacao_id: v.publicacao,
      motivo: v.motivo,
    }),
  },
  {
    id: 'social_resolver',
    titulo: 'Resolver publicação de resultado incerto',
    resumo:
      'Quando a rede não confirmou se a publicação saiu, confira na própria rede e diga o que viu. O sistema nunca publica de novo por conta própria.',
    exige: ['conteudo:ler'],
    campos: [
      { id: 'publicacao', rotulo: 'Publicação', tipo: 'publicacaoSocial', obrigatorio: true },
      {
        id: 'resultado',
        rotulo: 'O que você viu na rede',
        tipo: 'selecao',
        obrigatorio: true,
        opcoes: [
          { valor: 'publicada', rotulo: 'A publicação está no ar' },
          { valor: 'nao_publicada', rotulo: 'A publicação não saiu' },
        ],
      },
      { id: 'motivo', rotulo: 'Observação', tipo: 'texto', obrigatorio: true },
    ],
    montar: (v) => ({
      tipo: 'social',
      acao: 'resolver',
      publicacao_id: v.publicacao,
      resultado: v.resultado,
      motivo: v.motivo,
    }),
  },
  {
    id: 'receita_composicao',
    titulo: 'Receita composta (usar massa, recheio, cobertura…)',
    resumo:
      'Diz quais outras receitas (preparos-base) entram nesta receita e quantas unidades rendidas de cada. O custo delas passa a compor o custo desta receita, calculado pelo servidor; o preço de venda não muda. Troca a composição inteira e só vale depois da sua aprovação.',
    exige: ['receitas:ler'],
    campos: [
      {
        id: 'receita_id',
        rotulo: 'Receita que vai usar os preparos',
        tipo: 'receita',
        obrigatorio: true,
        vazioAjuda: 'Nenhuma receita cadastrada.',
      },
      {
        id: 'componentes',
        rotulo: 'Preparos usados (deixe vazio para remover todos)',
        tipo: 'itens',
        obrigatorio: false,
        maximoLinhas: 20,
        colunas: [
          { id: 'sub', rotulo: 'Preparo (receita)', tipo: 'receita', obrigatorio: true },
          {
            id: 'unidades',
            rotulo: 'Unidades rendidas usadas',
            tipo: 'decimal',
            obrigatorio: true,
            ajuda: 'Ex.: 2 (duas unidades rendidas da receita-base) ou 0,5.',
          },
        ],
      },
    ],
    montar: (v) => ({
      tipo: 'receita_composicao',
      receita_id: v.receita_id,
      componentes: linhasDe(v.componentes).map((l) => ({
        sub_receita_id: l.sub,
        quantidade_milesimos: milesimosDe(l.unidades),
      })),
    }),
  },
  {
    id: 'parametros',
    titulo: 'Parâmetros de custo e lucro',
    resumo:
      'Define valor da hora, taxas, imposto, despesas fixas e o limite do alerta de aumento de custo. Preencha só o que você sabe: o que ficar em branco continua "sem informação" (nunca vira zero). Vale só depois da sua aprovação.',
    exige: ['financeiro:ler'],
    campos: [
      {
        id: 'valor_hora',
        rotulo: 'Valor da sua hora de trabalho (R$)',
        tipo: 'dinheiro',
        obrigatorio: false,
      },
      {
        id: 'taxa_pb',
        rotulo: 'Taxa de pagamento (pontos-base)',
        tipo: 'inteiro',
        obrigatorio: false,
        ajuda: '100 pontos-base = 1%. Exemplo: 399 = 3,99%.',
      },
      { id: 'tarifa', rotulo: 'Tarifa fixa por venda (R$)', tipo: 'dinheiro', obrigatorio: false },
      {
        id: 'imposto_pb',
        rotulo: 'Imposto sobre a venda (pontos-base)',
        tipo: 'inteiro',
        obrigatorio: false,
        ajuda: '100 pontos-base = 1%. Em branco = desconhecido.',
      },
      {
        id: 'criterio_rateio',
        rotulo: 'Como dividir as despesas fixas',
        tipo: 'selecao',
        obrigatorio: false,
        opcoes: [
          { valor: 'por_unidade', rotulo: 'Por unidade produzida no mês' },
          { valor: 'por_hora', rotulo: 'Por hora de trabalho no mês' },
          { valor: 'percentual_receita', rotulo: 'Em percentual da receita' },
        ],
      },
      {
        id: 'unidades_mes',
        rotulo: 'Unidades produzidas por mês',
        tipo: 'inteiro',
        obrigatorio: false,
      },
      { id: 'horas_mes', rotulo: 'Horas trabalhadas por mês', tipo: 'inteiro', obrigatorio: false },
      {
        id: 'limite_alerta_pb',
        rotulo: 'Alertar quando o custo de reposição subir (pontos-base)',
        tipo: 'inteiro',
        obrigatorio: false,
        ajuda: 'Padrão inicial: 500 (= 5%).',
      },
      {
        id: 'despesas',
        rotulo: 'Despesas fixas mensais',
        tipo: 'itens',
        obrigatorio: false,
        maximoLinhas: 50,
        colunas: [
          { id: 'nome', rotulo: 'Despesa', tipo: 'texto', obrigatorio: true, maximo: 120 },
          { id: 'valor', rotulo: 'Valor por mês (R$)', tipo: 'dinheiro', obrigatorio: true },
          {
            id: 'criterio',
            rotulo: 'Como dividir esta despesa',
            tipo: 'selecao',
            obrigatorio: false,
            ajuda:
              'Cada despesa usa um só critério (nunca é contada duas vezes). Em branco: usa o critério geral acima.',
            opcoes: [
              { valor: 'por_unidade', rotulo: 'Por unidade produzida no mês' },
              { valor: 'por_hora', rotulo: 'Por hora de trabalho no mês' },
              { valor: 'percentual_receita', rotulo: 'Em percentual da receita' },
            ],
          },
          {
            id: 'ja_contada',
            rotulo: 'Já está no custo do produto?',
            tipo: 'selecao',
            obrigatorio: false,
            opcoes: SIM_NAO,
            ajuda: 'Se sim, não será somada de novo (evita contar duas vezes).',
          },
        ],
      },
    ],
    montar: (v) => {
      const despesas = linhasDe(v.despesas).map((l, i) => ({
        id: `despesa-${i + 1}`,
        nome: l.nome?.trim(),
        valor_mensal_centavos: centavosDeReais(l.valor),
        ...(opc(l.criterio) ? { criterio_rateio: opc(l.criterio) } : {}),
        ...(l.ja_contada === 'sim' ? { ja_contada_no_custo: true } : {}),
      }));
      return {
        tipo: 'parametros',
        ...(opc(v.valor_hora) ? { valor_hora_centavos: centavosDeReais(v.valor_hora) } : {}),
        ...(opc(v.taxa_pb) ? { taxa_percentual_pb: inteiroDe(v.taxa_pb) } : {}),
        ...(opc(v.tarifa) ? { tarifa_fixa_centavos: centavosDeReais(v.tarifa) } : {}),
        ...(opc(v.imposto_pb) ? { imposto_pb: inteiroDe(v.imposto_pb) } : {}),
        ...(opc(v.criterio_rateio) ? { criterio_rateio: opc(v.criterio_rateio) } : {}),
        ...(opc(v.unidades_mes) ? { unidades_mes: inteiroDe(v.unidades_mes) } : {}),
        ...(opc(v.horas_mes) ? { horas_mes: inteiroDe(v.horas_mes) } : {}),
        ...(opc(v.limite_alerta_pb) ? { limite_alerta_pb: inteiroDe(v.limite_alerta_pb) } : {}),
        ...(despesas.length > 0 ? { despesas_fixas: despesas } : {}),
      };
    },
  },
];

export const formularioPorId = (id: string): FormularioDef | undefined =>
  FORMULARIOS.find((f) => f.id === id);

/** Formulários que o perfil pode ver: `entradas:criar` + as permissões do formulário (Política A). */
export function formulariosDisponiveis(s: Sessao): FormularioDef[] {
  if (!pode(s, 'entradas:criar')) return [];
  return FORMULARIOS.filter((f) => f.exige.every((p) => pode(s, p)));
}

/**
 * Tipos de entrada que NÃO têm formulário nesta fase. Seguem bloqueados (nada é simulado): a
 * semântica de cada um (valores calculados, dependências, identidade, múltiplos itens) ainda não
 * foi desenhada para formulário.
 */
export const TIPOS_BLOQUEADOS: readonly { tipo: string; motivo: string }[] = [
  { tipo: 'texto livre / voz / foto', motivo: 'Depende de IA real, que segue bloqueada.' },
  {
    tipo: 'preço de insumo',
    motivo:
      'Envolve valores que o servidor recalcula (ficha técnica, margem); o formulário exige desenho próprio. Preço de venda de produto: formulário "Propor novo preço de venda".',
  },
  {
    tipo: 'reserva de estoque',
    motivo: 'Tem vários lotes e conferências de identidade; o formulário exige desenho próprio.',
  },
  {
    tipo: 'venda de balcão, devolução, cancelamento de pedido',
    motivo: 'Dependem de saldos de entrega e de regras de devolução ainda sem formulário.',
  },
  {
    tipo: 'pagamento, transferência, conciliação, títulos, fechamento',
    motivo: 'Dependem de alocações financeiras e de Q7; fora desta fase.',
  },
  {
    tipo: 'anexos e conversas',
    motivo:
      'Anexos (D7) negados a todos; conversas dependem da trilha de leitura (D6/N3/C7) e da fase 03E.',
  },
];

// ---------------- correção de proposta ----------------

export interface CorrecaoDef {
  formulario: string;
  /** Valores iniciais a partir do que a proposta mostra (`depois`). Só dados, nenhum cálculo. */
  inicial: (p: PropostaCompleta) => Record<string, string>;
  /** Campos que a correção NÃO deixa mudar (identidade do que é corrigido). */
  travados: readonly string[];
}

const dep = (p: PropostaCompleta): Record<string, unknown> =>
  typeof p.depois === 'object' && p.depois !== null && !Array.isArray(p.depois)
    ? (p.depois as Record<string, unknown>)
    : {};
const t = (x: unknown): string => (typeof x === 'string' ? x : '');

/**
 * Tipos de proposta com formulário de correção (semântica definida: o servidor invalida as
 * propostas abertas do grupo, reprocessa a entrada corrigida e exige NOVA decisão humana).
 * Os demais ficam bloqueados (ver `TIPOS_BLOQUEADOS`).
 */
export const CORRECAO_POR_ACAO: Readonly<Record<string, CorrecaoDef>> = {
  'compromisso.registrar': {
    formulario: 'compromisso',
    inicial: (p) => ({
      tipo_compromisso: t(dep(p).tipo),
      descricao: t(dep(p).descricao),
      prazo: t(dep(p).prazo),
    }),
    travados: [],
  },
  'compromisso.concluido': {
    formulario: 'compromisso_conclusao',
    inicial: (p) => ({ compromisso_id: p.objetoId, evidencia: t(dep(p).evidencia) }),
    travados: ['compromisso_id'],
  },
  'compromisso.cancelado': {
    formulario: 'compromisso_cancelamento',
    inicial: (p) => ({ compromisso_id: p.objetoId, motivo: t(dep(p).motivo) }),
    travados: ['compromisso_id'],
  },
};

const ESTADOS_ABERTOS = new Set(['pendente', 'em_revisao', 'adiada']);
/** Propostas do grupo que o servidor invalida numa correção (as abertas, com a versão atual). */
export const propostaAberta = (p: PropostaCompleta): boolean =>
  ESTADOS_ABERTOS.has(p.estadoDecisao) ||
  (p.estadoDecisao === 'aprovada' && p.estadoExecucao === 'nao_iniciada');

/** Validação de UM valor (campo simples). Só o que evita um envio que o servidor recusaria. */
export function validarValor(c: CampoDef, val: string): string | undefined {
  if (vazio(val)) return c.obrigatorio ? 'Preencha este campo.' : undefined;
  const t = val.trim();
  const n = t.length;
  if (c.minimo !== undefined && n < c.minimo) return `Use ao menos ${c.minimo} caractere(s).`;
  if (c.maximo !== undefined && n > c.maximo && c.tipo !== 'data')
    return `No máximo ${c.maximo} caracteres.`;
  if (c.tipo === 'decimal' && !/^\d+(?:[.,]\d+)?$/.test(t))
    return 'Informe um número positivo (ex.: 2,5).';
  if (c.tipo === 'inteiro' && !/^\d{1,9}$/.test(t)) return 'Informe um número inteiro (ex.: 12).';
  if (c.tipo === 'dinheiro' && centavosDeReais(t) === null)
    return 'Informe um valor em reais (ex.: 12,50).';
  if (c.tipo === 'data' && !/^\d{4}-\d{2}-\d{2}$/.test(t)) return 'Informe uma data válida.';
  return undefined;
}

/** A obrigatoriedade condicional acompanha o rótulo e a validação do mesmo campo. */
export function campoComObrigatoriedade(c: CampoDef, v: Valores): CampoDef {
  return c.obrigatorioSem && vazio(v[c.obrigatorioSem]) ? { ...c, obrigatorio: true } : c;
}

/**
 * Validação de preenchimento. Erros de linhas de `itens` ficam em `campo.<linha>.<coluna>`; o erro
 * do próprio grupo (ex.: nenhuma linha) fica em `campo`.
 */
export function validarCampos(f: FormularioDef, v: Valores): Record<string, string> {
  const erros: Record<string, string> = {};
  for (const c of f.campos) {
    if (c.tipo === 'itens') {
      const linhas = linhasDe(v[c.id]);
      const minimo = c.obrigatorio ? Math.max(1, c.minimoLinhas ?? 1) : (c.minimoLinhas ?? 0);
      if (linhas.length < minimo) erros[c.id] = 'Informe ao menos um item.';
      else if (c.maximoLinhas !== undefined && linhas.length > c.maximoLinhas)
        erros[c.id] = `No máximo ${c.maximoLinhas} itens.`;
      linhas.forEach((l, i) => {
        for (const col of c.colunas ?? []) {
          const e = validarValor(col, l[col.id] ?? '');
          if (e) erros[`${c.id}.${i}.${col.id}`] = e;
        }
      });
      if (Object.keys(erros).some((k) => k.startsWith(`${c.id}.`)) && !erros[c.id])
        erros[c.id] = 'Corrija os itens indicados.';
      continue;
    }
    const e = validarValor(campoComObrigatoriedade(c, v), v[c.id] ?? '');
    if (e) erros[c.id] = e;
  }
  return { ...f.validar?.(v), ...erros };
}
