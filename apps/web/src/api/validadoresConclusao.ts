import {
  inteiro,
  lista,
  obj,
  texto,
  textoOuNulo,
  validarIndicadores,
  type IndicadoresPeriodo,
} from './validadores';

function decimalOuNulo(valor: unknown): number | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor !== 'number' || !Number.isFinite(valor)) throw new Error('forma inesperada');
  return valor;
}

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
  produtoId: string | null;
  metaId: string | null;
  /** Situação do estoque do produto divulgado; null = sem permissão ou sem produto. */
  estoqueProduto: 'disponivel' | 'sem_estoque' | null;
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
      produtoId: textoOuNulo(x.produto_id ?? null),
      metaId: textoOuNulo(x.meta_id ?? null),
      estoqueProduto:
        x.estoque_produto === 'disponivel' || x.estoque_produto === 'sem_estoque'
          ? x.estoque_produto
          : null,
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

export interface ConferenciaCampanha {
  campanhaId: string;
  titulo: string;
  sinais: string[];
  registros: number;
  conversoes: number | null;
}
export const validarConferenciaCampanhas = (bruto: unknown): ConferenciaCampanha[] =>
  lista(obj(bruto).campanhas).map((c) => {
    const x = obj(c);
    const m = obj(x.metricas ?? {});
    return {
      campanhaId: texto(x.campanha_id),
      titulo: texto(x.titulo),
      sinais: lista(x.sinais).map(texto),
      registros: inteiro(m.registros ?? 0),
      conversoes: m.conversoes == null ? null : inteiro(m.conversoes),
    };
  });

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
  origem: string;
  categoria: string;
  assunto: string | null;
  versao: number;
  criadoEm: number;
}
export const validarMemorias = (bruto: unknown): NotaDeMemoria[] =>
  lista(obj(bruto).memorias).map((m) => {
    const x = obj(m);
    return {
      id: texto(x.id),
      guardiao: texto(x.guardiao),
      conteudo: texto(x.conteudo),
      origem: texto(x.origem ?? 'legada'),
      categoria: texto(x.categoria ?? 'lembrete'),
      assunto: textoOuNulo(x.assunto ?? null),
      versao: inteiro(x.versao ?? 1),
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
  revisaId: string | null;
  fuso: string;
  criadoEm: number;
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
      revisaId: textoOuNulo(x.revisa_id ?? null),
      fuso: texto(x.fuso),
      criadoEm: inteiro(x.criado_em),
    };
  });

export interface FechamentoDetalhe extends FechamentoResumo {
  codigosPendencia: string[];
  snapshot: IndicadoresPeriodo;
  /** D14: metas registradas no snapshot; null = fechamento anterior à integração (sem seção de metas). */
  metasNoCorte: MetaNoCorte[] | null;
}
export interface MetaNoCorte {
  id: string;
  nome: string;
  categoria: string;
  unidade: string | null;
  status: string;
  alvo: number;
  corte: string;
  progresso: number | null;
  atingida: boolean | null;
}
/** Fechamento aprovado: o snapshot tem o mesmo formato dos indicadores do período. */
export const validarFechamentoDetalhe = (bruto: unknown): FechamentoDetalhe => {
  const f = obj(obj(bruto).fechamento);
  const codigos = lista(f.pendencias).map(texto);
  return {
    id: texto(f.id),
    periodicidade: texto(f.periodicidade),
    inicio: texto(f.inicio),
    fim: texto(f.fim),
    numero: inteiro(f.numero),
    completo: f.completo === 1 || f.completo === true,
    pendencias: codigos.length,
    revisaId: textoOuNulo(f.revisa_id ?? null),
    fuso: texto(f.fuso),
    criadoEm: inteiro(f.criado_em),
    codigosPendencia: codigos,
    snapshot: validarIndicadores(f.snapshot),
    metasNoCorte: Array.isArray(obj(f.snapshot).metas)
      ? lista(obj(f.snapshot).metas).map((m) => {
          const x = obj(m);
          return {
            id: texto(x.id),
            nome: texto(x.nome),
            categoria: texto(x.categoria),
            unidade: textoOuNulo(x.unidade ?? null),
            status: texto(x.status),
            alvo: inteiro(x.alvo),
            corte: texto(x.corte),
            progresso: x.progresso == null ? null : inteiro(x.progresso),
            atingida: x.atingida == null ? null : x.atingida === true,
          };
        })
      : null,
  };
};

export interface ComplementoOperacional {
  producao: {
    realizadas: number;
    unidadesProduzidas: number;
    perdasUnidades: number;
    semPerdasInformadas: number;
    planejadasSemDesfecho: number;
    canceladas: number;
  } | null;
  estoque: {
    perdas: number;
    descartes: number;
    ajustes: number;
    validadeAConfirmar: number;
    vencidosComSaldo: number;
  } | null;
  compras: { quantidade: number; totalCentavos: number } | null;
  pendencias: string[];
}
export const validarComplementoOperacional = (bruto: unknown): ComplementoOperacional => {
  const o = obj(bruto);
  const p = o.producao === null ? null : obj(o.producao);
  const e = o.estoque === null ? null : obj(o.estoque);
  const c = o.compras === null ? null : obj(o.compras);
  return {
    producao: p && {
      realizadas: inteiro(p.realizadas),
      unidadesProduzidas: inteiro(p.unidades_produzidas),
      perdasUnidades: inteiro(p.perdas_unidades),
      semPerdasInformadas: inteiro(p.realizadas_sem_perdas_informadas),
      planejadasSemDesfecho: inteiro(p.planejadas_nao_concluidas),
      canceladas: inteiro(p.canceladas),
    },
    estoque: e && {
      perdas: inteiro(e.perdas),
      descartes: inteiro(e.descartes),
      ajustes: inteiro(e.ajustes),
      validadeAConfirmar: inteiro(e.lotes_validade_a_confirmar),
      vencidosComSaldo: inteiro(e.lotes_vencidos_com_saldo),
    },
    compras: c && { quantidade: inteiro(c.quantidade), totalCentavos: inteiro(c.total_centavos) },
    pendencias: lista(o.pendencias).map(texto),
  };
};

