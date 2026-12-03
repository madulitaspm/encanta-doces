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

export interface ClienteItem {
  id: string;
  nome: string;
  contato: string | null;
  observacoes: string | null;
  canal: string | null;
  ativo: boolean;
  versao: number;
}
export const validarClientes = (bruto: unknown): ClienteItem[] =>
  lista(obj(bruto).clientes).map((c) => {
    const x = obj(c);
    return {
      id: texto(x.id),
      nome: texto(x.cliente_nome),
      contato: textoOuNulo(x.cliente_contato ?? null),
      observacoes: textoOuNulo(x.cliente_observacoes ?? null),
      canal: textoOuNulo(x.canal ?? null),
      ativo: x.ativo === 1 || x.ativo === true,
      versao: inteiro(x.versao),
    };
  });

export interface AtendimentoItem {
  id: string;
  clienteId: string;
  clienteNome: string;
  canal: string;
  data: string;
  observacoes: string;
  rascunho: string | null;
  status: string;
  pedidoId: string | null;
  versao: number;
}
export const validarAtendimentos = (bruto: unknown): AtendimentoItem[] =>
  lista(obj(bruto).atendimentos).map((a) => {
    const x = obj(a);
    return {
      id: texto(x.id),
      clienteId: texto(x.cliente_id),
      clienteNome: texto(x.cliente_nome),
      canal: texto(x.canal),
      data: texto(x.data),
      observacoes: texto(x.observacoes),
      rascunho: textoOuNulo(x.cliente_mensagem_rascunho ?? null),
      status: texto(x.status),
      pedidoId: textoOuNulo(x.pedido_id ?? null),
      versao: inteiro(x.versao),
    };
  });

export interface RelatorioFinanceiro {
  entradasCentavos: number;
  saidasCentavos: number;
  resultadoCentavos: number;
  porTipo: { tipo: string; quantidade: number; deltaCentavos: number }[];
  emAberto: { natureza: string; titulos: number; emAbertoCentavos: number }[];
}
export const validarRelatorioFinanceiro = (bruto: unknown): RelatorioFinanceiro => {
  const o = obj(bruto);
  return {
    entradasCentavos: inteiro(o.entradas_centavos),
    saidasCentavos: inteiro(o.saidas_centavos),
    resultadoCentavos: inteiro(o.resultado_centavos),
    porTipo: lista(o.por_tipo).map((t) => {
      const x = obj(t);
      return {
        tipo: texto(x.tipo),
        quantidade: inteiro(x.quantidade),
        deltaCentavos: inteiro(x.delta_centavos),
      };
    }),
    emAberto: lista(o.titulos_em_aberto).map((t) => {
      const x = obj(t);
      return {
        natureza: texto(x.natureza),
        titulos: inteiro(x.titulos),
        emAbertoCentavos: inteiro(x.em_aberto_centavos),
      };
    }),
  };
};

export interface NotaDeMemoria {
  id: string;
  guardiao: string;
  conteudo: string;
  criadoEm: number;
}
export const validarMemorias = (bruto: unknown): NotaDeMemoria[] =>
  lista(obj(bruto).memorias).map((m) => {
    const x = obj(m);
    return {
      id: texto(x.id),
      guardiao: texto(x.guardiao),
      conteudo: texto(x.conteudo),
      criadoEm: inteiro(x.criado_em),
    };
  });
export const validarEsquecida = (bruto: unknown): boolean => obj(bruto).esquecida === true;

export interface FechamentoResumo {
  id: string;
  periodicidade: string;
  inicio: string;
  fim: string;
  numero: number;
  completo: boolean;
  pendencias: number;
}
/** Resumo dos fechamentos de período; o conteúdo (snapshot) não é lido aqui. */
export const validarFechamentos = (bruto: unknown): FechamentoResumo[] =>
  lista(obj(bruto).fechamentos).map((f) => {
    const x = obj(f);
    return {
      id: texto(x.id),
      periodicidade: texto(x.periodicidade),
      inicio: texto(x.inicio),
      fim: texto(x.fim),
      numero: inteiro(x.numero),
      completo: x.completo === 1 || x.completo === true,
      pendencias: Array.isArray(x.pendencias) ? x.pendencias.length : 0,
    };
  });
