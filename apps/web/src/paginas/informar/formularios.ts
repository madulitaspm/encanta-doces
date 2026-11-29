import type { PropostaCompleta } from '../../api/validadores';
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
  | 'data'
  | 'selecao'
  | 'lote'
  | 'compromisso';

export interface OpcaoCampo {
  valor: string;
  rotulo: string;
}

export interface CampoDef {
  id: string;
  rotulo: string;
  tipo: TipoCampo;
  obrigatorio: boolean;
  ajuda?: string;
  minimo?: number;
  maximo?: number;
  /** Opções fixas (ou, quando função, dependentes da sessão). */
  opcoes?: readonly OpcaoCampo[] | ((s: Sessao) => readonly OpcaoCampo[]);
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
  montar: (v: Valores) => Record<string, unknown>;
}

const vazio = (v: string | undefined): boolean => v === undefined || v.trim() === '';
const opc = (v: string | undefined): string | undefined => (vazio(v) ? undefined : v!.trim());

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
    tipo: 'receita, preço de insumo, preço de produto, parâmetros',
    motivo:
      'Envolvem valores que o servidor recalcula (ficha técnica, margem); o formulário exige desenho próprio.',
  },
  {
    tipo: 'compra, estoque inicial, produção realizada, reserva',
    motivo:
      'Têm vários itens, lotes e conferências de identidade; o formulário exige desenho próprio.',
  },
  {
    tipo: 'pedido, entrega, devolução, venda de balcão, cancelamento',
    motivo: 'Dependem de itens, saldos e dados de cliente protegidos (N4/N6).',
  },
  {
    tipo: 'recebimento, pagamento, transferência, conciliação, títulos, fechamento',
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

/** Validação de preenchimento (só o que evita um envio que o servidor recusaria). */
export function validarCampos(f: FormularioDef, v: Valores): Record<string, string> {
  const erros: Record<string, string> = {};
  for (const c of f.campos) {
    const val = v[c.id] ?? '';
    if (vazio(val)) {
      if (c.obrigatorio) erros[c.id] = 'Preencha este campo.';
      continue;
    }
    const n = val.trim().length;
    if (c.minimo !== undefined && n < c.minimo)
      erros[c.id] = `Use ao menos ${c.minimo} caractere(s).`;
    else if (c.maximo !== undefined && n > c.maximo)
      erros[c.id] = `No máximo ${c.maximo} caracteres.`;
    else if (c.tipo === 'decimal' && !/^\d+(?:[.,]\d+)?$/.test(val.trim()))
      erros[c.id] = 'Informe um número positivo (ex.: 2,5).';
    else if (c.tipo === 'data' && !/^\d{4}-\d{2}-\d{2}$/.test(val.trim()))
      erros[c.id] = 'Informe uma data válida.';
  }
  return erros;
}
