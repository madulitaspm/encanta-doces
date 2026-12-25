import { createMiddleware } from 'hono/factory';
import type { Context } from 'hono';
import type { Env, Configuracao } from '../config';
import type { PrincipalUsuario } from '../auth/rbac';
import { INVENTARIO_DE_ROTAS } from './inventario';
import {
  classeDaChave,
  ehEstruturado,
  numeroPermitido,
  TEXTO_DE_DOMINIO_POR_ROTA,
  valorTextualValido,
} from './classificacao';
import {
  ehCampoDeCliente,
  ehCampoDePrecoDeVenda,
  ehCampoDeTextoLivre,
  politicaDoPerfil,
  semRestricao,
  type Politica,
} from './politica';

/**
 * Filtro CENTRALIZADO de saída (N4/N6; C2/C3; Auditoria 017). Toda resposta `/api/*` passa por
 * aqui, depois do handler e antes de sair do servidor:
 *  - o perfil vem do usuário autenticado no servidor (nunca de cabeçalho ou corpo);
 *  - a política é FIXA por perfil (`politica.ts`), independente das permissões do RBAC;
 *  - campos protegidos são REMOVIDOS (não mascarados) em qualquer profundidade, inclusive dentro de
 *    JSON serializado em texto;
 *  - PROJEÇÃO EXPLÍCITA (A017-01): para perfil restrito, texto só sai se a chave estiver
 *    classificada (`classificacao.ts`); texto livre e colunas novas são descartados;
 *  - ERROS (A017-03): corpo de erro de perfil restrito é reduzido a um esquema fechado (código e
 *    campos estruturados), sem `detalhes`, mensagens nem eco de entrada;
 *  - NEGAÇÃO POR PADRÃO EM EXECUÇÃO (A017-04): rota que não está no inventário, resposta não-JSON,
 *    rota sem usuário identificado ou qualquer falha na projeção → 500 genérico, sem dado nenhum.
 */
type Ambiente = { Bindings: Env; Variables: { config: Configuracao; usuario?: PrincipalUsuario } };
type C = Context<Ambiente>;

export class ErroProtecao extends Error {}

const PROFUNDIDADE_MAXIMA = 40;

/**
 * Único objeto que continua liberado a perfis restritos entre as 8 exceções da Auditoria 016: o
 * `detalhes` ESTRUTURADO dos alertas de estoque (as outras 7 eram texto livre e foram bloqueadas;
 * ver `CLASSIFICACAO_DAS_EXCECOES`).
 */
export const EXCECOES_OPERACIONAIS: readonly { rota: string; caminho: string }[] = [
  { rota: '/api/alertas', caminho: 'alertas[].detalhes' },
];

const excecao = (rota: string, caminho: string) =>
  EXCECOES_OPERACIONAIS.some((e) => e.rota === rota && e.caminho === caminho);

export interface ContextoProjecao {
  /** Rota registrada (ex.: `/api/pedidos/:id`). */
  rota: string;
  /** Perfil de quem recebe (decide os números financeiros permitidos); ausente = o mais restrito. */
  perfil?: string;
}

const numerico = (v: unknown): boolean =>
  typeof v === 'number' || (Array.isArray(v) && v.some((e) => typeof e === 'number'));

const textual = (v: unknown): boolean =>
  typeof v === 'string' || (Array.isArray(v) && v.some((e) => typeof e === 'string'));

/** `true` se um valor TEXTUAL com esta chave pode sair para o perfil (lista positiva). */
function chaveTextualPermitida(chave: string, politica: Politica, ctx: ContextoProjecao): boolean {
  if (politica.cliente && ehCampoDeCliente(chave)) return true;
  if (classeDaChave(chave) !== null || ehEstruturado(chave)) return true;
  return TEXTO_DE_DOMINIO_POR_ROTA[ctx.rota]?.includes(chave) ?? false;
}

const TITULO_SEGURO = /^Proposta: [a-z0-9_.,\s-]{1,300}$/;

