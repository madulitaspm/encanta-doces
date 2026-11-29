import { contrato } from './contratos';
import type { ApiFalsa } from './apoio';
import { USUARIOS_DEV } from './apoio';

/**
 * Central de Aprovações FALSA (só para testes de interface), semeada com propostas REAIS capturadas
 * do Worker (`contratos/grupo-a.json` e `grupo-b.json`). Reproduz as regras observáveis do servidor
 * que a tela precisa (versão, transições, idempotência, recusa de lote, cascata). A fidelidade de
 * formato é garantida pelos testes de contrato; a regra de negócio real continua só no servidor.
 */
type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface PostRegistrado {
  caminho: string;
  corpo: Obj;
  usuario: string | null;
}

export interface CentralFalsa {
  fetch: typeof fetch;
  posts: PostRegistrado[];
  propostas: Obj[];
  /** Altera uma proposta "no servidor", sem passar pela tela (simula outra pessoa/processo). */
  mudarNoServidor: (id: string, mudancas: Obj) => void;
  /** A próxima requisição POST falha: 'rede' (sem resposta) ou um status HTTP. */
  falharProximoPost: (como: 'rede' | number) => void;
  /** Segura a resposta do próximo POST até `liberar()`. */
  reterProximoPost: () => { liberar: () => void };
  /** Remove a permissão de decidir da sessão (perfil só de leitura). */
  semPermissaoDeDecidir: () => void;
  idPorAcao: (acao: string, grupo?: 'a' | 'b') => string;
}

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

const TRANSICOES: Record<string, Record<string, string>> = {
  pendente: {
    aprovar: 'aprovada',
    manter_preco: 'aprovada',
    rejeitar: 'rejeitada',
    adiar: 'adiada',
    revisar: 'em_revisao',
  },
  em_revisao: { retomar: 'pendente', rejeitar: 'rejeitada' },
  adiada: { retomar: 'pendente', revisar: 'em_revisao' },
};