export const CAMPOS_METRICA = [
  ['alcance', 'Alcance'],
  ['visualizacoes', 'Visualizações'],
  ['curtidas', 'Curtidas'],
  ['comentarios', 'Comentários'],
  ['compartilhamentos', 'Compartilhamentos'],
  ['conversoes', 'Conversões'],
] as const;
export interface GrupoMetricas {
  chave: string;
  rotulo: string;
  quantidade: number;
  total: Record<string, number | null>;
  informadoEm: Record<string, number>;
}
export interface PainelMetricas {
  quantidade: number;
  total: Record<string, number | null>;
  informadoEm: Record<string, number>;
  grupos: GrupoMetricas[];
  aviso: string;
}
const contagens = (bruto: unknown): Record<string, number | null> =>
  Object.fromEntries(
    CAMPOS_METRICA.map(([k]) => {
      const v = obj(bruto)[k];
      return [k, v === null || v === undefined ? null : inteiro(v)];
    }),
  );
const informados = (bruto: unknown): Record<string, number> =>
  Object.fromEntries(CAMPOS_METRICA.map(([k]) => [k, inteiro(obj(bruto)[k] ?? 0)]));
export const validarMetricas = (bruto: unknown): PainelMetricas => {
  const o = obj(bruto);
  return {
    quantidade: inteiro(o.quantidade),
    total: contagens(o.total),
    informadoEm: informados(o.informado_em),
    grupos: lista(o.grupos ?? []).map((g) => {
      const x = obj(g);
      return {
        chave: texto(x.chave),
        rotulo: texto(x.rotulo),
        quantidade: inteiro(x.quantidade),
        total: contagens(x.total),
        informadoEm: informados(x.informado_em),
      };
    }),
    aviso: texto(o.aviso),
  };
};

export const CATEGORIAS_MATERIAL: Readonly<Record<string, string>> = {
  logotipo: 'Logotipos',
  fotografia: 'Fotografias',
  arte: 'Artes',
  identidade_visual: 'Identidade visual',
  referencia: 'Referências',
  briefing: 'Briefings',
  material_campanha: 'Materiais de campanhas',
  mascote: 'Mascotes oficiais',
};
export interface MaterialItem {
  id: string;
  categoria: string;
  natureza: 'referencia' | 'aprovado';
  nome: string;
  descricao: string | null;
  etiquetas: string | null;
  formatoArquivo: string | null;
  localizacao: string | null;
  sha256: string | null;
  status: string;
  versao: number;
}
const material = (m: unknown): MaterialItem => {
  const x = obj(m);
  const natureza = texto(x.natureza);
  if (natureza !== 'referencia' && natureza !== 'aprovado') throw new Error('natureza');
  return {
    id: texto(x.id),
    categoria: texto(x.categoria),
    natureza,
    nome: texto(x.nome),
    descricao: textoOuNulo(x.descricao ?? null),
    etiquetas: textoOuNulo(x.etiquetas ?? null),
    formatoArquivo: textoOuNulo(x.formato_arquivo ?? null),
    localizacao: textoOuNulo(x.localizacao ?? null),
    sha256: textoOuNulo(x.sha256 ?? null),
    status: texto(x.status),
    versao: inteiro(x.versao),
  };
};
export const validarMateriais = (bruto: unknown): MaterialItem[] =>
  lista(obj(bruto).materiais).map(material);
export interface DetalheMaterial {
  material: MaterialItem;
  conteudos: { id: string; titulo: string }[];
  versoes: VersaoRegistro[];
}
export const validarDetalheMaterial = (bruto: unknown): DetalheMaterial => {
  const o = obj(bruto);
  return {
    material: material(o.material),
    conteudos: lista(o.conteudos).map((c) => ({
      id: texto(obj(c).id),
      titulo: texto(obj(c).titulo),
    })),
    versoes: lista(o.versoes).map((v) => {
      const x = obj(v);
      return { versao: inteiro(x.versao), dados: obj(x.dados), criadoEm: inteiro(x.criado_em) };
    }),
  };
};

export interface ClienteAnalise {
  id: string;
  nome: string;
  pedidos: number;
  ultimoPedido: string | null;
  intervaloMedioDias: number | null;
  diasDesdeUltimo: number | null;
  recompraEsperadaEm: string | null;
  recompraEmAtraso: boolean | null;
  recorrente: boolean;
  segmento: string;
  valorCentavos: number | null;
  ticketMedioCentavos: number | null;
  notas: string | null;
}
export interface PainelClientes {
  criterio: string;
  clientes: ClienteAnalise[];
  criterioSegmentos: string | null;
  semVinculo: number;
  duplicidades: { motivo: string; clientes: { id: string; nome: string }[] }[];
  aviso: string;
}
const numOuNulo = (v: unknown): number | null =>
  v === null || v === undefined ? null : inteiro(v);
