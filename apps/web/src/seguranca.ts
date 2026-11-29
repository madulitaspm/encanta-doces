import type { Perfil } from './sessao/permissoes';

/**
 * Política de exibição de dados protegidos (Fases 03A–03C).
 *
 * O servidor AINDA envia campos que o perfil Produção não pode ver (cliente, contato,
 * observações, preço de venda, textos livres — regra fixa N4/N6 e controles C1–C11 pendentes). O
 * navegador descarta esses campos na validação (projeção por perfil), mas isso é REDUÇÃO DE
 * EXPOSIÇÃO, nunca proteção: os dados ainda chegam à aba de rede.
 *
 * Por isso há um portão FAIL-CLOSED: as telas que dependem dessa projeção só abrem em ambiente de
 * DADOS FICTÍCIOS (build de desenvolvimento, ou `VITE_DADOS_FICTICIOS=true` declarado de propósito).
 * Um build comum de produção — onde um dia haverá dados reais — mantém essas telas BLOQUEADAS até
 * que a regra fixa do servidor exista e tenha sido auditada (constante abaixo).
 */
export const PROTECAO_N4_NO_SERVIDOR = false;

interface AmbienteVite {
  DEV?: boolean;
  VITE_DADOS_FICTICIOS?: string;
}

export function exibicaoReduzidaPermitida(
  env: AmbienteVite = import.meta.env as AmbienteVite,
  protecaoNoServidor: boolean = PROTECAO_N4_NO_SERVIDOR,
): boolean {
  return protecaoNoServidor || env.DEV === true || env.VITE_DADOS_FICTICIOS === 'true';
}

/** Perfis que podem ver nome e contato de cliente e observações de pedidos (fixo por perfil, D3/N1/N5). */
export const PERFIS_COM_DADOS_DE_CLIENTE: readonly Perfil[] = ['proprietaria', 'atendimento'];
/** Perfis que podem ver o preço de venda vigente de produto (fixo por perfil, D5/N2). */
export const PERFIS_COM_PRECO_DE_VENDA: readonly Perfil[] = ['proprietaria'];
/** Perfis que podem ver textos livres de ocorrências, devoluções, entregas e compromissos (N6, regra temporária). */
export const PERFIS_COM_TEXTO_LIVRE: readonly Perfil[] = ['proprietaria'];

export const veDadosDeCliente = (p: Perfil): boolean => PERFIS_COM_DADOS_DE_CLIENTE.includes(p);
export const veTextoLivre = (p: Perfil): boolean => PERFIS_COM_TEXTO_LIVRE.includes(p);
export const vePrecoDeVenda = (p: Perfil): boolean => PERFIS_COM_PRECO_DE_VENDA.includes(p);