export function criarCentralFalsa(base: ApiFalsa): CentralFalsa {
  const a = contrato<Obj>('grupo-a').corpo;
  const b = contrato<Obj>('grupo-b').corpo;
  const grupos: Obj[] = [a.grupo, b.grupo];
  const propostas: Obj[] = structuredClone([...a.propostas, ...b.propostas]);
  const dependencias: Obj[] = structuredClone([...a.dependencias, ...b.dependencias]);
  const decisoes = new Map<string, Obj[]>();
  const efeitos = new Map<string, Obj[]>();
  for (const p of propostas) {
    efeitos.set(p.id, [
      {
        id: `ef-${p.id}`,
        ordem: 1,
        etapa: 1,
        tipo:
          p.action_type === 'preco.alterar' ? 'preco_produto.registrar' : `${p.objeto_tipo}.criar`,
        obrigatorio: p.action_type === 'preco.alterar' ? 0 : 1,
        excluivel: p.action_type === 'preco.alterar' ? 1 : 0,
        estado: 'pendente',
        concluido_em: null,
      },
    ]);
    decisoes.set(p.id, []);
  }

  const posts: PostRegistrado[] = [];
  let falhar: 'rede' | number | null = null;
  let retido: Promise<void> | null = null;
  let semDecidir = false;
  const porId = (id: string) => propostas.find((p) => p.id === id);
  const titulo = (p: Obj) => grupos.find((g) => g.id === p.grupo_id)?.titulo ?? '';
  const resumo = (p: Obj) => ({
    id: p.id,
    grupo_id: p.grupo_id,
    agente_id: p.agente_id,
    action_type: p.action_type,
    objeto_tipo: p.objeto_tipo,
    objeto_id: p.objeto_id,
    estado_decisao: p.estado_decisao,
    estado_execucao: p.estado_execucao,
    versao: p.versao,
    individual: p.individual,
    bloqueios: p.bloqueios,
    titulo: titulo(p),
  });

  const registrar = (
    p: Obj,
    acao: string,
    destino: string,
    usuario: string,
    motivo: string | undefined,
    lote: string | null,
  ) => {
    decisoes.get(p.id)?.push({
      acao,
      usuario_id: usuario,
      versao_proposta: p.versao,
      motivo: motivo ?? null,
      lote_id: lote,
      criado_em: 1_800_000_000_000 + p.versao,
    });
    p.estado_decisao = destino;
    p.versao += 1;
    p.motivo_estado = motivo ?? null;
  };

  function decidir(id: string, corpo: Obj, usuario: string): Response {
    const p = porId(id);
    if (!p) return json({ erro: 'PROPOSTA_NAO_ENCONTRADA' }, 404);
    const acao = corpo.acao as string;
    const anterior = decisoes.get(p.id)?.find((d) => d.versao_proposta === corpo.versao);
    if (anterior)
      return anterior.acao === acao
        ? json({
            status: 'ja_decidida',
            propostas: [{ id: p.id, estado_decisao: p.estado_decisao, versao: p.versao }],
          })
        : json({ erro: 'DECISAO_CONFLITANTE' }, 409);
    if (p.versao !== corpo.versao)
      return json(
        { erro: 'VERSAO_OBSOLETA', versao_atual: p.versao, estado_decisao: p.estado_decisao },
        409,
      );
    const destino = TRANSICOES[p.estado_decisao]?.[acao];
    if (!destino)
      return json(
        { erro: 'TRANSICAO_INVALIDA', proposta: p.id, de: p.estado_decisao, para: acao },
        409,
      );
    if (destino === 'aprovada') {
      if (p.nivel === 'sensivel') return json({ erro: 'ACAO_SENSIVEL_NAO_HABILITADA' }, 409);
      if (p.bloqueios.length)
        return json({ erro: 'BLOQUEIOS_PENDENTES', detalhes: p.bloqueios }, 409);
      if (acao === 'manter_preco') {
        const ef = efeitos.get(p.id)?.find((e) => e.excluivel === 1);
        if (!ef) return json({ erro: 'MANTER_PRECO_NAO_APLICAVEL' }, 422);
        ef.estado = 'excluido';
      }
    }
    registrar(p, acao, destino, usuario, corpo.motivo, null);
    if (destino === 'rejeitada')
      for (const d of dependencias.filter(
        (x) => x.depende_de_id === p.id || (x.inseparavel && x.proposta_id === p.id),
      )) {
        const alvo = porId(d.depende_de_id === p.id ? d.proposta_id : d.depende_de_id);
        if (alvo && ['pendente', 'em_revisao', 'adiada'].includes(alvo.estado_decisao)) {
          alvo.estado_decisao = 'invalidada';
          alvo.versao += 1;
          alvo.motivo_estado = `DEPENDENCIA_INVALIDA: ${p.id}`;
        }
      }
    return json({
      status: 'decidida',
      propostas: [{ id: p.id, estado_decisao: p.estado_decisao, versao: p.versao }],
      ...(destino === 'aprovada' ? { tarefas: ['t1'] } : {}),
    });
  }

  function lote(corpo: Obj, usuario: string): Response {
    const itens: { id: string; versao: number }[] = corpo.propostas ?? [];
    const recusas: Obj[] = [];
    for (const i of itens) {
      const p = porId(i.id);
      if (!p) return json({ erro: 'PROPOSTA_NAO_ENCONTRADA' }, 404);
      if (p.individual)
        recusas.push({ motivo: 'DECISAO_INDIVIDUAL_OBRIGATORIA', propostaId: p.id });
      if (p.versao !== i.versao) recusas.push({ motivo: 'VERSAO_OBSOLETA', propostaId: p.id });
      if (p.bloqueios.length) recusas.push({ motivo: 'BLOQUEIOS_PENDENTES', propostaId: p.id });
    }
    const ids = new Set(itens.map((i) => i.id));
    for (const d of dependencias.filter((x) => x.inseparavel))
      if (
        ids.has(d.proposta_id) !== ids.has(d.depende_de_id) &&
        (ids.has(d.proposta_id) || ids.has(d.depende_de_id))
      )
        recusas.push({
          motivo: 'CONJUNTO_INSEPARAVEL_INCOMPLETO',
          propostaId: ids.has(d.proposta_id) ? d.proposta_id : d.depende_de_id,
        });
    if (recusas.length) return json({ erro: 'LOTE_RECUSADO', recusas }, 409);
    for (const i of itens)
      registrar(porId(i.id)!, 'aprovar', 'aprovada', usuario, corpo.motivo, 'lote-1');
    return json({
      status: 'decidida',
      propostas: itens.map((i) => ({
        id: i.id,
        estado_decisao: 'aprovada',
        versao: porId(i.id)!.versao,
      })),
      tarefas: ['t1'],
    });
  }

  const falso = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada), 'http://localhost');
    const caminho = url.pathname;
    if (!caminho.startsWith('/api/aprovacoes')) {
      const r = await base.fetch(entrada, init);
      if (semDecidir && caminho === '/api/sessao') {
        const corpo = (await r.json()) as Obj;
        return json({
          ...corpo,
          permissoes: corpo.permissoes.filter((x: string) => x !== 'aprovacoes:decidir'),
        });
      }
      return r;
    }
    const cab: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => (cab[k] = v));
    const usuario = cab['x-dev-usuario'] ?? null;
    const perfil = usuario ? USUARIOS_DEV[usuario] : undefined;
    base.chamadas.push({
      caminho: caminho + url.search,
      usuario,
      metodo: init?.method ?? 'GET',
      cabecalhos: cab,
    });
    if (!perfil) return json({ erro: 'NAO_AUTENTICADO' }, 401);
    if (perfil !== 'proprietaria')
      return json({ erro: 'SEM_PERMISSAO', permissao: 'aprovacoes:ler' }, 403);
    const metodo = init?.method ?? 'GET';

    if (metodo === 'POST') {
      const corpo = JSON.parse(String(init?.body ?? '{}')) as Obj;
      posts.push({ caminho, corpo, usuario });
      if (retido) await retido;
      if (init?.signal?.aborted) throw new DOMException('abortado', 'AbortError');
      if (falhar !== null) {
        const f = falhar;
        falhar = null;
        if (f === 'rede') throw new TypeError('rede');
        return json({ erro: 'ERRO_INTERNO' }, f);
      }
      if (semDecidir) return json({ erro: 'SEM_PERMISSAO', permissao: 'aprovacoes:decidir' }, 403);
      let m: RegExpExecArray | null;
      if ((m = /^\/api\/aprovacoes\/propostas\/([^/]+)\/decisao$/.exec(caminho)))
        return decidir(m[1] as string, corpo, usuario ?? '');
      if (caminho === '/api/aprovacoes/lote') return lote(corpo, usuario ?? '');
      if ((m = /^\/api\/aprovacoes\/propostas\/([^/]+)\/execucao\/retomar$/.exec(caminho))) {
        const p = porId(m[1] as string);
        if (!p) return json({ erro: 'PROPOSTA_NAO_ENCONTRADA' }, 404);
        if (p.estado_decisao !== 'aprovada' || !['falhou', 'parcial'].includes(p.estado_execucao))
          return json(
            {
              erro: 'RETOMADA_NAO_APLICAVEL',
              estado_decisao: p.estado_decisao,
              estado_execucao: p.estado_execucao,
            },
            409,
          );
        p.estado_execucao = 'executando';
        return json({ tarefa: 'tarefa-1' }, 202);
      }
      return json({ erro: 'NAO_ENCONTRADO' }, 404);
    }

    let m: RegExpExecArray | null;
    if (caminho === '/api/aprovacoes') {
      const estado = url.searchParams.get('estado');
      return json({
        propostas: propostas.filter((p) => !estado || p.estado_decisao === estado).map(resumo),
      });
    }
    if ((m = /^\/api\/aprovacoes\/grupos\/([^/]+)$/.exec(caminho))) {
      const g = grupos.find((x) => x.id === m![1]);
      if (!g) return json({ erro: 'NAO_ENCONTRADO' }, 404);
      const ps = propostas.filter((p) => p.grupo_id === g.id);
      return json({
        grupo: g,
        propostas: ps,
        dependencias: dependencias.filter((d) => ps.some((p) => p.id === d.proposta_id)),
      });
    }
    if ((m = /^\/api\/aprovacoes\/propostas\/([^/]+)$/.exec(caminho))) {
      const p = porId(m[1] as string);
      if (!p) return json({ erro: 'NAO_ENCONTRADO' }, 404);
      return json({
        proposta: p,
        efeitos: efeitos.get(p.id) ?? [],
        decisoes: decisoes.get(p.id) ?? [],
      });
    }
    return json({ erro: 'NAO_ENCONTRADO' }, 404);
  }) as typeof fetch;

  return {
    fetch: falso,
    posts,
    propostas,
    mudarNoServidor: (id, mudancas) => {
      const p = porId(id);
      if (!p) throw new Error(`sem proposta ${id}`);
      Object.assign(p, mudancas);
    },
    falharProximoPost: (como) => {
      falhar = como;
    },
    reterProximoPost: () => {
      let liberar = () => {};
      retido = new Promise<void>(
        (r) =>
          (liberar = () => {
            retido = null;
            r();
          }),
      );
      return { liberar };
    },
    semPermissaoDeDecidir: () => {
      semDecidir = true;
    },
    idPorAcao: (acao, grupo = 'a') => {
      const g = grupo === 'a' ? a.grupo.id : b.grupo.id;
      const p = propostas.find((x) => x.grupo_id === g && x.action_type === acao);
      if (!p) throw new Error(`sem proposta ${acao}`);
      return p.id;
    },
  };
}