export const validarAnaliseClientes = (bruto: unknown): PainelClientes => {
  const o = obj(bruto);
  return {
    criterio: texto(o.criterio_recorrente),
    clientes: lista(o.clientes).map((c) => {
      const x = obj(c);
      const rfm = x.rfm === undefined || x.rfm === null ? {} : obj(x.rfm);
      return {
        id: texto(x.id),
        nome: texto(x.nome),
        pedidos: inteiro(x.pedidos),
        ultimoPedido: textoOuNulo(x.ultimo_pedido ?? null),
        intervaloMedioDias: decimalOuNulo(x.intervalo_medio_dias),
        diasDesdeUltimo: numOuNulo(x.dias_desde_ultimo),
        recompraEsperadaEm: textoOuNulo(x.recompra_esperada_em ?? null),
        recompraEmAtraso: typeof x.recompra_em_atraso === 'boolean' ? x.recompra_em_atraso : null,
        recorrente: x.recorrente === true,
        segmento: texto(rfm.segmento ?? 'regulares'),
        valorCentavos: numOuNulo(rfm.valor_centavos),
        ticketMedioCentavos: numOuNulo(rfm.ticket_medio_centavos),
        notas:
          rfm.nota_r == null
            ? null
            : `R${String(rfm.nota_r)} F${String(rfm.nota_f)} V${rfm.nota_m == null ? '?' : String(rfm.nota_m)}`,
      };
    }),
    criterioSegmentos: textoOuNulo(o.criterio_segmentos ?? null),
    semVinculo: inteiro(o.sem_vinculo),
    duplicidades: lista(o.duplicidades).map((d) => ({
      motivo: texto(obj(d).motivo),
      clientes: lista(obj(d).clientes).map((c) => ({
        id: texto(obj(c).id),
        nome: texto(obj(c).nome),
      })),
    })),
    aviso: texto(o.aviso),
  };
};

export const ROTULO_CANAL: Readonly<Record<string, string>> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  email: 'E-mail',
};
export interface CanalConfig {
  canal: string;
  tom: string | null;
  horario: string | null;
  saudacao: string | null;
  foraHorario: string | null;
  encerramento: string | null;
  orientacoes: string | null;
  versao: number;
}
export interface PainelCanais {
  canais: CanalConfig[];
  naoConfigurados: string[];
}
export const validarCanais = (bruto: unknown): PainelCanais => {
  const o = obj(bruto);
  return {
    canais: lista(o.canais).map((c) => {
      const x = obj(c);
      return {
        canal: texto(x.canal),
        tom: textoOuNulo(x.tom ?? null),
        horario: textoOuNulo(x.horario_atendimento ?? null),
        saudacao: textoOuNulo(x.mensagem_saudacao ?? null),
        foraHorario: textoOuNulo(x.mensagem_fora_horario ?? null),
        encerramento: textoOuNulo(x.mensagem_encerramento ?? null),
        orientacoes: textoOuNulo(x.orientacoes ?? null),
        versao: inteiro(x.versao),
      };
    }),
    naoConfigurados: lista(o.nao_configurados).map(texto),
  };
};

// ---------- D10: configuração da empresa ----------
export interface CampoEmpresa {
  chave: string;
  rotulo: string;
  valor: unknown;
  informado: boolean;
}
export interface DominioEmpresa {
  id: string;
  titulo: string;
  estado: 'completo' | 'parcial' | 'pendente';
  campos: CampoEmpresa[];
  pendencias: string[];
  ondeAlterar: string;
  versao: number | null;
}
export interface ConfiguracaoEmpresa {
  dominios: DominioEmpresa[];
  roteiro: { id: string; titulo: string; feito: boolean; onde: string }[];
  progresso: { feitos: number; total: number };
  guardioes: { id: string; area: string; titulo: string; ferramentas: number }[];
  pesquisaExternaAtiva: boolean;
}
export const validarConfiguracaoEmpresa = (bruto: unknown): ConfiguracaoEmpresa => {
  const o = obj(bruto);
  const prog = obj(o.progresso);
  return {
    dominios: lista(o.dominios).map((d) => {
      const x = obj(d);
      const estado = texto(x.estado);
      if (estado !== 'completo' && estado !== 'parcial' && estado !== 'pendente')
        throw new Error('estado de configuração inválido');
      return {
        id: texto(x.id),
        titulo: texto(x.titulo),
        estado,
        campos: lista(x.campos).map((c) => {
          const y = obj(c);
          return {
            chave: texto(y.chave),
            rotulo: texto(y.rotulo),
            valor: y.valor ?? null,
            informado: y.informado === true,
          };
        }),
        pendencias: lista(x.pendencias).map(texto),
        ondeAlterar: texto(x.onde_alterar),
        versao: x.versao === undefined ? null : inteiro(x.versao),
      };
    }),
    roteiro: lista(o.roteiro).map((r) => {
      const x = obj(r);
      return {
        id: texto(x.id),
        titulo: texto(x.titulo),
        feito: x.estado === 'feito',
        onde: texto(x.onde),
      };
    }),
    progresso: { feitos: inteiro(prog.feitos), total: inteiro(prog.total) },
    guardioes: lista(o.guardioes).map((g) => {
      const x = obj(g);
      return {
        id: texto(x.id),
        area: texto(x.area),
        titulo: texto(x.titulo),
        ferramentas: inteiro(x.ferramentas),
      };
    }),
    pesquisaExternaAtiva: obj(o.pesquisa_externa).ativa === true,
  };
};

