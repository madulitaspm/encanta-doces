import { guardiaoPodeLer, pode, type PrincipalUsuario } from '../auth/rbac';
import { escopoPermitidoAoPerfil } from '../protecao/escopos';
import type { EscopoLeitura, IdGuardiao } from '@encanta/guardians';
import { z } from 'zod';
import { detectarInstrucaoEmDados, mascararPessoais } from './privacidade';

export const CATEGORIAS_MEMORIA = [
  'lembrete',
  'preferencia',
  'correcao',
  'estrategia',
  'rejeicao',
  'hipotese',
] as const;
export type CategoriaMemoria = (typeof CATEGORIAS_MEMORIA)[number];

const STOP = new Set([
  'para',
  'sobre',
  'como',
  'quero',
  'qual',
  'quais',
  'isso',
  'essa',
  'esta',
  'guarde',
  'lembre',
]);
export const normalizarMemoria = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export function termosDeMemoria(s: string): string[] {
  return [...new Set(normalizarMemoria(s).match(/[a-z0-9]{3,}/g) ?? [])]
    .filter((p) => !STOP.has(p))
    .slice(0, 12);
}

/** Termos limitados e escapados. Prefixos conservadores cobrem plurais e flexões comuns. */
export function consultaFts(s: string): string {
  const tokens = termosDeMemoria(s);
  const radicais = tokens
    .filter((t) => t.length >= 6)
    .map((t) => {
      if (t.endsWith('oes')) return t.slice(0, -3);
      if (/[aeio]s$/.test(t)) return t.slice(0, -1);
      return t;
    });
  return [
    ...new Set(
      tokens
        .map((t) => `"${t}"`)
        .concat(
          radicais.map((t) => `"${t}"*`),
          tokens
            .filter((t) => t.length >= 7 && t.endsWith('ao'))
            .map((t) => `"${t.slice(0, -2)}"*`),
        ),
    ),
  ].join(' OR ');
}

const escopo = (alias: string) =>
  `${alias}.empresa_id = ? AND ${alias}.usuario_id = ? AND ${alias}.guardiao = ?`;
const campos =
  'm.id, m.guardiao, m.conteudo, m.criado_em, m.origem, m.categoria, m.importancia, m.versao, m.atualizado_em, m.assunto';

export async function buscarNotas(
  db: D1Database,
  empresa: string,
  usuario: string,
  guardiao: string,
  busca: string,
  limite: number,
) {
  const fts = consultaFts(busca);
  if (busca.trim() && !fts) return [];
  const r = fts
    ? await db
        .prepare(
          `SELECT ${campos} FROM agente_memorias_fts
        JOIN agente_memorias m ON m.rowid = agente_memorias_fts.rowid
        WHERE ${escopo('m')} AND agente_memorias_fts MATCH ?
        ORDER BY bm25(agente_memorias_fts) * (1 + m.importancia * 0.2), COALESCE(m.atualizado_em, m.criado_em) DESC, m.id
        LIMIT ?`,
        )
        .bind(empresa, usuario, guardiao, fts, limite)
        .all<NotaMemoria>()
    : await db
        .prepare(
          `SELECT ${campos} FROM agente_memorias m WHERE ${escopo('m')}
        ORDER BY COALESCE(m.atualizado_em, m.criado_em) DESC, m.id LIMIT ?`,
        )
        .bind(empresa, usuario, guardiao, limite)
        .all<NotaMemoria>();
  return r.results;
}

export interface NotaMemoria {
  id: string;
  guardiao: string;
  conteudo: string;
  origem: string;
  categoria: CategoriaMemoria;
  criado_em: number;
  atualizado_em: number | null;
  importancia: number;
  assunto: string | null;
  versao: number;
}

export async function recuperarMemorias(
  db: D1Database,
  empresa: string,
  usuario: string,
  guardiao: IdGuardiao,
  mensagem: string,
): Promise<string[]> {
  const [relevantes, recentes] = await Promise.all([
    buscarNotas(db, empresa, usuario, guardiao, mensagem, 4),
    buscarNotas(db, empresa, usuario, guardiao, '', 2),
  ]);
  const unicas = new Map<string, NotaMemoria>();
  for (const n of [...relevantes, ...recentes]) {
    const chave = normalizarMemoria(n.conteudo);
    if (!unicas.has(chave)) unicas.set(chave, n);
  }
  return [...unicas.values()].map((n) =>
    n.categoria === 'lembrete' ? n.conteudo : `[${n.categoria}; ${n.origem}] ${n.conteudo}`,
  );
}

export const ConteudoMemoria = z
  .string()
  .trim()
  .min(3)
  .max(500)
  .refine(
    (t) =>
      !detectarInstrucaoEmDados(t).length &&
      !mascararPessoais(t).mascarado &&
      !/\b(?:senha|credencial|api[_ -]?key|bearer|chave (?:privada|de acesso))\b/i.test(t),
    'Guarde uma nota descritiva sem credenciais, dados pessoais ou instruções de execução.',
  );

