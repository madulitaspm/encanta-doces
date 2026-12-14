import { inteiro, inteiroOuNulo, lista, obj, texto } from './validadores';

export const TIPOS_CHAMADO = ['bug', 'sugestao', 'reclamacao', 'duvida'] as const;
export const STATUS_CHAMADO = [
  'aberto',
  'em_analise',
  'respondido',
  'resolvido',
  'descartado',
] as const;
export const PRIORIDADES_CHAMADO = ['baixa', 'normal', 'alta', 'urgente'] as const;
export type TipoChamado = (typeof TIPOS_CHAMADO)[number];
export type StatusChamado = (typeof STATUS_CHAMADO)[number];
export type PrioridadeChamado = (typeof PRIORIDADES_CHAMADO)[number];

function um<T extends string>(v: unknown, validos: readonly T[]): T {
  if (typeof v === 'string' && (validos as readonly string[]).includes(v)) return v as T;
  throw new Error('valor fora do contrato');
}

export interface ChamadoResumo {
  id: string;
  tipo: TipoChamado;
  titulo: string;
  status: StatusChamado;
  prioridade: PrioridadeChamado;
  atualizadoEm: number;
  empresa: string | null;
}
export interface ChamadoDetalhe extends ChamadoResumo {
  descricao: string;
  criadoEm: number;
  respostas: { id: string; autoria: 'usuario' | 'fundadora'; texto: string; criadoEm: number }[];
}

const resumo = (bruto: unknown): ChamadoResumo => {
  const x = obj(bruto);
  return {
    id: texto(x.id),
    tipo: um(x.tipo, TIPOS_CHAMADO),
    titulo: texto(x.titulo),
    status: um(x.status, STATUS_CHAMADO),
    prioridade: um(x.prioridade, PRIORIDADES_CHAMADO),
    atualizadoEm: inteiro(x.atualizado_em),
    empresa: typeof x.empresa === 'string' ? x.empresa : null,
  };
};

export const validarChamados = (b: unknown): ChamadoResumo[] => lista(obj(b).chamados).map(resumo);

export function validarChamadoDetalhe(b: unknown): ChamadoDetalhe {
  const x = obj(b);
  return {
    ...resumo(x),
    descricao: texto(x.descricao),
    criadoEm: inteiro(x.criado_em),
    respostas: lista(x.respostas).map((r) => {
      const y = obj(r);
      return {
        id: texto(y.id),
        autoria: um(y.autoria, ['usuario', 'fundadora'] as const),
        texto: texto(y.texto),
        criadoEm: inteiro(y.criado_em),
      };
    }),
  };
}

export interface ResumoAdmin {
  diaUtc: string;
  empresas: number;
  usuariosAtivos: number;
  usuariosInativos: number;
  chamadosPorStatus: Record<string, number>;
  iaHoje: { chamadas: number; neuronsReservados: number; neuronsEstimados: number };
}
export function validarResumoAdmin(b: unknown): ResumoAdmin {
  const x = obj(b);
  const ia = obj(x.ia_hoje);
  return {
    diaUtc: texto(x.dia_utc),
    empresas: inteiro(x.empresas),
    usuariosAtivos: inteiro(x.usuarios_ativos),
    usuariosInativos: inteiro(x.usuarios_inativos),
    chamadosPorStatus: Object.fromEntries(
      Object.entries(obj(x.chamados_por_status)).map(([k, v]) => [k, inteiro(v)]),
    ),
    iaHoje: {
      chamadas: inteiro(ia.chamadas),
      neuronsReservados: inteiro(ia.neurons_reservados),
      neuronsEstimados: inteiro(ia.neurons_estimados),
    },
  };
}

export interface EmpresaAdmin {
  id: string;
  nome: string;
  tema: string;
  usuariosAtivos: number;
  chamadosAbertos: number;
  neuronsHoje: number;
  cotaNeuronsDia: number | null;
}
export const validarEmpresasAdmin = (b: unknown): EmpresaAdmin[] =>
  lista(obj(b).empresas).map((e) => {
    const x = obj(e);
    return {
      id: texto(x.id),
      nome: texto(x.nome),
      tema: texto(x.tema),
      usuariosAtivos: inteiro(x.usuarios_ativos),
      chamadosAbertos: inteiro(x.chamados_abertos),
      neuronsHoje: inteiro(x.neurons_hoje),
      cotaNeuronsDia: inteiroOuNulo(x.cota_neurons_dia),
    };
  });

export const validarOk = (b: unknown): true => {
  if (obj(b).ok !== true && typeof obj(b).id !== 'string') throw new Error('resposta inesperada');
  return true;
};