/** Mostra o valor de um campo de configuração sem inventar nada: ausente = "Não informado". */
export function textoDoValor(v: unknown): string {
  if (v === null || v === undefined || v === '') return 'Não informado';
  if (Array.isArray(v))
    return v
      .map((h) => {
        const x = obj(h);
        return typeof x.dia === 'number' && typeof x.abre === 'string'
          ? `${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][x.dia] ?? x.dia} ${x.abre}–${texto(x.fecha)}`
          : String(h);
      })
      .join('; ');
  return String(v);
}

// ---------- D11: inventário físico ----------
export interface ResumoInventario {
  id: string;
  estado: string;
  observacao: string | null;
  abertoEm: number;
  encerradoEm: number | null;
  lotes: number;
  contados: number;
}
export const validarInventarios = (bruto: unknown): ResumoInventario[] =>
  lista(obj(bruto).inventarios).map((i) => {
    const x = obj(i);
    return {
      id: texto(x.id),
      estado: texto(x.estado),
      observacao: textoOuNulo(x.observacao ?? null),
      abertoEm: inteiro(x.aberto_em),
      encerradoEm: x.encerrado_em == null ? null : inteiro(x.encerrado_em),
      lotes: inteiro(x.lotes),
      contados: inteiro(x.contados),
    };
  });

export type SituacaoLoteInventario =
  | 'nao_contado'
  | 'movimentado_apos_abertura'
  | 'sem_divergencia'
  | 'divergente';
export interface LoteInventario {
  loteId: string;
  item: string | null;
  dimensao: string | null;
  validade: string | null;
  saldoMilesimos: number;
  contadoMilesimos: number | null;
  referenciaMilesimos: number;
  situacao: SituacaoLoteInventario;
  justificativa: string | null;
}
export interface DetalheInventario {
  id: string;
  estado: string;
  lotes: LoteInventario[];
  divergencias: number;
  ajustesAplicados: number;
  divergenciasRegistradas: number;
}
const SITUACOES = ['nao_contado', 'movimentado_apos_abertura', 'sem_divergencia', 'divergente'];
export const validarInventario = (bruto: unknown): DetalheInventario => {
  const o = obj(bruto);
  const inv = obj(o.inventario);
  const registradas = lista(o.divergencias_registradas).map(obj);
  return {
    id: texto(inv.id),
    estado: texto(inv.estado),
    lotes: lista(o.lotes).map((l) => {
      const x = obj(l);
      const sit = texto(x.situacao);
      if (!SITUACOES.includes(sit)) throw new Error('situação de inventário inválida');
      const c = x.contagem == null ? null : obj(x.contagem);
      return {
        loteId: texto(x.lote_id),
        item: textoOuNulo(x.item ?? null),
        dimensao: textoOuNulo(x.dimensao ?? null),
        validade: textoOuNulo(x.validade ?? null),
        saldoMilesimos: inteiro(x.saldo_milesimos),
        contadoMilesimos: c ? inteiro(c.quantidade_milesimos) : null,
        referenciaMilesimos: numOuNulo(c?.saldo_referencia_milesimos) ?? inteiro(x.saldo_milesimos),
        situacao: sit as SituacaoLoteInventario,
        justificativa: c ? textoOuNulo(c.justificativa ?? null) : null,
      };
    }),
    divergencias:
      inv.estado === 'encerrado' ? registradas.length : lista(obj(o.apuracao).divergencias).length,
    divergenciasRegistradas: registradas.length,
    ajustesAplicados: registradas.filter(
      (d) => d.ajuste_aplicado === 1 || d.ajuste_aplicado === '1' || d.ajuste_aplicado === true,
    ).length,
  };
};

export const ROTULO_SEGMENTO: Readonly<Record<string, string>> = {
  melhores: 'Melhores clientes',
  novos: 'Novos',
  em_risco: 'Em risco de sumir',
  dormentes: 'Dormentes',
  regulares: 'Regulares',
  sem_pedidos: 'Sem pedidos vinculados',
};

// ---------- D06: respostas rápidas ----------
export interface RespostaRapida {
  id: string;
  titulo: string;
  texto: string;
  canal: string | null;
  ativa: boolean;
  versao: number;
}
export const validarRespostasRapidas = (bruto: unknown): RespostaRapida[] =>
  lista(obj(bruto).respostas).map((r) => {
    const x = obj(r);
    return {
      id: texto(x.id),
      titulo: texto(x.titulo),
      texto: texto(x.texto),
      canal: textoOuNulo(x.canal ?? null),
      ativa: x.ativa === 1 || x.ativa === '1' || x.ativa === true,
      versao: inteiro(x.versao),
    };
  });

export interface LinhaComparacaoFechamento {
  chave: string;
  rotulo: string;
  unidade: 'centavos' | 'quantidade';
  base: number | null;
  atual: number | null;
  diferenca: number | null;
  variacaoPercentual: number | null;
  sentido: 'subiu' | 'caiu' | 'igual' | 'sem_comparacao';
}
export interface ComparacaoFechamentos {
  linhas: LinhaComparacaoFechamento[];
  observacoes: string[];
}
const numeroOuNulo = (v: unknown): number | null => (v == null ? null : inteiro(v));
export const validarComparacaoFechamentos = (bruto: unknown): ComparacaoFechamentos => {
  const o = obj(bruto);
  return {
    linhas: lista(o.linhas).map((l) => {
      const x = obj(l);
      const sentido = texto(x.sentido);
      return {
        chave: texto(x.chave),
        rotulo: texto(x.rotulo),
        unidade: x.unidade === 'quantidade' ? 'quantidade' : 'centavos',
        base: numeroOuNulo(x.base),
        atual: numeroOuNulo(x.atual),
        diferenca: numeroOuNulo(x.diferenca),
        variacaoPercentual: decimalOuNulo(x.variacao_percentual),
        sentido:
          sentido === 'subiu' || sentido === 'caiu' || sentido === 'igual'
            ? sentido
            : 'sem_comparacao',
      };
    }),
    observacoes: lista(o.observacoes).map(texto),
  };
};

