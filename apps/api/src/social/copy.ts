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

// ---------- F01: Estúdio de Copywriting (formatos × estruturas), ainda determinístico ----------
export type FormatoCopy =
  | 'legenda'
  | 'reels'
  | 'stories'
  | 'carrossel'
  | 'venda'
  | 'whatsapp'
  | 'objecao';
export type EstruturaCopy = 'livre' | 'aida' | 'pas' | 'bab' | 'fab';
export interface PedidoEstudio extends PedidoCopy {
  formato: FormatoCopy;
  estrutura: EstruturaCopy;
  publico: string | null;
  campanha: string | null;
  /** Preço vigente (centavos) lido do sistema; só aparece se a proprietária pediu para incluir. */
  precoCentavos: number | null;
  objecao: string | null;
}
export interface ParteCopy {
  rotulo: string;
  texto: string;
}
export type ResultadoEstudio =
  | {
      disponivel: true;
      origem: 'modelo_simulado';
      formato: FormatoCopy;
      estrutura: EstruturaCopy;
      partes: ParteCopy[];
      texto: string;
      limite: number;
      caracteres: number;
      hashtags: string[];
      dados_usados: string[];
    }
  | { disponivel: false; faltantes: string[] };

const reais = (c: number) => `R$ ${(c / 100).toFixed(2).replace('.', ',')}`;

/** Partes da estrutura escolhida. Só usa o que foi informado; FAB e ofertas exigem o detalhe informado. */
function partesDaEstrutura(
  p: PedidoEstudio,
  nome: string,
  gancho: string,
  chamada: string,
): ParteCopy[] {
  const quem = p.publico ? ` para ${p.publico}` : '';
  const det = p.detalhe ?? '';
  const preco = p.precoCentavos !== null ? ` Valor: ${reais(p.precoCentavos)}.` : '';
  switch (p.estrutura) {
    case 'aida':
      return [
        { rotulo: 'Atenção', texto: gancho },
        { rotulo: 'Interesse', texto: `Conheça ${nome}${quem}.${det ? ` ${det}` : ''}` },
        { rotulo: 'Desejo', texto: `Imagine ${nome} na sua mesa, feito com cuidado.${preco}` },
        { rotulo: 'Ação', texto: chamada },
      ];
    case 'pas':
      return [
        { rotulo: 'Problema', texto: `Falta um doce especial${quem}?` },
        { rotulo: 'Agitação', texto: 'Escolher na pressa quase nunca encanta.' },
        { rotulo: 'Solução', texto: `${nome}.${det ? ` ${det}` : ''}${preco}` },
        { rotulo: 'Ação', texto: chamada },
      ];
    case 'bab':
      return [
        { rotulo: 'Antes', texto: `Sem um doce pensado${quem}, o momento passa batido.` },
        { rotulo: 'Depois', texto: `Com ${nome}, o momento vira lembrança.` },
        { rotulo: 'Ponte', texto: `${det || 'Faça a sua encomenda.'}${preco}` },
        { rotulo: 'Ação', texto: chamada },
      ];
    case 'fab':
      return [
        { rotulo: 'Característica', texto: det },
        { rotulo: 'Vantagem', texto: `Por isso ${nome} é uma boa escolha${quem}.` },
        { rotulo: 'Benefício', texto: `Você serve algo feito com cuidado.${preco}` },
        { rotulo: 'Ação', texto: chamada },
      ];
    default:
      return [
        { rotulo: 'Gancho', texto: gancho },
        { rotulo: 'Corpo', texto: `${det || `Conheça ${nome}${quem}.`}${preco}` },
        { rotulo: 'Chamada', texto: chamada },
      ];
  }
}

