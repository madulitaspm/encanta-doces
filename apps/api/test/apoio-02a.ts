import type { AdaptadorSocial } from '../src/social/adaptadores';
import { enfileirarPublicacoesDevidas } from '../src/social/publicador';
import { criarBancoSemeado, type BancoTeste } from './d1';
import { criarApp } from '../src/http/app';
import type { OpcoesApp } from '../src/conversas/servico';
import { validarConfiguracao, type Env } from '../src/config';
import { criarManipuladores } from '../src/engine/manipuladores';
import { processarPendentes } from '../src/engine/tarefas';
import { despacharEventos } from '../src/central/despacho';

/** Ambiente de teste da Fase 02A: D1 local semeado com dados FICTÍCIOS e relógio controlado. */
export interface Mundo {
  banco: BancoTeste;
  db: D1Database;
  env: Env;
  app: ReturnType<typeof criarApp>;
  relogio: { agora: number };
  req: (
    metodo: string,
    caminho: string,
    usuario?: string,
    corpo?: unknown,
    extraHeaders?: Record<string, string>,
  ) => Promise<Response>;
  json: <T = Record<string, unknown>>(
    metodo: string,
    caminho: string,
    usuario?: string,
    corpo?: unknown,
  ) => Promise<{ status: number; corpo: T }>;
  /** Executa o "Cron" até esvaziar outbox e fila (avançando o relógio para vencer backoffs). */
  cron: (ciclos?: number) => Promise<void>;
  contar: (tabela: string, onde?: string, ...params: unknown[]) => Promise<number>;
  fechar: () => Promise<void>;
}

export async function criarMundo(
  ajusteEnv: Partial<Env> = {},
  opcoesApp: OpcoesApp = {},
  social: AdaptadorSocial | null = null,
): Promise<Mundo> {
  const banco = await criarBancoSemeado();
  const relogio = { agora: 1_800_000_000_000 };
  const env: Env = {
    DB: banco.db,
    APP_ENV: 'test',
    AUTH_MODE: 'dev',
    AI_PROVIDER: 'simulado',
    ...ajusteEnv,
  };
  const app = criarApp(() => relogio.agora, opcoesApp);
  const req = (
    metodo: string,
    caminho: string,
    usuario = 'dona',
    corpo?: unknown,
    extra: Record<string, string> = {},
  ): Promise<Response> =>
    Promise.resolve(
      app.request(
        caminho,
        {
          method: metodo,
          headers: { 'x-dev-usuario': usuario, 'content-type': 'application/json', ...extra },
          ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
        },
        env,
      ),
    );
  const json = async <T>(metodo: string, caminho: string, usuario?: string, corpo?: unknown) => {
    const r = await req(metodo, caminho, usuario, corpo);
    return { status: r.status, corpo: (await r.json()) as T };
  };
  const cfg = validarConfiguracao(env);
  if (!cfg.ok) throw new Error(cfg.erros.join('; '));
  const cron = async (ciclos = 8) => {
    for (let i = 0; i < ciclos; i++) {
      relogio.agora += 120_000;
      await despacharEventos(banco.db, relogio.agora);
      if (social) await enfileirarPublicacoesDevidas(banco.db, relogio.agora);
      await processarPendentes({
        db: banco.db,
        dono: `teste-${i}`,
        agora: () => relogio.agora,
        manipuladores: criarManipuladores(banco.db, cfg.config, {
          dependencias: opcoesApp.agentes ?? null,
          interno: (u, met, caminho, corpo) => app.interno(env, u, met, caminho, corpo),
          segredos: () => app.segredosConhecidos(),
          social,
        }),
        limiteTarefas: 50,
        backoffBaseMs: 1_000,
      });
    }
  };
  const contar = async (tabela: string, onde = '1 = 1', ...params: unknown[]) =>
    (await banco.db
      .prepare(`SELECT COUNT(*) AS n FROM ${tabela} WHERE ${onde}`)
      .bind(...params)
      .first<{ n: number }>())!.n;
  return {
    banco,
    db: banco.db,
    env,
    relogio,
    app,
    req,
    json,
    cron,
    contar,
    fechar: () => banco.fechar(),
  };
}

/** Receita FICTÍCIA (valores do exemplo de p.55 do Documento Mestre). */
export const receitaFicticia = (extra: Record<string, unknown> = {}) => ({
  tipo: 'receita',
  nome: 'Bolo de pote fictício',
  produto: { nome: 'Bolo de pote fictício' },
  preparo: 'Montar camadas e refrigerar.',
  rendimento_unidades: 10,
  tempo_minutos: 30,
  perda_pb: 500,
  energia_centavos: 300,
  itens: [
    { nome: 'Mistura fictícia', quantidade: '1', unidade: 'kg' },
    { nome: 'Pote fictício', quantidade: '10', unidade: 'un', tipo: 'embalagem' },
  ],
  ...extra,
});

export interface GrupoResposta {
  grupo: { id: string; perguntas: string[] };
  propostas: {
    id: string;
    action_type: string;
    versao: number;
    estado_decisao: string;
    estado_execucao: string;
    bloqueios: string[];
    individual: number;
    agente_id: string;
  }[];
  dependencias: { proposta_id: string; depende_de_id: string; inseparavel: number }[];
}

/** Envia uma entrada estruturada, processa a fila e devolve o grupo de aprovação gerado. */
export async function enviarEProcessar(
  m: Mundo,
  conteudo: unknown,
  usuario = 'dona',
  chave?: string,
): Promise<GrupoResposta> {
  const r = await m.json<{ entrada_id: string }>('POST', '/api/entradas', usuario, {
    tipo: 'estruturada',
    conteudo,
    ...(chave ? { chave_idempotencia: chave } : {}),
  });
  if (r.status !== 202 && r.status !== 200)
    throw new Error(`entrada ${r.status} ${JSON.stringify(r.corpo)}`);
  await m.cron(2);
  const e = await m.json<{ grupo: { id: string } | null }>(
    'GET',
    `/api/entradas/${r.corpo.entrada_id}`,
    usuario,
  );
  if (!e.corpo.grupo) throw new Error(`sem grupo: ${JSON.stringify(e.corpo)}`);
  return (await m.json<GrupoResposta>('GET', `/api/aprovacoes/grupos/${e.corpo.grupo.id}`, usuario))
    .corpo;
}

/** Aprova em lote todas as propostas não individuais do grupo e processa a execução. */
export async function aprovarGrupo(m: Mundo, g: GrupoResposta, usuario = 'dona') {
  const itens = g.propostas
    .filter((p) => p.individual === 0 && p.estado_decisao === 'pendente')
    .map((p) => ({ id: p.id, versao: p.versao }));
  const r = await m.json('POST', '/api/aprovacoes/lote', usuario, { propostas: itens });
  await m.cron(3);
  return r;
}
