import type { Perfil } from '../auth/rbac';

/**
 * Proteção FIXA por perfil (N4, opção A; Auditoria de segurança do servidor).
 *
 * A política depende SÓ do perfil e é independente das permissões do RBAC: acrescentar ou
 * remover uma permissão de um perfil nunca reabre um campo protegido. Perfil desconhecido →
 * tudo negado (negação por padrão). Este é o ÚNICO lugar com a lista de campos protegidos e a
 * única função de projeção (`./filtro.ts`) é usada pelo filtro global de respostas.
 *
 * Matriz V6 (D3, D5, N1–N6):
 * - `cliente`        nome, contato e observações de pedidos/clientes (D3, N1, N5)
 * - `precoDeVenda`   preço de venda vigente de produto (D5, N2)
 * - `textoLivre`     10 campos de texto livre de compromissos, ocorrências, entregas, devoluções e
 *                    cancelamentos (N6, regra temporária: só a proprietária)
 */
export interface Politica {
  readonly cliente: boolean;
  readonly precoDeVenda: boolean;
  readonly textoLivre: boolean;
}

const NEGAR_TUDO: Politica = Object.freeze({
  cliente: false,
  precoDeVenda: false,
  textoLivre: false,
});

export const POLITICA_POR_PERFIL: Readonly<Record<Perfil, Politica>> = Object.freeze({
  proprietaria: Object.freeze({ cliente: true, precoDeVenda: true, textoLivre: true }),
  atendimento: Object.freeze({ cliente: true, precoDeVenda: false, textoLivre: false }),
  producao: NEGAR_TUDO,
  marketing: NEGAR_TUDO,
});

export function politicaDoPerfil(perfil: unknown): Politica {
  return typeof perfil === 'string' &&
    Object.prototype.hasOwnProperty.call(POLITICA_POR_PERFIL, perfil)
    ? POLITICA_POR_PERFIL[perfil as Perfil]
    : NEGAR_TUDO;
}

/**
 * FUNDAMENTO de cada célula da política (A017-05). Nada aqui é regra definitiva além do que as
 * decisões aprovadas dizem; onde a decisão cala, o acesso fica RESTRITO e a lacuna é registrada.
 *
 * - Cliente (nome, contato, observações, canal): D3, N1, N5 restringem **Produção**. Atendimento
 *   é o perfil que atende o cliente (`clientes:ler`, `pedidos:ler`): mantido, sem decisão contrária.
 * - Preço de venda vigente (D5/N2): restringe Produção e, por consequência da matriz, quem não é a
 *   proprietária; Atendimento não tem `receitas:ler` (a rota nem abre).
 * - Texto livre (N6): a regra TEMPORÁRIA aprovada é **para o perfil Produção**. Para Atendimento
 *   as decisões não dizem nada (AMBIGUIDADE). Conforme a Auditoria 017, o acesso de Atendimento a
 *   esses textos fica RESTRITO até haver decisão expressa; NÃO é regra definitiva. Decisão pendente.
 * - Marketing não tem rota de dados de empresa (só a sessão).
 */
export const FUNDAMENTO_DA_POLITICA: Readonly<
  Record<Perfil, { fundamento: string; lacuna: string | null }>
> = Object.freeze({
  proprietaria: { fundamento: 'Acesso integral (D1, D6)', lacuna: null },
  atendimento: {
    fundamento: 'Cliente liberado (atende clientes); preço de venda e N6 restritos',
    lacuna:
      'N6 foi aprovada só para Produção: o acesso de Atendimento aos textos livres está restrito por precaução (ambiguidade), aguardando decisão',
  },
  producao: { fundamento: 'D3, D5, N1, N2, N4-A, N5, N6', lacuna: null },
  marketing: { fundamento: 'Sem rotas de dados da empresa', lacuna: null },
});

export const semRestricao = (p: Politica): boolean => p.cliente && p.precoDeVenda && p.textoLivre;

/**
 * Os dez campos de texto livre de N6 (tabela → colunas). Documentação e teste de inventário; a
 * remoção usa os NOMES de coluna, em qualquer profundidade (`NOMES_TEXTO_LIVRE`).
 */
export const CAMPOS_TEXTO_LIVRE_N6: Readonly<Record<string, readonly string[]>> = Object.freeze({
  compromissos: ['descricao', 'evidencia_conclusao', 'motivo_cancelamento'],
  ocorrencias_entrega: ['motivo', 'evidencia'],
  entregas: ['evidencia'],
  pedido_cancelamentos: ['motivo'],
  devolucoes: ['motivo', 'evidencia'],
  alertas_compromissos: ['detalhes'],
});

/** Nomes (normalizados) de campo de texto livre: removidos em qualquer lugar, salvo exceção operacional. */
export const NOMES_TEXTO_LIVRE: ReadonlySet<string> = new Set(
  Object.values(CAMPOS_TEXTO_LIVRE_N6)
    .flat()
    .map((n) => normalizar(n)),
);

/** Campos de cliente (D3/N1/N5): nome, contato, observações e qualquer chave que comece por "cliente". */
export const CAMPOS_CLIENTE = ['cliente_nome', 'cliente_contato', 'observacoes'] as const;
const NOMES_CLIENTE_EXATOS: ReadonlySet<string> = new Set([
  ...CAMPOS_CLIENTE.map((n) => normalizar(n)),
  'observacao',
  'canal',
  'contato',
  'telefone',
  'celular',
  'whatsapp',
  'email',
]);

/** Preço de venda vigente (D5/N2). */
export const CAMPOS_PRECO_DE_VENDA = ['preco_vigente_centavos'] as const;

/** Normaliza uma chave: sem acento, minúscula, só letras e dígitos (cobre snake_case, camelCase e kebab-case). */
export function normalizar(chave: string): string {
  return chave
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export const ehCampoDeCliente = (chave: string): boolean => {
  const n = normalizar(chave);
  return n.startsWith('cliente') || NOMES_CLIENTE_EXATOS.has(n);
};

export const ehCampoDePrecoDeVenda = (chave: string): boolean => {
  const n = normalizar(chave);
  return n.startsWith('precovigente') || n.startsWith('precovenda') || n.startsWith('precodevenda');
};

export const ehCampoDeTextoLivre = (chave: string): boolean =>
  NOMES_TEXTO_LIVRE.has(normalizar(chave));