/* ---- M01–M14: redes sociais (integrações externas desativadas) ---- */
export interface ContaSocial {
  id: string;
  plataforma: 'instagram' | 'facebook' | 'whatsapp';
  nome: string;
  ativa: boolean;
}
const PLATAFORMAS_SOCIAIS = ['instagram', 'facebook', 'whatsapp'] as const;
export function validarContasSociais(bruto: unknown): { modo: string; contas: ContaSocial[] } {
  const o = obj(bruto);
  return {
    modo: texto(o.modo),
    contas: lista(o.contas).map((c) => {
      const x = obj(c);
      const plataforma = texto(x.plataforma);
      if (!(PLATAFORMAS_SOCIAIS as readonly string[]).includes(plataforma))
        throw new Error('plataforma');
      return {
        id: texto(x.id),
        plataforma: plataforma as ContaSocial['plataforma'],
        nome: texto(x.nome),
        ativa: x.ativa === 1 || x.ativa === true,
      };
    }),
  };
}

export interface PublicacaoSocial {
  id: string;
  conteudoId: string;
  titulo: string | null;
  plataforma: string;
  legenda: string;
  agendadaPara: number;
  estado: string;
  observacao: string | null;
  formato: string;
  totalMidias: number;
}
export function validarPublicacoesSociais(bruto: unknown): {
  modo: string;
  publicacoes: PublicacaoSocial[];
} {
  const o = obj(bruto);
  return {
    modo: texto(o.modo),
    publicacoes: lista(o.publicacoes).map((p) => {
      const x = obj(p);
      return {
        id: texto(x.id),
        conteudoId: texto(x.conteudo_id),
        titulo: textoOuNulo(x.titulo ?? null),
        plataforma: texto(x.plataforma),
        legenda: texto(x.legenda),
        agendadaPara: inteiro(x.agendada_para),
        estado: texto(x.estado),
        observacao: textoOuNulo(x.observacao ?? null),
        formato: x.formato === undefined ? 'imagem' : texto(x.formato),
        totalMidias: x.total_midias === undefined ? 0 : inteiro(x.total_midias),
      };
    }),
  };
}

export interface PainelSocial {
  modo: string;
  aviso: string;
  porEstado: Record<string, number>;
  exigemDecisao: number;
  mensagensNovas: number;
  tokensARenovar: { id: string; nome: string; expiraEm: number }[];
  sugestoes: { tipo: string; itemId: string }[];
}
export function validarPainelSocial(bruto: unknown): PainelSocial {
  const o = obj(bruto);
  const por = obj(o.publicacoes_por_estado);
  return {
    modo: texto(o.modo),
    aviso: texto(o.aviso),
    porEstado: Object.fromEntries(Object.entries(por).map(([k, v]) => [k, inteiro(v)])),
    exigemDecisao: inteiro(o.exigem_decisao),
    mensagensNovas: inteiro(o.mensagens_novas),
    tokensARenovar: lista(o.tokens_a_renovar ?? []).map((t) => {
      const x = obj(t);
      return { id: texto(x.id), nome: texto(x.nome), expiraEm: inteiro(x.expira_em) };
    }),
    sugestoes: lista(o.sugestoes ?? []).map((t) => {
      const x = obj(t);
      return { tipo: texto(x.tipo), itemId: texto(x.item_id) };
    }),
  };
}

export interface CaixaUnificada {
  busca: string | null;
  mensagens: {
    id: string;
    contaId: string;
    plataforma: string;
    contato: string;
    texto: string;
    estado: string;
  }[];
  atendimentos: { id: string; cliente: string; canal: string; data: string; observacoes: string }[];
}
export function validarCaixaUnificada(bruto: unknown): CaixaUnificada {
  const o = obj(bruto);
  return {
    busca: textoOuNulo(o.busca ?? null),
    mensagens: lista(o.mensagens_rede).map((m) => {
      const x = obj(m);
      return {
        id: texto(x.id),
        contaId: texto(x.conta_id),
        plataforma: texto(x.plataforma),
        contato: texto(x.contato_externo),
        texto: texto(x.texto),
        estado: texto(x.estado),
      };
    }),
    atendimentos: lista(o.atendimentos).map((a) => {
      const x = obj(a);
      return {
        id: texto(x.id),
        cliente: texto(x.cliente_nome),
        canal: texto(x.canal),
        data: texto(x.data),
        observacoes: texto(x.observacoes),
      };
    }),
  };
}

