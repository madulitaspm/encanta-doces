import { GUARDIOES, type EscopoLeitura, type IdGuardiao } from '@encanta/guardians';
import type { Perfil } from '../auth/rbac';
import { escopoPermitidoAoPerfil } from '../protecao/escopos';

/**
 * ANX-SEG: quais trechos extraídos de um documento cada Guardião pode receber. A decisão é do
 * SERVIDOR e determinística (nada depende de o prompt "pedir" discrição):
 *
 *  1. cada trecho é classificado nos escopos de leitura EXISTENTES que o seu conteúdo revela;
 *  2. o trecho só é entregue se TODO escopo exigido estiver no escopo do Guardião E for permitido
 *     ao perfil de quem conversa (a mesma interseção C1 usada nas ferramentas de leitura);
 *  3. negação por padrão: valor em dinheiro sem rótulo claro exige os escopos de custos, vendas e
 *     financeiro ao mesmo tempo, e trecho que não revela nada reconhecível NÃO é entregue a ninguém (sem herança do trecho anterior:
 *     a herança podia liberar conteúdo sigiloso só porque vinha depois de uma receita).
 *
 * Não cria permissão nova: reaproveita `GUARDIOES[g].leitura` e `escopoPermitidoAoPerfil`.
 */

const sinal = (texto: string, re: RegExp): boolean => re.test(texto);

const DINHEIRO = /(?:r\$\s*\d|\d[\d.,]*\s*(?:reais|real)\b)/i;

/** Rótulos por escopo. Cada regex é aplicada ao texto em minúsculas, sem acentos. */
const SINAIS: ReadonlyArray<{
  escopo: EscopoLeitura;
  re: RegExp;
  tambem?: readonly EscopoLeitura[];
}> = [
  {
    escopo: 'custos',
    re: /\b(custos?|custeio|margem|markup|lucro por|cmv|mao de obra|preco de compra|valor de compra|preco de custo|custo unitario|gastos? com)\b/,
  },
  {
    escopo: 'vendas',
    re: /\b(preco de venda|valor de venda|preco sugerido|preco final|pvp|ticket medio|vendas?|vendido|faturamento por produto)\b/,
  },
  {
    escopo: 'financeiro',
    re: /\b(lucro|prejuizo|despesas?|faturamento|receita bruta|receita liquida|saldo|caixa|fluxo de caixa|imposto|tributo|das|mei|pro-?labore|salarios?|folha de pagamento|comissao|emprestimo|divida|financiamento|conta bancaria|conta corrente|agencia|banco|pix|extrato|boleto|fatura|cartao|investimento)\b/,
  },
  {
    escopo: 'clientes',
    re: /(\b(cliente|clientes|telefone|celular|whatsapp|cpf|cnpj|rg|endereco|rua|avenida|travessa|bairro|cep|aniversario|nascimento)\b|@[a-z0-9-]+\.|\(\d{2}\)\s*\d{4,5}-?\d{4}|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b)/,
  },
  {
    escopo: 'pedidos',
    re: /\b(pedidos?|encomendas?|entrega|retirada|data de entrega|sinal pago)\b/,
  },
  {
    escopo: 'compras',
    re: /\b(compras?|lista de compras|cotacao|orcamento de compra|nota fiscal|nf-?e)\b/,
  },
  { escopo: 'fornecedores', re: /\b(fornecedor(?:es)?|distribuidor|atacadista|representante)\b/ },
  {
    escopo: 'estoque',
    re: /\b(estoque|saldo em estoque|inventario|lote|validade do lote|minimo em estoque)\b/,
  },
  {
    escopo: 'receitas',
    re: /\b(receitas?|ingredientes?|modo de preparo|preparo|rendimento|rende|forno|assar|bater|misturar|massa|recheio|cobertura|ficha tecnica|gramas?|colheres?|xicaras?|ml|kg|g|farinha|acucar|ovos?|leite|manteiga|chocolate|fermento|cacau|creme|brigadeiro|bolo|torta|doce)\b/,
  },
  {
    escopo: 'campanhas',
    re: /\b(campanha|instagram|post|stories|reels|hashtag|legenda|seguidores)\b/,
  },
  { escopo: 'marca', re: /\b(logotipo|identidade visual|paleta|tom de voz|slogan)\b/ },
  // Credenciais e segredos: exigem custos, financeiro e clientes ao mesmo tempo (nenhum Guardião lê os três).
  {
    escopo: 'custos',
    re: /\b(senha|password|token|api key|chave de acesso|chave secreta|codigo de acesso|login)\b/,
    tambem: ['financeiro', 'clientes'],
  },
  { escopo: 'metas', re: /\b(meta|metas|objetivo mensal|okr)\b/ },
];

const semAcento = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Escopos exigidos para um trecho; vazio = não foi possível determinar (negar por padrão). */
export function escoposExigidos(texto: string): EscopoLeitura[] {
  const t = semAcento(texto);
  const achados = new Set<EscopoLeitura>();
  for (const { escopo, re, tambem } of SINAIS)
    if (sinal(t, re)) {
      achados.add(escopo);
      for (const x of tambem ?? []) achados.add(x);
    }
  // Dinheiro: sem um rótulo que o identifique como custo, venda ou finança, vale o mais restrito.
  if (DINHEIRO.test(t) || /\b\d+[.,]\d{2}\b(?!\s*(?:kg|g|ml|l|%|min|h|xic|colh|un))/.test(t)) {
    const temRotulo = achados.has('custos') || achados.has('vendas') || achados.has('financeiro');
    if (!temRotulo) {
      achados.add('custos');
      achados.add('vendas');
      achados.add('financeiro');
    }
  }
  // Um trecho de receita que também cita preço/custo exige os dois escopos (já cobertos acima).
  return [...achados];
}

export interface Visao {
  /** Trechos liberados (com a origem). */
  liberados: string[];
  /** Quantos foram retidos pelo servidor (o conteúdo nunca chega ao modelo). */
  retidos: number;
}

/** Os escopos exigidos estão todos no escopo do Guardião e são permitidos ao perfil? Vazio = negar. */
export function liberadoPara(
  guardiao: IdGuardiao,
  perfil: Perfil,
  exigidos: readonly EscopoLeitura[],
): boolean {
  if (exigidos.length === 0) return false;
  const dele = new Set<EscopoLeitura>(GUARDIOES[guardiao].leitura);
  return exigidos.every((e) => dele.has(e) && escopoPermitidoAoPerfil(perfil, e));
}

/** O Guardião (e o perfil de quem conversa) pode receber este trecho isolado? */
export const trechoLiberado = (guardiao: IdGuardiao, perfil: Perfil, texto: string): boolean =>
  liberadoPara(guardiao, perfil, escoposExigidos(texto));