function valorDeDominioOuClasseValido(
  chave: string,
  valor: unknown,
  politica: Politica,
  ctx: ContextoProjecao,
): boolean {
  if (politica.cliente && ehCampoDeCliente(chave)) {
    // dado de cliente de quem pode vê-lo: só confere tamanho e ausência de controle
    return (Array.isArray(valor) ? valor : [valor]).every(
      (v) => typeof v !== 'string' || v.length <= 4000,
    );
  }
  if (classeDaChave(chave) !== null || ehEstruturado(chave))
    return valorTextualValido(chave, valor);
  if (TEXTO_DE_DOMINIO_POR_ROTA[ctx.rota]?.includes(chave)) {
    const itens = Array.isArray(valor) ? valor : [valor];
    if (chave === 'titulo')
      return itens.every((v) => typeof v === 'string' && TITULO_SEGURO.test(v));
    return itens.every((v) => typeof v !== 'string' || v.length <= 20_000);
  }
  return false;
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
    const restrito = !semRestricao(politica);
    const saida: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(valor as Record<string, unknown>)) {
      if (!politica.cliente && ehCampoDeCliente(k)) continue;
      if (!politica.precoDeVenda && ehCampoDePrecoDeVenda(k)) continue;
      const cam = caminho ? `${caminho}.${k}` : k;
      if (!politica.textoLivre && ehCampoDeTextoLivre(k) && !excecao(ctx.rota, cam)) continue;
      if (restrito && textual(x)) {
        if (!chaveTextualPermitida(k, politica, ctx)) continue;
        // A018-01: a classe é conferida no VALOR (forma esperada), não só no nome da chave.
        if (!valorDeDominioOuClasseValido(k, x, politica, ctx)) continue;
      }
      // A018-01: números também só saem se a chave estiver classificada para o perfil.
      if (restrito && numerico(x) && !numeroPermitido(k, ctx.perfil)) continue;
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

/**
 * C2: versão para o CONTEXTO DO GUARDIÃO. Remove só os campos PROTEGIDOS (mesma lista e mesmas
 * funções de nome da projeção de saída), sem a lista positiva de textos, porque o guardião precisa
 * dos dados operacionais. Tolerante a tipos de domínio (bigint, instâncias): só objetos simples,
 * listas e JSON em texto são percorridos; o resto passa intacto.
 */
export function removerCampos(valor: unknown, politica: Politica, nivel = 0): unknown {
  if (nivel > PROFUNDIDADE_MAXIMA) throw new ErroProtecao('profundidade');
  if (typeof valor === 'string') {
    const t = valor.trimStart();
    if (t[0] !== '{' && t[0] !== '[') return valor;
    try {
      const interno: unknown = JSON.parse(valor);
      return interno !== null && typeof interno === 'object'
        ? JSON.stringify(removerCampos(interno, politica, nivel + 1))
        : valor;
    } catch {
      return valor;
    }
  }
  if (Array.isArray(valor)) return valor.map((x) => removerCampos(x, politica, nivel + 1));
  if (
    valor !== null &&
    typeof valor === 'object' &&
    Object.getPrototypeOf(valor) === Object.prototype
  ) {
    const saida: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(valor as Record<string, unknown>)) {
      if (!politica.cliente && ehCampoDeCliente(k)) continue;
      if (!politica.precoDeVenda && ehCampoDePrecoDeVenda(k)) continue;
      if (!politica.textoLivre && ehCampoDeTextoLivre(k)) continue;
      saida[k] = removerCampos(x, politica, nivel + 1);
    }
    return saida;
  }
  return valor;
}

// ---------------- erros (A017-03) ----------------

const CODIGO_DE_ERRO = /^[A-Z][A-Z0-9_]{2,60}$/;
const CODIGO_CURTO = /^[A-Za-z0-9_.:-]{1,80}$/;
const ID_CURTO = /^[A-Za-z0-9-]{1,64}$/;

const soCodigo = (v: unknown): string | undefined =>
  typeof v === 'string' && CODIGO_CURTO.test(v) ? v : undefined;

/**
 * Esquema FECHADO de erro para perfil restrito: só o código e campos estruturados conhecidos.
 * `detalhes`, mensagens, eco de entrada e qualquer chave desconhecida são descartados; erros de
 * validação viram só o CAMINHO dos campos.
 */
