/** Modelo puro do Ateliê dos Encantos (sem Konva): formatos, elementos, camadas e modelos prontos. */
export type FormatoId = '1:1' | '4:5' | '9:16';
export const FORMATOS: Record<FormatoId, { largura: number; altura: number; nome: string }> = {
  '1:1': { largura: 1080, altura: 1080, nome: 'Quadrado 1:1' },
  '4:5': { largura: 1080, altura: 1350, nome: 'Feed 4:5' },
  '9:16': { largura: 1080, altura: 1920, nome: 'Stories 9:16' },
};

export const FONTES = ['Bagel Fat One', 'Figtree', 'Caveat', 'DM Mono', 'Cinzel'] as const;
export const CORES = ['#2F6B57', '#FF6B9A', '#F2C14E', '#FAE9D7', '#4B2E1F'] as const;

export type Elemento =
  | {
      id: string;
      tipo: 'texto';
      x: number;
      y: number;
      largura: number;
      texto: string;
      fonte: string;
      tamanho: number;
      cor: string;
    }
  | {
      id: string;
      tipo: 'forma';
      x: number;
      y: number;
      largura: number;
      altura: number;
      cor: string;
    }
  | {
      id: string;
      tipo: 'imagem';
      x: number;
      y: number;
      largura: number;
      altura: number;
      src: string;
      rotulo: string;
    };

export interface Arte {
  formato: FormatoId;
  fundo: string;
  elementos: Elemento[];
}

let contador = 0;
export const novoId = () => `el-${(contador += 1)}`;

export function mover(lista: Elemento[], id: string, delta: -1 | 1): Elemento[] {
  const i = lista.findIndex((e) => e.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= lista.length) return lista;
  const copia = [...lista];
  const a = copia[i];
  const b = copia[j];
  if (!a || !b) return lista;
  copia[i] = b;
  copia[j] = a;
  return copia;
}

export function atualizar(lista: Elemento[], id: string, mudanca: Partial<Elemento>): Elemento[] {
  return lista.map((e) => (e.id === id ? ({ ...e, ...mudanca } as Elemento) : e));
}

const texto = (
  t: string,
  x: number,
  y: number,
  tamanho: number,
  cor: string,
  fonte = 'Bagel Fat One',
): Elemento => ({
  id: novoId(),
  tipo: 'texto',
  x,
  y,
  largura: 900,
  texto: t,
  fonte,
  tamanho,
  cor,
});

/** Modelos reutilizáveis. Só orientações de preenchimento: nenhum preço ou promoção é inventado. */
export const MODELOS: { id: string; nome: string; criar: (f: FormatoId) => Arte }[] = [
  {
    id: 'promocao',
    nome: 'Promoção',
    criar: (formato) => ({
      formato,
      fundo: '#FAE9D7',
      elementos: [
        { id: novoId(), tipo: 'forma', x: 60, y: 60, largura: 960, altura: 300, cor: '#FF6B9A' },
        texto('Nome da promoção', 100, 110, 90, '#FAE9D7'),
        texto('Descreva a oferta aqui', 100, 420, 44, '#4B2E1F', 'Figtree'),
        texto('R$ ___', 100, 560, 120, '#2F6B57'),
      ],
    }),
  },
  {
    id: 'novidade',
    nome: 'Novidade',
    criar: (formato) => ({
      formato,
      fundo: '#2F6B57',
      elementos: [
        texto('Novidade!', 100, 120, 130, '#F2C14E'),
        texto('Nome do produto', 100, 330, 70, '#FAE9D7'),
        texto('conte aqui o que ele tem de especial', 100, 470, 56, '#FAE9D7', 'Caveat'),
      ],
    }),
  },
  {
    id: 'aviso',
    nome: 'Aviso',
    criar: (formato) => ({
      formato,
      fundo: '#F2C14E',
      elementos: [
        texto('Aviso importante', 100, 140, 96, '#4B2E1F'),
        texto('Escreva o recado para as clientes', 100, 360, 48, '#4B2E1F', 'Figtree'),
      ],
    }),
  },
];

export const ATIVOS_OFICIAIS = [
  {
    rotulo: 'Potinho',
    src: '/assets/brand/mascotes/mascote-potinho-completo.webp',
    largura: 340,
    altura: 348,
  },
  {
    rotulo: 'Potinho feliz',
    src: '/assets/brand/mascotes/mascote-potinho-feliz.webp',
    largura: 150,
    altura: 178,
  },
  {
    rotulo: 'Coxinha',
    src: '/assets/brand/mascotes/mascote-coxinha.webp',
    largura: 340,
    altura: 361,
  },
  { rotulo: 'Logotipo', src: '/assets/brand/logos/logo-principal.webp', largura: 460, altura: 285 },
  {
    rotulo: 'Monograma',
    src: '/assets/brand/logos/logo-monograma.webp',
    largura: 120,
    altura: 127,
  },
] as const;
