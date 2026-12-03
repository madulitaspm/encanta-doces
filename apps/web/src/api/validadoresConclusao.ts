import { inteiro, lista, obj, texto, textoOuNulo } from './validadores';

export interface ConteudoItem {
  id: string;
  categoria: 'publicacao' | 'campanha';
  titulo: string;
  plataforma: string;
  formato: string;
  dataPrevista: string | null;
  legenda: string | null;
  objetivo: string | null;
  status: string;
  campanhaId: string | null;
  versao: number;
}
export const validarConteudos = (bruto: unknown): ConteudoItem[] =>
  lista(obj(bruto).conteudos).map((c) => {
    const x = obj(c);
    const categoria = texto(x.categoria);
    if (categoria !== 'publicacao' && categoria !== 'campanha') throw new Error('categoria');
    return {
      id: texto(x.id),
      categoria,
      titulo: texto(x.titulo),
      plataforma: texto(x.plataforma),
      formato: texto(x.formato),
      dataPrevista: textoOuNulo(x.data_prevista ?? null),
      legenda: textoOuNulo(x.legenda ?? null),
      objetivo: textoOuNulo(x.objetivo ?? null),
      status: texto(x.status),
      campanhaId: textoOuNulo(x.campanha_id ?? null),
      versao: inteiro(x.versao),
    };
  });

export interface VersaoRegistro {
  versao: number;
  dados: Record<string, unknown>;
  criadoEm: number;
}
export const validarHistorico = (bruto: unknown): VersaoRegistro[] =>
  lista(obj(bruto).versoes).map((v) => {
    const x = obj(v);
    return { versao: inteiro(x.versao), dados: obj(x.dados), criadoEm: inteiro(x.criado_em) };
  });

export interface MetaItem {
  id: string;
  categoria: string;
  nome: string;
  inicio: string;
  fim: string;
  alvo: number;
  unidade: string | null;
  status: string;
  versao: number;
  progresso: number;
  progressoPb: number;
  atingida: boolean;
  conquista: boolean;
}
export interface PainelMetas {
  metas: MetaItem[];
  /** Identificadores das metas efetivamente atingidas (calculado no servidor). */
  conquistas: string[];
}
const meta = (m: unknown): MetaItem => {
  const x = obj(m);
  return {
    id: texto(x.id),
    categoria: texto(x.categoria),
    nome: texto(x.nome),
    inicio: texto(x.inicio),
    fim: texto(x.fim),
    alvo: inteiro(x.alvo),
    unidade: textoOuNulo(x.unidade ?? null),
    status: texto(x.status),
    versao: inteiro(x.versao),
    progresso: inteiro(x.progresso),
    progressoPb: inteiro(x.progresso_pb),
    atingida: x.atingida === true,
    conquista: x.conquista === true,
  };
};
export const validarMetas = (bruto: unknown): PainelMetas => {
  const o = obj(bruto);
  return { metas: lista(o.metas).map(meta), conquistas: lista(o.conquistas).map(texto) };
};