export function projetarErro(corpo: unknown): Record<string, unknown> {
  const o =
    typeof corpo === 'object' && corpo !== null && !Array.isArray(corpo)
      ? (corpo as Record<string, unknown>)
      : {};
  const saida: Record<string, unknown> = {
    erro: typeof o.erro === 'string' && CODIGO_DE_ERRO.test(o.erro) ? o.erro : 'ERRO',
  };
  for (const k of ['permissao', 'estado_decisao', 'estado_execucao', 'de', 'para', 'campo'])
    if (soCodigo(o[k]) !== undefined) saida[k] = o[k];
  for (const k of ['proposta', 'entrada_id', 'grupo_id'])
    if (typeof o[k] === 'string' && ID_CURTO.test(o[k] as string)) saida[k] = o[k];
  if (typeof o.versao_atual === 'number' && Number.isSafeInteger(o.versao_atual))
    saida.versao_atual = o.versao_atual;
  const caminhos = (v: unknown): (string | number)[][] =>
    Array.isArray(v)
      ? v.slice(0, 10).flatMap((p) => {
          const c = (p as { path?: unknown } | null)?.path;
          return Array.isArray(c) &&
            c.every((x) => (typeof x === 'string' && x.length < 80) || typeof x === 'number')
            ? [c as (string | number)[]]
            : [];
        })
      : [];
  if ('problemas' in o) saida.problemas = caminhos(o.problemas).map((path) => ({ path }));
  if (Array.isArray(o.recusas))
    saida.recusas = o.recusas.slice(0, 100).flatMap((r) => {
      const x = (r ?? {}) as Record<string, unknown>;
      return soCodigo(x.motivo) !== undefined
        ? [
            {
              motivo: x.motivo,
              ...(typeof x.propostaId === 'string' && ID_CURTO.test(x.propostaId)
                ? { propostaId: x.propostaId }
                : {}),
            },
          ]
        : [];
    });
  return saida;
}

// ---------------- middleware ----------------

const rotaRegistrada = (c: C): string => {
  const finais = c.req.matchedRoutes.filter((r) => r.method !== 'ALL');
  return finais.length ? finais[finais.length - 1]!.path : c.req.path;
};

/** Públicas por necessidade: saúde e o acesso por passkey (só opções WebAuthn, perfil e códigos; nenhum dado da empresa). */
const ROTAS_SEM_USUARIO = new Set([
  '/api/saude',
  '/api/acesso/passkey/registro/opcoes',
  '/api/acesso/passkey/registro/verificar',
  '/api/acesso/passkey/entrada/opcoes',
  '/api/acesso/passkey/entrada/verificar',
  '/api/acesso/primeiro-acesso',
  '/api/acesso/senha/definir',
  '/api/acesso/senha/recuperar',
  '/api/acesso/senha/solicitar',
  '/api/fundadora/situacao',
  '/api/fundadora/recuperar',
  '/api/acesso/senha/redefinir',
  '/api/acesso/cadastro',
  '/api/acesso/access/entrar',
  '/api/acesso/access/concluir',
  '/api/acesso/senha/esqueci',
  '/api/acesso/senha/nova',
  '/api/acesso/cadastro/verificar',
  '/api/acesso/cadastro/concluir',
  '/api/acesso/cadastro/reenviar',
  '/api/acesso/senha/entrar',
  '/api/acesso/opcoes',
  '/api/acesso/google',
]);
const CLASSIFICADAS: ReadonlySet<string> = new Set(
  INVENTARIO_DE_ROTAS.map((r) => `${r.metodo} ${r.caminho}`),
);

const corpoGenerico = (status: number, erro: string) =>
  new Response(JSON.stringify({ erro }), {
    status,
    headers: { 'content-type': 'application/json; charset=UTF-8' },
  });

/**
 * Filtro global. Registrar ANTES das rotas. Perfil sem restrição (proprietária) passa direto
 * (rota sem usuário identificado e rota não classificada são tratadas antes).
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
      const cabecalhos = new Headers(res.headers);
      cabecalhos.delete('content-length');
      if (res.status >= 400) {
        // Erro de perfil restrito: esquema fechado, qualquer que seja o corpo original.
        let bruto: unknown = null;
        if (/^application\/json\b/i.test(tipo)) bruto = JSON.parse(await res.clone().text());
        c.res = new Response(JSON.stringify(projetarErro(bruto)), {
          status: res.status,
          headers: cabecalhos,
        });
        return;
      }
      const rota = rotaRegistrada(c);
      // A017-04: em execução, rota fora do inventário não entrega nada a perfil restrito.
      if (!CLASSIFICADAS.has(`${c.req.method === 'HEAD' ? 'GET' : c.req.method} ${rota}`))
        throw new ErroProtecao('rota nao classificada');
      if (res.body === null && res.status < 300 && res.status !== 204)
        throw new ErroProtecao('sem corpo');
      if (res.body === null) return;
      if (!/^application\/json\b/i.test(tipo)) throw new ErroProtecao('nao-json');
      const bruto = JSON.parse(await res.clone().text()) as unknown;
      const limpo = projetar(bruto, politica, { rota, perfil: usuario.perfil });
      c.res = new Response(JSON.stringify(limpo), { status: res.status, headers: cabecalhos });
    } catch (e) {
      console.error('protecao falhou', e instanceof Error ? e.message : String(e));
      c.res = corpoGenerico(500, 'PROTECAO_FALHOU');
    }
  });
