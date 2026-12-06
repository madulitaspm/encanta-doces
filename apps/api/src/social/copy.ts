/**
 * Copywriting estruturado (M06), DETERMINÍSTICO: um provedor simulado que monta o roteiro a partir
 * de dados informados. Não inventa preço, prazo, desconto nem fato: promoção/combo exigem o detalhe
 * informado pela proprietária. O Feiticeiro (IA) pode refinar o texto, mas o que vira conteúdo passa
 * pela Central (`propor_conteudo`).
 */
export type ObjetivoCopy = 'divulgar' | 'promocao' | 'recompra' | 'combo';
export interface PedidoCopy {
  objetivo: ObjetivoCopy;
  plataforma: 'instagram' | 'facebook' | 'whatsapp';
  produto: string | null;
  empresa: string | null;
  tom: 'carinhoso' | 'direto' | 'festivo';
  detalhe: string | null;
}
export type ResultadoCopy =
  | {
      disponivel: true;
      origem: 'modelo_simulado';
      gancho: string;
      corpo: string;
      chamada: string;
      hashtags: string[];
      legenda: string;
      limite: number;
      caracteres: number;
    }
  | { disponivel: false; faltantes: string[] };

const LIMITE = { instagram: 2200, facebook: 2200, whatsapp: 1000 } as const;
const GANCHO = {
  carinhoso: (p: string) => `Um carinho em forma de doce: ${p}.`,
  direto: (p: string) => `${p}: feito com cuidado, pronto para você.`,
  festivo: (p: string) => `Hora de comemorar com ${p}!`,
} as const;

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

export function montarCopy(p: PedidoCopy): ResultadoCopy {
  const faltantes: string[] = [];
  if (!p.produto) faltantes.push('produto (nome oficial do cardápio)');
  if ((p.objetivo === 'promocao' || p.objetivo === 'combo') && !p.detalhe)
    faltantes.push('detalhe da oferta (condição, prazo e valor informados por você)');
  if (faltantes.length) return { disponivel: false, faltantes };
  const nome = p.produto!;
  const gancho = GANCHO[p.tom](nome);
  const corpo =
    p.objetivo === 'recompra'
      ? `Já provou e gostou? ${nome} está de volta para você repetir o prazer.`
      : p.objetivo === 'divulgar'
        ? `Conheça ${nome}${p.empresa ? `, da ${p.empresa}` : ''}.${p.detalhe ? ` ${p.detalhe}` : ''}`
        : `${p.detalhe}`;
  const chamada =
    p.plataforma === 'whatsapp'
      ? 'Responda esta mensagem para fazer seu pedido.'
      : 'Chame no direct para encomendar.';
  const base = semAcento(nome)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
  const hashtags = [
    ...new Set(
      [
        base ? `#${base}` : '',
        '#docesartesanais',
        p.empresa
          ? `#${semAcento(p.empresa)
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '')}`
          : '',
      ].filter((h) => h.length > 1),
    ),
  ].slice(0, p.plataforma === 'instagram' ? 5 : 3);
  const legenda = [gancho, corpo, chamada, p.plataforma === 'whatsapp' ? '' : hashtags.join(' ')]
    .filter(Boolean)
    .join('\n\n');
  const limite = LIMITE[p.plataforma];
  if (legenda.length > limite)
    return { disponivel: false, faltantes: [`texto mais curto (limite de ${limite} caracteres)`] };
  return {
    disponivel: true,
    origem: 'modelo_simulado',
    gancho,
    corpo,
    chamada,
    hashtags,
    legenda,
    limite,
    caracteres: legenda.length,
  };
}
