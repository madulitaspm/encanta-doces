import { inteiro, lista, obj, texto, textoOuNulo } from './validadores';

/**
 * Validadores da Fase 03D (Informar e acompanhamento). Devolvem só o que a interface usa; o texto
 * do servidor (mensagens, conteúdo enviado) nunca é copiado para a tela.
 */
export interface EntradaCriada {
  entradaId: string;
  /** `true` quando o servidor reconheceu a mesma chave de repetição (nada foi duplicado). */
  reenvio: boolean;
  /** Entradas anteriores com o mesmo conteúdo (indício de repetição; só avisa, nunca bloqueia). */
  possivelReenvioDe: string[];
}

export function validarEntradaCriada(bruto: unknown): EntradaCriada {
  const o = obj(bruto);
  const entradaId = texto(o.entrada_id);
  if (entradaId === '') throw new Error('entrada sem identificador');
  return {
    entradaId,
    reenvio: o.reenvio === true,
    possivelReenvioDe: Array.isArray(o.possivel_reenvio_de)
      ? o.possivel_reenvio_de.filter((x): x is string => typeof x === 'string')
      : [],
  };
}

export type StatusEntrada = 'recebida' | 'processada' | 'falhou';

export interface EntradaAcompanhada {
  id: string;
  status: StatusEntrada;
  /** Interpretação por IA SIMULADA (só em teste); nunca é dado real. */
  simulacao: boolean;
  recebidaEm: number;
  /** Só o CÓDIGO do erro (ex.: INTERPRETACAO_INDISPONIVEL); o texto do servidor não passa. */
  erroCodigo: string | null;
  grupo: {
    id: string;
    titulo: string;
    perguntas: string[];
    /** Perfil restrito recebe só a QUANTIDADE (as perguntas ficam com quem decide). */
    quantidadePerguntas: number;
  } | null;
}

export function validarEntradaAcompanhada(bruto: unknown): EntradaAcompanhada {
  const o = obj(bruto);
  const e = obj(o.entrada);
  const status = texto(e.status);
  if (status !== 'recebida' && status !== 'processada' && status !== 'falhou')
    throw new Error('status de entrada desconhecido');
  const erro = textoOuNulo(e.erro);
  const codigo = erro === null ? null : (/^[A-Z][A-Z0-9_]{2,60}/.exec(erro)?.[0] ?? 'ERRO');
  const g = o.grupo === null || o.grupo === undefined ? null : obj(o.grupo);
  return {
    id: texto(e.id),
    status,
    simulacao: e.simulacao === 1 || e.simulacao === true,
    recebidaEm: inteiro(e.recebida_em),
    erroCodigo: codigo,
    grupo: g
      ? {
          id: texto(g.id),
          titulo: texto(g.titulo),
          perguntas: lista(g.perguntas).filter((x): x is string => typeof x === 'string'),
          quantidadePerguntas:
            typeof g.quantidade_perguntas === 'number' && Number.isInteger(g.quantidade_perguntas)
              ? g.quantidade_perguntas
              : lista(g.perguntas).length,
        }
      : null,
  };
}

export interface Fornecedor {
  id: string;
  nome: string;
}
/** Fornecedores para seletores: só identificador e nome (contato e condições não entram). */
export const validarFornecedores = (bruto: unknown): Fornecedor[] =>
  lista(obj(bruto).fornecedores).map((f) => {
    const x = obj(f);
    return { id: texto(x.id), nome: texto(x.nome) };
  });
