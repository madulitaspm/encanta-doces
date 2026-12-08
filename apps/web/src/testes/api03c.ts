import { contrato } from './contratos';
import type { ApiFalsa } from './apoio';
import { USUARIOS_DEV } from './apoio';

/**
 * API da Fase 03C para testes de interface: serve as respostas REAIS capturadas do Worker
 * (`contratos/03c/*.json`), por perfil. Nada é escrito à mão: cada resposta é a que o servidor
 * real devolveu àquele perfil (inclusive os 403 e os campos que ele AINDA envia a Produção).
 */
type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const g = <T = Obj>(nome: string) => contrato<T>(`03c/${nome}`);

const existe = (nome: string): boolean => {
  try {
    g(nome);
    return true;
  } catch {
    return false;
  }
};

const resposta = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

export interface Api03c {
  fetch: typeof fetch;
  /** Substitui a resposta de uma rota (caminho exato, sem query) até o fim do teste. */
  sobrescrever: (caminho: string, corpo: unknown, status?: number) => void;
}

/** IDs reais usados nas capturas (para os testes montarem endereços). */
export const IDS = {
  pedido: () => (g('pedido-detalhe-proprietaria').corpo.pedido as Obj).id as string,
  conta: () => (g('fin-conta-detalhe').corpo.conta as Obj).id as string,
  titulo: () => (g('fin-titulo-detalhe').corpo.titulo as Obj).id as string,
  receita: () => (g('receita-detalhe-proprietaria').corpo.receita as Obj).id as string,
  producao: () => (g('producao-detalhe-proprietaria').corpo.producao as Obj).id as string,
  lote: () => (g('estoque-lote-detalhe').corpo.lote as Obj).id as string,
};

export function criarApi03c(base: ApiFalsa): Api03c {
  const trocas = new Map<string, { corpo: unknown; status: number }>();

  const rotas: [RegExp, (perfil: string, m: RegExpExecArray) => string | null][] = [
    [/^\/api\/pedidos$/, (p) => `pedidos-lista-${p}`],
    [
      /^\/api\/pedidos\/([^/]+)$/,
      (p, m) => (m[1] === IDS.pedido() ? `pedido-detalhe-${p}` : 'pedido-inexistente'),
    ],
    // Detalhe de entrega: sem contrato capturado; só responde quando o teste o define (sobrescrever).
    [/^\/api\/entregas\/([^/]+)$/, () => null],
    [/^\/api\/financeiro\/contas$/, (p) => `fin-contas-${p}`],
    [
      /^\/api\/financeiro\/contas\/([^/]+)$/,
      (p) => (p === 'proprietaria' ? 'fin-conta-detalhe' : 'fin-contas-producao'),
    ],
    [/^\/api\/financeiro\/titulos$/, (p) => `fin-titulos-${p}`],
    [
      /^\/api\/financeiro\/titulos\/([^/]+)$/,
      (p) => (p === 'proprietaria' ? 'fin-titulo-detalhe' : 'fin-titulos-producao'),
    ],
    [/^\/api\/financeiro\/movimentos$/, (p) => `fin-movimentos-${p}`],
    [/^\/api\/memoria\/receitas$/, (p) => `receitas-lista-${p}`],
    [/^\/api\/memoria\/receitas\/([^/]+)$/, (p) => `receita-detalhe-${p}`],
    [
      /^\/api\/memoria\/insumos$/,
      (p) =>
        p === 'proprietaria' || p === 'producao'
          ? 'insumos-lista-proprietaria'
          : 'receitas-lista-atendimento',
    ],
    [/^\/api\/producoes$/, (p) => `producoes-lista-${p}`],
    [/^\/api\/producoes\/([^/]+)$/, (p) => `producao-detalhe-${p}`],
    [/^\/api\/estoque$/, (p) => `estoque-${p}`],
    [/^\/api\/estoque\/lotes$/, (p) => `estoque-lotes-${p}`],
    [
      /^\/api\/estoque\/lotes\/([^/]+)$/,
      (p) =>
        p === 'producao'
          ? 'estoque-lote-detalhe-producao'
          : p === 'proprietaria'
            ? 'estoque-lote-detalhe'
            : 'estoque-atendimento',
    ],
    [/^\/api\/estoque\/movimentos$/, (p) => `estoque-movimentos-${p}`],
  ];

  const falso = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada), 'http://localhost');
    const alvo = rotas.find(([re]) => re.test(url.pathname));
    if (!alvo) return base.fetch(entrada, init);

    const cab: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => (cab[k] = v));
    const usuario = cab['x-dev-usuario'] ?? null;
    base.chamadas.push({
      caminho: url.pathname + url.search,
      usuario,
      metodo: init?.method ?? 'GET',
      cabecalhos: cab,
    });
    const perfil = usuario ? USUARIOS_DEV[usuario] : undefined;
    if (!perfil) return resposta(401, { erro: 'NAO_AUTENTICADO' });
    const troca = trocas.get(url.pathname);
    if (troca) return resposta(troca.status, troca.corpo);
    const nome = alvo[1](perfil, alvo[0].exec(url.pathname) as RegExpExecArray);
    if (nome === null || !existe(nome)) return resposta(403, { erro: 'SEM_PERMISSAO' });
    const c = g(nome);
    return resposta(c.status, c.corpo);
  }) as typeof fetch;

  return {
    fetch: falso,
    sobrescrever: (caminho, corpo, status = 200) => {
      trocas.set(caminho, { corpo, status });
    },
  };
}