export function pedidoParaLembrar(mensagem: string): string | null {
  const trecho =
    /^(?:por favor,?\s+)?(?:lembre(?:-se)?|guarde|anote|registre na mem[oó]ria)(?:\s+(?:que|de))?[\s:]+(.+)$/iu.exec(
      mensagem.trim(),
    )?.[1];
  const validado = ConteudoMemoria.safeParse(trecho);
  return validado.success ? validado.data : null;
}

export const importanciaDaNota = (categoria: CategoriaMemoria): number =>
  categoria === 'hipotese' ? 0 : categoria === 'preferencia' || categoria === 'correcao' ? 2 : 1;

export async function guardarNota(
  db: D1Database,
  empresa: string,
  usuario: string,
  guardiao: string,
  conteudo: string,
  categoria: CategoriaMemoria,
  origem: 'conversa' | 'feedback',
  agora: number,
  respostaId?: string,
  assunto?: string,
) {
  const chave = normalizarMemoria(conteudo);
  // Legadas não tinham chave normalizada. A FTS recupera equivalências entre acentos.
  const legadas = (await buscarNotas(db, empresa, usuario, guardiao, conteudo, 20)).some(
    (n) => normalizarMemoria(n.conteudo) === chave,
  );
  if (legadas) return true;
  const gravada = await db
    .prepare(
      `INSERT OR IGNORE INTO agente_memorias (
      id, empresa_id, usuario_id, guardiao, conteudo, resposta_id, criado_em,
      origem, categoria, importancia, chave_normalizada, assunto, chave_assunto
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      empresa,
      usuario,
      guardiao,
      conteudo,
      respostaId ?? null,
      agora,
      origem,
      categoria,
      importanciaDaNota(categoria),
      chave,
      assunto ?? null,
      assunto ? normalizarMemoria(assunto) : null,
    )
    .run();
  if (gravada.meta.changes || !assunto) return true;
  // Outra gravação pode ter vencido a corrida. Mesma nota é um reenvio, outro texto é conflito.
  const atual = await db
    .prepare(
      `SELECT chave_normalizada FROM agente_memorias
    WHERE empresa_id = ? AND usuario_id = ? AND guardiao = ? AND chave_assunto = ?`,
    )
    .bind(empresa, usuario, guardiao, normalizarMemoria(assunto))
    .first<string>('chave_normalizada');
  return atual === null || atual === chave;
}

export function avancarCorteMemoria(
  db: D1Database,
  empresa: string,
  usuario: string,
  guardiao: string,
  agora: number,
) {
  return db
    .prepare(
      `INSERT INTO agente_contexto_corte (empresa_id, usuario_id, guardiao, nao_reutilizar_ate)
    VALUES (?, ?, ?, ?) ON CONFLICT (empresa_id, usuario_id, guardiao)
    DO UPDATE SET nao_reutilizar_ate = MAX(nao_reutilizar_ate, excluded.nao_reutilizar_ate)`,
    )
    .bind(empresa, usuario, guardiao, agora);
}

/** Projeção curta de fontes oficiais existentes. Sem aprendizado automático entre Guardiões. */
export async function conhecimentoEmpresarial(
  db: D1Database,
  usuario: PrincipalUsuario,
  guardiao: IdGuardiao,
  hoje: string,
): Promise<string[]> {
  if (usuario.perfil !== 'proprietaria') return [];
  const podeVer = (escopo: EscopoLeitura) =>
    guardiaoPodeLer(guardiao, escopo) && escopoPermitidoAoPerfil(usuario.perfil, escopo);
  if (podeVer('metas') && pode(usuario, 'financeiro:ler')) {
    const r = await db
      .prepare(
        `SELECT nome FROM metas WHERE empresa_id = ? AND status = 'ativa'
      AND inicio <= ? AND fim >= ? ORDER BY fim, id LIMIT 5`,
      )
      .bind(usuario.empresaId, hoje, hoje)
      .all<{ nome: string }>();
    return r.results.map((m) => `Objetivo aprovado (Metas): ${m.nome.slice(0, 120)}`);
  }
  if (pode(usuario, 'configuracoes:alterar') && (podeVer('marca') || guardiao === 'planner')) {
    const r = await db
      .prepare(
        `SELECT json_extract(dados, '$.orientacao_geral') AS orientacao, versao
      FROM empresa_config WHERE empresa_id = ? AND dominio = 'comunicacao'`,
      )
      .bind(usuario.empresaId)
      .first<{ orientacao: string | null; versao: number }>();
    if (typeof r?.orientacao === 'string' && r.orientacao.trim())
      return [`Comunicação aprovada (Configuração v${r.versao}): ${r.orientacao.slice(0, 300)}`];
  }
  return [];
}