export function montarEstudio(p: PedidoEstudio): ResultadoEstudio {
  const faltantes: string[] = [];
  if (!p.produto) faltantes.push('produto (nome oficial do cardápio)');
  const exigeDetalhe =
    p.objetivo === 'promocao' ||
    p.objetivo === 'combo' ||
    p.estrutura === 'fab' ||
    p.formato === 'venda' ||
    p.formato === 'objecao';
  if (exigeDetalhe && !p.detalhe)
    faltantes.push('detalhe informado por você (característica, condição, prazo ou valor)');
  if (p.formato === 'objecao' && !p.objecao)
    faltantes.push('a objeção do cliente, nas palavras dele');
  if (faltantes.length) return { disponivel: false, faltantes };
  const nome = p.produto!;
  const gancho = GANCHO[p.tom](nome);
  const chamada =
    p.plataforma === 'whatsapp' || p.formato === 'whatsapp'
      ? 'Responda esta mensagem para fazer seu pedido.'
      : 'Chame no direct para encomendar.';
  const base = partesDaEstrutura(p, nome, gancho, chamada);
  let partes: ParteCopy[];
  switch (p.formato) {
    case 'reels':
      partes = base.map((x, i) => ({ rotulo: `Cena ${i + 1} (${x.rotulo})`, texto: x.texto }));
      partes.unshift({
        rotulo: 'Orientação',
        texto: 'Gancho nos 3 primeiros segundos; texto curto na tela em cada cena.',
      });
      break;
    case 'stories':
      partes = base.map((x, i) => ({ rotulo: `Story ${i + 1} (${x.rotulo})`, texto: x.texto }));
      break;
    case 'carrossel':
      partes = [
        { rotulo: 'Capa', texto: gancho },
        ...base
          .filter((x) => x.texto !== gancho)
          .map((x, i) => ({ rotulo: `Slide ${i + 2} (${x.rotulo})`, texto: x.texto })),
      ];
      break;
    case 'venda':
      partes = [
        {
          rotulo: 'Oferta',
          texto: `${nome}: ${p.detalhe}${p.precoCentavos !== null ? ` Valor: ${reais(p.precoCentavos)}.` : ''}`,
        },
        { rotulo: 'Chamada', texto: chamada },
      ];
      break;
    case 'whatsapp':
      partes = [
        { rotulo: 'Mensagem', texto: `Olá! ${gancho} ${p.detalhe ?? ''}`.trim() },
        { rotulo: 'Chamada', texto: chamada },
      ];
      break;
    case 'objecao':
      partes = [
        { rotulo: 'Acolher', texto: `Entendo a sua dúvida: "${p.objecao}".` },
        { rotulo: 'Esclarecer', texto: `${p.detalhe}` },
        { rotulo: 'Convidar', texto: chamada },
      ];
      break;
    default:
      partes = base;
  }
  if (p.campanha) partes.push({ rotulo: 'Campanha', texto: `Campanha: ${p.campanha}.` });
  const sem = semAcento(nome)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
  const hashtags =
    p.plataforma === 'whatsapp' ||
    p.formato === 'whatsapp' ||
    p.formato === 'objecao' ||
    p.formato === 'venda'
      ? []
      : [...new Set([sem ? `#${sem}` : '', '#docesartesanais'].filter((h) => h.length > 1))];
  const texto = [...partes.map((x) => x.texto), hashtags.join(' ')].filter(Boolean).join('\n\n');
  const limite = LIMITE[p.formato === 'whatsapp' ? 'whatsapp' : p.plataforma];
  if (texto.length > limite)
    return { disponivel: false, faltantes: [`texto mais curto (limite de ${limite} caracteres)`] };
  return {
    disponivel: true,
    origem: 'modelo_simulado',
    formato: p.formato,
    estrutura: p.estrutura,
    partes,
    texto,
    limite,
    caracteres: texto.length,
    hashtags,
    dados_usados: [
      'produto',
      ...(p.precoCentavos !== null ? ['preço vigente'] : []),
      ...(p.publico ? ['público informado'] : []),
      ...(p.campanha ? ['campanha'] : []),
      ...(p.detalhe ? ['detalhe informado'] : []),
    ],
  };
}

/** Revisão objetiva de um texto: tamanho, chamada, hashtags, caixa alta e repetição. Não reescreve nem inventa. */
export function revisarTexto(texto: string, plataforma: PedidoCopy['plataforma']) {
  const limite = LIMITE[plataforma];
  const problemas: string[] = [];
  if (texto.length > limite)
    problemas.push(`Passa do limite de ${limite} caracteres (${texto.length}).`);
  if (
    !/\b(chame|responda|encomende|pe[çc]a|garanta|clique|fale|reserve|mande)\b/i.test(
      semAcento(texto),
    )
  )
    problemas.push('Falta uma chamada para ação (ex.: "Chame no direct para encomendar").');
  const tags = texto.match(/#\w+/g) ?? [];
  if (plataforma === 'instagram' && tags.length > 5)
    problemas.push('Mais de 5 hashtags: prefira poucas e relevantes.');
  const letras = texto.replace(/[^A-Za-zÀ-ú]/g, '');
  if (letras.length > 20 && letras.replace(/[^A-ZÀ-Ý]/g, '').length / letras.length > 0.5)
    problemas.push('Excesso de letras maiúsculas.');
  const palavras =
    semAcento(texto)
      .toLowerCase()
      .match(/[a-z]{5,}/g) ?? [];
  const cont = new Map<string, number>();
  for (const w of palavras) cont.set(w, (cont.get(w) ?? 0) + 1);
  const rep = [...cont].filter(([, n]) => n >= 4).map(([w]) => w);
  if (rep.length) problemas.push(`Palavras muito repetidas: ${rep.join(', ')}.`);
  if (/\d+\s?%|R\$\s?\d/.test(texto))
    problemas.push('Contém preço ou desconto: confira com os dados oficiais antes de aprovar.');
  return { limite, caracteres: texto.length, aprovado: problemas.length === 0, problemas };
}