export interface ConversaWhatsapp {
  situacao: { janelaAberta: boolean; consentimento: string; atendimento: 'assistente' | 'humano' };
  mensagens: {
    sentido: 'recebida' | 'enviada';
    texto: string;
    em: number;
    estado: string | null;
    explicacao: string | null;
  }[];
}
export function validarConversaWhatsapp(bruto: unknown): ConversaWhatsapp {
  const o = obj(bruto);
  const s = obj(o.situacao);
  const atendimento = texto(s.atendimento);
  if (atendimento !== 'assistente' && atendimento !== 'humano') throw new Error('atendimento');
  return {
    situacao: {
      janelaAberta: s.janela_aberta === true,
      consentimento: texto(s.consentimento),
      atendimento,
    },
    mensagens: lista(o.mensagens).map((m) => {
      const x = obj(m);
      const sentido = texto(x.sentido);
      if (sentido !== 'recebida' && sentido !== 'enviada') throw new Error('sentido');
      return {
        sentido,
        texto: texto(x.texto),
        em: inteiro(x.em),
        estado: textoOuNulo(x.estado ?? null),
        explicacao: textoOuNulo(x.explicacao ?? null),
      };
    }),
  };
}
export const validarResultadoEnvio = (
  bruto: unknown,
): { estado: string; explicacao: string | null } => {
  const o = obj(bruto);
  return { estado: texto(o.estado), explicacao: textoOuNulo(o.explicacao ?? null) };
};
export const validarAtendimento = (bruto: unknown): { atendimento: string } => ({
  atendimento: texto(obj(bruto).atendimento),
});

// ---------- inteligência comercial (R04/R08): números calculados pelo servidor ----------
export interface InteligenciaComercial {
  vendas: {
    totalPedidos: number;
    aviso: string | null;
    combos: { nomes: string[]; pedidosJuntos: number }[];
    vendaCruzada: {
      nome: string;
      nomeOferta: string;
      confiancaPb: number | null;
      pedidosJuntos: number;
    }[];
    upsell: { nome: string; nomeOferta: string; diferencaCentavos: number }[];
  };
  recompra: {
    clientesComPedido: number;
    clientesRecorrentes: number;
    retencaoPb: number | null;
    intervaloMedioDias: number | null;
    emAtraso: number;
  };
  ritmoMeta: {
    metaId: string;
    nome: string;
    categoria: string;
    alvo: number;
    realizado: number;
    previstoAteHoje: number;
    projecaoLinear: number | null;
    situacao: string;
  }[];
  oportunidades: {
    produtoId: string;
    nome: string;
    livreUnidades: number;
    margemBrutaPb: number | null;
  }[];
  campanhas: {
    id: string;
    titulo: string;
    janelaDias: number;
    pedidosAntes: number;
    pedidosDepois: number;
    pedidosComEvidencia: number;
    vendasAtribuidasCentavos: number;
    leitura: string;
  }[];
}
const inteiroOuNuloTolerante = (x: unknown): number | null =>
  x === null || x === undefined ? null : inteiro(x);
export function validarInteligenciaComercial(bruto: unknown): InteligenciaComercial {
  const o = obj(bruto);
  const v = obj(o.vendas);
  const r = obj(o.recompra);
  return {
    vendas: {
      totalPedidos: inteiro(v.total_pedidos),
      aviso: textoOuNulo(v.aviso ?? null),
      combos: lista(v.combos).map((c) => {
        const x = obj(c);
        return { nomes: lista(x.nomes).map(texto), pedidosJuntos: inteiro(x.pedidos_juntos) };
      }),
      vendaCruzada: lista(v.venda_cruzada).map((c) => {
        const x = obj(c);
        return {
          nome: texto(x.nome),
          nomeOferta: texto(x.nome_oferta),
          confiancaPb: inteiroOuNuloTolerante(x.confianca_pb),
          pedidosJuntos: inteiro(x.pedidos_juntos),
        };
      }),
      upsell: lista(v.upsell).map((c) => {
        const x = obj(c);
        return {
          nome: texto(x.nome),
          nomeOferta: texto(x.nome_oferta),
          diferencaCentavos: inteiro(x.diferenca_centavos),
        };
      }),
    },
    recompra: {
      clientesComPedido: inteiro(r.clientes_com_pedido),
      clientesRecorrentes: inteiro(r.clientes_recorrentes),
      retencaoPb: inteiroOuNuloTolerante(r.retencao_pb),
      intervaloMedioDias:
        r.intervalo_medio_dias === null || r.intervalo_medio_dias === undefined
          ? null
          : typeof r.intervalo_medio_dias === 'number'
            ? r.intervalo_medio_dias
            : falhaForma(),
      emAtraso: lista(r.em_atraso).length,
    },
    ritmoMeta: lista(o.ritmo_meta).map((m) => {
      const x = obj(m);
      return {
        metaId: texto(x.meta_id),
        nome: texto(x.nome),
        categoria: texto(x.categoria),
        alvo: inteiro(x.alvo),
        realizado: inteiro(x.realizado),
        previstoAteHoje: inteiro(x.previsto_ate_hoje),
        projecaoLinear: inteiroOuNuloTolerante(x.projecao_linear),
        situacao: texto(x.situacao),
      };
    }),
    oportunidades: lista(o.oportunidades_estoque).map((m) => {
      const x = obj(m);
      return {
        produtoId: texto(x.produto_id),
        nome: texto(x.nome),
        livreUnidades: inteiro(x.livre_unidades),
        margemBrutaPb: inteiroOuNuloTolerante(x.margem_bruta_pb),
      };
    }),
    campanhas: lista(o.campanhas).map((m) => {
      const x = obj(m);
      return {
        id: texto(x.campanha_id),
        titulo: texto(x.titulo),
        janelaDias: inteiro(x.janela_dias),
        pedidosAntes: inteiro(x.pedidos_antes),
        pedidosDepois: inteiro(x.pedidos_depois),
        pedidosComEvidencia:
          x.pedidos_com_evidencia === undefined ? 0 : inteiro(x.pedidos_com_evidencia),
        vendasAtribuidasCentavos:
          x.vendas_atribuidas_centavos === undefined ? 0 : inteiro(x.vendas_atribuidas_centavos),
        leitura: texto(x.leitura),
      };
    }),
  };
}
const falhaForma = (): never => {
  throw new Error('forma inesperada');
};

