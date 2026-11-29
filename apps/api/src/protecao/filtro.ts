import { createMiddleware } from 'hono/factory';
import type { Context } from 'hono';
import type { Env, Configuracao } from '../config';
import type { PrincipalUsuario } from '../auth/rbac';
import {
  ehCampoDeCliente,
  ehCampoDePrecoDeVenda,
  ehCampoDeTextoLivre,
  politicaDoPerfil,
  semRestricao,
  type Politica,
} from './politica';

/**
 * Filtro CENTRALIZADO de saída (N4/N6; C2/C3). Toda resposta `/api/*` passa por aqui, depois do
 * handler e antes de sair do servidor:
 *  - o perfil vem do usuário autenticado no servidor (nunca de cabeçalho ou corpo);
 *  - a política é FIXA por perfil (`politica.ts`), independente das permissões do RBAC;
 *  - campos protegidos são REMOVIDOS (não mascarados) em qualquer profundidade, inclusive dentro de
 *    JSON serializado em texto;
 *  - NEGAÇÃO POR PADRÃO: resposta de perfil restrito que não seja JSON válido, rota que respondeu
 *    sem usuário identificado, ou qualquer falha na projeção → 500 genérico, sem dado nenhum.
 */
type Ambiente = { Bindings: Env; Variables: { config: Configuracao; usuario?: PrincipalUsuario } };
type C = Context<Ambiente>;

export class ErroProtecao extends Error {}

const PROFUNDIDADE_MAXIMA = 40;

/**
 * Exceções OPERACIONAIS ao filtro de texto livre (N6): campos de nome genérico que, nestas rotas,
 * são dados de estoque/produção (não de cliente/compromisso) e que o perfil Produção precisa ver.
 * Cada exceção é (rota registrada, caminho). Nada fora desta lista escapa.
 */
export const EXCECOES_OPERACIONAIS: readonly { rota: string; caminho: string }[] = [
  { rota: '/api/estoque/movimentos', caminho: 'movimentos[].motivo' },
  { rota: '/api/estoque/movimentos', caminho: 'movimentos[].evidencia' },
  { rota: '/api/estoque/lotes/:id', caminho: 'movimentos[].motivo' },
  { rota: '/api/estoque/lotes/:id', caminho: 'movimentos[].evidencia' },
  { rota: '/api/estoque/lotes/:id', caminho: 'confirmacoes[].evidencia' },
  { rota: '/api/producoes', caminho: 'producoes[].evidencia' },
  { rota: '/api/producoes/:id', caminho: 'producao.evidencia' },
  { rota: '/api/alertas', caminho: 'alertas[].detalhes' },
];

const excecao = (rota: string, caminho: string) =>
  EXCECOES_OPERACIONAIS.some((e) => e.rota === rota && e.caminho === caminho);

export interface ContextoProjecao {
  /** Rota registrada (ex.: `/api/pedidos/:id`), para as exceções operacionais. */
  rota: string;
  /** Respostas de erro não carregam dados da empresa: valem só as regras de cliente e preço. */
  sucesso: boolean;
}

/**
 * ÚNICA função de projeção. Devolve uma CÓPIA sem os campos que a política não permite.
 * Lança `ErroProtecao` se não conseguir garantir a projeção (profundidade, tipo inesperado).
 */
export function projetar(
  valor: unknown,
  politica: Politica,
  ctx: ContextoProjecao,
  caminho = '',
  nivel = 0,
): unknown {
  if (nivel > PROFUNDIDADE_MAXIMA) throw new ErroProtecao('profundidade');
  if (valor === null || typeof valor === 'number' || typeof valor === 'boolean') return valor;
  if (typeof valor === 'string') return projetarTexto(valor, politica, ctx, caminho, nivel);
  if (Array.isArray(valor))
    return valor.map((x) => projetar(x, politica, ctx, `${caminho}[]`, nivel + 1));
  if (typeof valor === 'object') {
    const saida: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(valor as Record<string, unknown>)) {
      if (!politica.cliente && ehCampoDeCliente(k)) continue;
      if (!politica.precoDeVenda && ehCampoDePrecoDeVenda(k)) continue;
      const cam = caminho ? `${caminho}.${k}` : k;
      if (!politica.textoLivre && ctx.sucesso && ehCampoDeTextoLivre(k) && !excecao(ctx.rota, cam))
        continue;
      saida[k] = projetar(x, politica, ctx, cam, nivel + 1);
    }
    return saida;
  }
  // undefined, bigint, função, símbolo: nada disso existe em JSON válido → não passa.
  throw new ErroProtecao('tipo');
}

/** Texto que é JSON de objeto/lista (coluna JSON em D1) é projetado por dentro e reserializado. */
function projetarTexto(
  s: string,
  politica: Politica,
  ctx: ContextoProjecao,
  caminho: string,
  nivel: number,
): string {
  const t = s.trimStart();
  if (t[0] !== '{' && t[0] !== '[') return s;
  let interno: unknown;
  try {
    interno = JSON.parse(s);
  } catch {
    return s;
  }
  if (interno === null || typeof interno !== 'object') return s;
  return JSON.stringify(projetar(interno, politica, ctx, caminho, nivel + 1));
}

const rotaRegistrada = (c: C): string => {
  const finais = c.req.matchedRoutes.filter((r) => r.method !== 'ALL');
  return finais.length ? finais[finais.length - 1]!.path : c.req.path;
};

const ROTAS_SEM_USUARIO = new Set(['/api/saude']);

const corpoGenerico = (status: number, erro: string) =>
  new Response(JSON.stringify({ erro }), {
    status,
    headers: { 'content-type': 'application/json; charset=UTF-8' },
  });

/**
 * Filtro global. Registrar ANTES das rotas. Perfil sem restrição (proprietária) passa direto.
 */
export const filtroDeSaida = () =>
  createMiddleware<Ambiente>(async (c, next) => {
    await next();
    const usuario = c.get('usuario');
    const res = c.res;
    if (!usuario) {
      // Sem usuário só saem: a rota pública de saúde, ou erros (401/404/503…) com corpo gerado pelo código.
      if (ROTAS_SEM_USUARIO.has(c.req.path) || res.status >= 400) return;
      c.res = corpoGenerico(500, 'PROTECAO_SEM_PERFIL');
      return;
    }
    const politica = politicaDoPerfil(usuario.perfil);
    if (semRestricao(politica)) return;
    try {
      const tipo = res.headers.get('content-type') ?? '';
      if (res.body === null && res.status < 300 && res.status !== 204)
        throw new ErroProtecao('sem corpo');
      if (res.body === null) return;
      if (!/^application\/json\b/i.test(tipo)) throw new ErroProtecao('nao-json');
      const bruto = JSON.parse(await res.clone().text()) as unknown;
      const limpo = projetar(bruto, politica, {
        rota: rotaRegistrada(c),
        sucesso: res.status < 400,
      });
      const cabecalhos = new Headers(res.headers);
      cabecalhos.delete('content-length');
      c.res = new Response(JSON.stringify(limpo), { status: res.status, headers: cabecalhos });
    } catch (e) {
      console.error('protecao falhou', e instanceof Error ? e.message : String(e));
      c.res = corpoGenerico(500, 'PROTECAO_FALHOU');
    }
  });