// ---------- F01: Estúdio de copy (resultado calculado pelo servidor) ----------
export interface ResultadoEstudio {
  disponivel: boolean;
  faltantes: string[];
  aviso: string | null;
  partes: { rotulo: string; texto: string }[];
  texto: string;
  limite: number;
  caracteres: number;
  dadosUsados: string[];
  variacoes: { tom: string; texto: string; disponivel: boolean }[];
  revisao: { aprovado: boolean; problemas: string[] } | null;
}
export function validarResultadoEstudio(bruto: unknown): ResultadoEstudio {
  const o = obj(bruto);
  const disponivel = o.disponivel === true;
  const partes = (v: unknown) =>
    Array.isArray(v)
      ? v.map((p) => {
          const x = obj(p);
          return { rotulo: texto(x.rotulo), texto: texto(x.texto) };
        })
      : [];
  return {
    disponivel,
    faltantes: Array.isArray(o.faltantes) ? o.faltantes.map(texto) : [],
    aviso: textoOuNulo(o.aviso ?? null),
    partes: partes(o.partes),
    texto: o.texto === undefined ? '' : texto(o.texto),
    limite: o.limite === undefined ? 0 : inteiro(o.limite),
    caracteres: o.caracteres === undefined ? 0 : inteiro(o.caracteres),
    dadosUsados: Array.isArray(o.dados_usados) ? o.dados_usados.map(texto) : [],
    variacoes: Array.isArray(o.variacoes)
      ? o.variacoes.map((v) => {
          const x = obj(v);
          return {
            tom: texto(x.tom),
            texto: x.texto === undefined ? '' : texto(x.texto),
            disponivel: x.disponivel === true,
          };
        })
      : [],
    revisao:
      o.acao === 'revisar'
        ? { aprovado: o.aprovado === true, problemas: lista(o.problemas).map(texto) }
        : null,
  };
}

export interface HistoricoAutomacao {
  porStatus: Record<string, number>;
  interrompidas: number;
  tarefas: {
    id: string;
    tipo: string;
    status: string;
    tentativas: number;
    maxTentativas: number;
    atualizadoEm: number;
    comErro: boolean;
    interrompida: boolean;
  }[];
}
export function validarHistoricoAutomacao(bruto: unknown): HistoricoAutomacao {
  const o = obj(bruto);
  const porStatus: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj(o.por_status))) porStatus[k] = inteiro(v);
  return {
    porStatus,
    interrompidas: inteiro(o.interrompidas),
    tarefas: lista(o.tarefas).map((t) => {
      const x = obj(t);
      return {
        id: texto(x.id),
        tipo: texto(x.tipo),
        status: texto(x.status),
        tentativas: inteiro(x.tentativas),
        maxTentativas: inteiro(x.max_tentativas),
        atualizadoEm: inteiro(x.atualizado_em),
        comErro: x.com_erro === true,
        interrompida: x.interrompida === true,
      };
    }),
  };
}

export function validarUrlTemporaria(bruto: unknown): { url: string; tipo: 'imagem' | 'video' } {
  const o = obj(bruto);
  const tipo = texto(o.tipo);
  const url = texto(o.url);
  if ((tipo !== 'imagem' && tipo !== 'video') || !/^https:\/\//.test(url)) throw new Error('forma');
  return { url, tipo };
}

export interface RotinaAgenda {
  id: string;
  tipo: 'tarefa' | 'lembrete';
  titulo: string;
  frequencia: string;
  intervalo: number;
  inicio: string;
  fim: string | null;
  antecedenciaDias: number | null;
  estado: 'ativa' | 'pausada' | 'encerrada';
  versao: number;
  ocorrencias: { data: string; situacao: string; lembrarEm: string | null }[];
}
export const validarRotinas = (bruto: unknown): RotinaAgenda[] =>
  lista(obj(bruto).rotinas).map((r) => {
    const x = obj(r);
    const tipo = texto(x.tipo);
    const estado = texto(x.estado);
    if (tipo !== 'tarefa' && tipo !== 'lembrete') throw new Error('tipo');
    if (estado !== 'ativa' && estado !== 'pausada' && estado !== 'encerrada')
      throw new Error('estado');
    return {
      id: texto(x.id),
      tipo,
      titulo: texto(x.titulo),
      frequencia: texto(x.frequencia),
      intervalo: inteiro(x.intervalo),
      inicio: texto(x.inicio),
      fim: textoOuNulo(x.fim ?? null),
      antecedenciaDias: inteiroOuNuloTolerante(x.antecedencia_dias),
      estado,
      versao: inteiro(x.versao),
      ocorrencias: lista(x.ocorrencias).map((o) => ({
        data: texto(obj(o).data),
        situacao: texto(obj(o).situacao),
        lembrarEm: textoOuNulo(obj(o).lembrar_em ?? null),
      })),
    };
  });

export interface MetricasSociais {
  totalRealAlcance: number | null;
  registros: number;
  simulados: number;
  aviso: string;
}
export function validarMetricasSociais(bruto: unknown): MetricasSociais {
  const o = obj(bruto);
  const real = o.total_real === null || o.total_real === undefined ? null : obj(o.total_real);
  const itens = lista(o.metricas ?? []).map((m) => obj(m));
  return {
    totalRealAlcance: real ? inteiro(real.alcance) : null,
    registros: itens.length,
    simulados: itens.filter((m) => m.origem !== 'api').length,
    aviso: texto(o.aviso),
  };
}
export const validarTendencias = (bruto: unknown): { disponivel: boolean; explicacao: string } => {
  const o = obj(bruto);
  return { disponivel: o.disponivel === true, explicacao: texto(o.explicacao) };
};

/**
 * Histórico de atividades (`GET /api/auditoria`, `auditoria:ler`). Só campos estruturais: quem
 * (tipo), o quê, sobre qual tipo de registro e por qual canal. O identificador de quem agiu e do
 * registro NÃO é lido nem exibido (privacidade): a rota o devolve, o validador o descarta.
 */
export interface AtividadeRegistrada {
  id: string;
  ocorridoEm: number;
  ator: string;
  acao: string;
  entidade: string;
  fonte: string;
}
export function validarAtividades(bruto: unknown): AtividadeRegistrada[] {
  return lista(obj(bruto).registros).map((r) => {
    const x = obj(r);
    return {
      id: texto(x.id),
      ocorridoEm: inteiro(x.ocorrido_em),
      ator: texto(x.ator_tipo),
      acao: texto(x.acao),
      entidade: texto(x.entidade),
      // O servidor devolve `fonte: null` em ações internas (ex.: consolidação de grupo).
      fonte: x.fonte === null || x.fonte === undefined ? 'não informada' : texto(x.fonte),
    };
  });
}

/**
 * Detalhe de uma entrega (`GET /api/entregas/:id`, `pedidos:ler`). Proteções por perfil, aplicadas
 * AQUI além do servidor: a evidência (texto livre) só para quem vê texto livre; valores e fatos de
 * faturamento só para quem vê valores. Identificadores internos (proposta, movimento, reserva) são
 * descartados.
 */
export interface DetalheEntrega {
  id: string;
  dataEfetiva: string;
  evidencia: string | null;
  regularizacao: boolean;
  itens: {
    id: string;
    pedidoItemId: string;
    loteId: string | null;
    quantidade: number;
    valorCentavos: number | null;
  }[];
  faturamento: { id: string; tipo: string; competencia: string; valorCentavos: number }[] | null;
}
export const criarValidadorEntrega =
  (opcoes: { texto: boolean; valores: boolean }) =>
  (bruto: unknown): DetalheEntrega => {
    const o = obj(bruto);
    const e = obj(o.entrega);
    return {
      id: texto(e.id),
      dataEfetiva: texto(e.data_efetiva),
      evidencia: opcoes.texto ? textoOuNulo(e.evidencia) : null,
      regularizacao: textoOuNulo(e.ocorrencia_id) !== null,
      itens: lista(o.itens).map((i) => {
        const x = obj(i);
        return {
          id: texto(x.id),
          pedidoItemId: texto(x.pedido_item_id),
          loteId: textoOuNulo(x.lote_id),
          quantidade: inteiro(x.quantidade),
          valorCentavos: opcoes.valores ? inteiro(x.valor_centavos) : null,
        };
      }),
      faturamento: opcoes.valores
        ? lista(o.faturamento).map((f) => {
            const x = obj(f);
            return {
              id: texto(x.id),
              tipo: texto(x.tipo),
              competencia: texto(x.competencia),
              valorCentavos: inteiro(x.valor_centavos),
            };
          })
        : null,
    };
  };

/** Resumo do WhatsApp (`GET /api/social/whatsapp/resumo`, `clientes:ler`): só contagens, nenhum valor em reais. */
export interface ResumoWhatsapp {
  total: number;
  janelaAberta: number;
  atendimentoHumano: number;
  entrega: { status: string; quantidade: number }[];
  cobraveis: { categoria: string; quantidade: number }[];
  observacao: string;
}
export function validarResumoWhatsapp(bruto: unknown): ResumoWhatsapp {
  const o = obj(bruto);
  const c = obj(o.conversas);
  return {
    total: inteiro(c.total),
    janelaAberta: inteiro(c.janela_aberta),
    atendimentoHumano: inteiro(c.atendimento_humano),
    entrega: Object.entries(obj(o.entrega)).map(([status, n]) => ({
      status,
      quantidade: inteiro(n),
    })),
    cobraveis: lista(o.mensagens_cobraveis_30_dias).map((m) => {
      const x = obj(m);
      return { categoria: texto(x.categoria), quantidade: inteiro(x.quantidade) };
    }),
    observacao: texto(o.observacao),
  };
}

/** Limites das sugestões automáticas (`GET /api/automacao/limites`). `ativo=false` = regra desligada. */
export interface LimiteAutomatico {
  chave: string;
  unidade: string;
  valor: number | null;
  versao: number | null;
  ativo: boolean;
}
export function validarLimitesAutomaticos(bruto: unknown): LimiteAutomatico[] {
  return lista(obj(bruto).limites).map((l) => {
    const x = obj(l);
    return {
      chave: texto(x.chave),
      unidade: texto(x.unidade),
      valor: x.valor === null || x.valor === undefined ? null : inteiro(x.valor),
      versao: x.versao === null || x.versao === undefined ? null : inteiro(x.versao),
      ativo: x.ativo === true,
    };
  });
}
