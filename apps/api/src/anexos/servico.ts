import { escoposExigidos, liberadoPara } from './classificacao';
import type { EscopoLeitura, IdGuardiao } from '@encanta/guardians';
import type { Perfil } from '../auth/rbac';
import { auditoria } from '../central/auditar';
import { ErroCentral } from '../central/tipos';
import {
  aplicarTeto,
  decodificarTexto,
  detectarTipo,
  extrairCsv,
  extrairTxt,
  LIMITE_PAGINAS,
  motivoLegivel,
  semControles,
  trechosDeMarkdown,
  type MotivoRecusa,
  type TipoAnexo,
  type Trecho,
} from './extracao';

export type Vinculo = 'conversa' | 'rodada' | 'livro';

/** Limites de consumo (fase 1). A leitura de PDF é a única que usa a IA, por isso tem teto próprio. */
export const MAX_ATIVOS_POR_VINCULO: Record<Vinculo, number> = {
  conversa: 10,
  livro: 10,
  rodada: 5,
};
export const MAX_ANEXOS_EMPRESA_DIA = 30;
export const MAX_PDF_EMPRESA_DIA = 10;
/** Texto guardado por empresa (D1 gratuito: 5 GB no total, dividido entre todas as empresas). */
export const MAX_CARACTERES_EMPRESA = 4_000_000;
const UM_DIA = 86_400_000;

/** Conversor de documentos (injetável nos testes; em runtime é o `toMarkdown` do Workers AI). */
export type Conversor = (
  nome: string,
  bytes: Uint8Array,
) => Promise<{ ok: true; markdown: string } | { ok: false; motivo: MotivoRecusa }>;

export interface AnexoPublico {
  id: string;
  vinculo: Vinculo;
  vinculo_id: string;
  nome: string;
  tipo: TipoAnexo;
  tamanho: number;
  paginas: number | null;
  estado: 'extraido' | 'falhou';
  motivo: string | null;
  motivo_codigo: string | null;
  trechos: number;
  caracteres: number;
  truncado: boolean;
  reaproveitado: boolean;
  duplicado: boolean;
  criado_em: number;
}

interface Linha {
  id: string;
  vinculo: Vinculo;
  vinculo_id: string;
  nome: string;
  tipo: TipoAnexo;
  tamanho: number;
  paginas: number | null;
  estado: 'extraido' | 'falhou';
  motivo: string | null;
  caracteres: number;
  truncado: number;
  reaproveitado: number;
  criado_em: number;
  trechos: number;
}

const COLUNAS = `a.id, a.vinculo, a.vinculo_id, a.nome, a.tipo, a.tamanho, a.paginas, a.estado, a.motivo, a.caracteres,
  a.truncado, a.reaproveitado, a.criado_em, (SELECT COUNT(*) FROM anexo_trechos t WHERE t.anexo_id = a.id AND t.empresa_id = a.empresa_id) AS trechos`;

export function publico(l: Linha, duplicado = false): AnexoPublico {
  return {
    id: l.id,
    vinculo: l.vinculo,
    vinculo_id: l.vinculo_id,
    nome: l.nome,
    tipo: l.tipo,
    tamanho: l.tamanho,
    paginas: l.paginas,
    estado: l.estado,
    motivo: l.estado === 'falhou' && l.motivo ? motivoLegivel(l.motivo as MotivoRecusa) : null,
    motivo_codigo: l.estado === 'falhou' ? l.motivo : null,
    trechos: l.trechos,
    caracteres: l.caracteres,
    truncado: l.truncado === 1,
    reaproveitado: l.reaproveitado === 1,
    duplicado,
    criado_em: l.criado_em,
  };
}

/** Nome sem caminho nem caracteres de controle; só para exibição (nunca vira instrução). */
export function nomeSeguro(bruto: string): string {
  const base = semControles(bruto.split(/[\\/]/).pop() ?? '', false, ' ').trim();
  return (base || 'documento').slice(0, 200);
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface Contexto {
  db: D1Database;
  empresaId: string;
  usuarioId: string;
  agora: number;
  conversor: Conversor | null;
}

/** Conversor do Workers AI: só existe com o binding de conversão presente. */
export function conversorDoWorkersAI(
  ai:
    | {
        toMarkdown?: (
          d: { name: string; blob: Blob }[],
        ) => Promise<{ format: string; data?: string; error?: string }[]>;
      }
    | undefined,
): Conversor | null {
  const toMarkdown = ai?.toMarkdown;
  if (!ai || !toMarkdown) return null;
  return async (nome, bytes) => {
    try {
      const copia = new Uint8Array(bytes);
      const r = await toMarkdown.call(ai, [
        { name: nome, blob: new Blob([copia], { type: 'application/pdf' }) },
      ]);
      const primeiro = r[0];
      if (!primeiro || primeiro.format === 'error' || typeof primeiro.data !== 'string')
        return { ok: false, motivo: 'FALHA_NA_LEITURA' };
      return { ok: true, markdown: primeiro.data };
    } catch {
      return { ok: false, motivo: 'FALHA_NA_LEITURA' };
    }
  };
}

/** Confere que o vínculo é da própria pessoa e ainda aceita anexos; 404 uniforme caso contrário. */
export async function vinculoValido(
  db: D1Database,
  empresaId: string,
  usuarioId: string,
  vinculo: Vinculo,
  id: string,
  salaPermitida: (sala: string) => boolean,
): Promise<boolean> {
  if (vinculo === 'rodada') {
    const r = await db
      .prepare(
        `SELECT estado, (SELECT 1 FROM tabula_etapas e WHERE e.empresa_id = r.empresa_id AND e.rodada_id = r.id LIMIT 1) AS iniciada
           FROM tabula_rodadas r WHERE r.empresa_id = ? AND r.id = ? AND r.autor_id = ?`,
      )
      .bind(empresaId, id, usuarioId)
      .first<{ estado: string; iniciada: number | null }>();
    return !!r && r.estado === 'aberta' && !r.iniciada;
  }
  const c = await db
    .prepare(`SELECT sala FROM conversas WHERE empresa_id = ? AND id = ? AND autor_id = ?`)
    .bind(empresaId, id, usuarioId)
    .first<{ sala: string }>();
  if (!c || !salaPermitida(c.sala)) return false;
  return vinculo !== 'livro' || c.sala === 'producao';
}

export async function listar(
  db: D1Database,
  empresaId: string,
  vinculo: Vinculo,
  id: string,
): Promise<AnexoPublico[]> {
  const r = await db
    .prepare(
      `SELECT ${COLUNAS} FROM anexos a WHERE a.empresa_id = ? AND a.vinculo = ? AND a.vinculo_id = ? AND a.estado <> 'excluido' ORDER BY a.criado_em, a.id`,
    )
    .bind(empresaId, vinculo, id)
    .all<Linha>();
  return r.results.map((l) => publico(l));
}

export async function obter(
  db: D1Database,
  empresaId: string,
  id: string,
): Promise<{ anexo: AnexoPublico; autorId: string } | null> {
  const l = await db
    .prepare(
      `SELECT ${COLUNAS}, a.autor_id AS autor_id FROM anexos a WHERE a.empresa_id = ? AND a.id = ? AND a.estado <> 'excluido'`,
    )
    .bind(empresaId, id)
    .first<Linha & { autor_id: string }>();
  return l ? { anexo: publico(l), autorId: l.autor_id } : null;
}

export async function trechosDoAnexo(
  db: D1Database,
  empresaId: string,
  id: string,
): Promise<Trecho[]> {
  const r = await db
    .prepare(
      `SELECT ordem, origem, pagina, texto FROM anexo_trechos WHERE empresa_id = ? AND anexo_id = ? ORDER BY ordem`,
    )
    .bind(empresaId, id)
    .all<Trecho>();
  return r.results;
}

async function gravarTrechos(
  db: D1Database,
  empresaId: string,
  anexoId: string,
  trechos: readonly Trecho[],
): Promise<D1PreparedStatement[]> {
  const out: D1PreparedStatement[] = [];
  for (let i = 0; i < trechos.length; i += 16) {
    const grupo = trechos.slice(i, i + 16);
    out.push(
      db
        .prepare(
          `INSERT INTO anexo_trechos (anexo_id, empresa_id, ordem, origem, pagina, texto) VALUES ${grupo.map(() => '(?, ?, ?, ?, ?, ?)').join(', ')}`,
        )
        .bind(...grupo.flatMap((t) => [anexoId, empresaId, t.ordem, t.origem, t.pagina, t.texto])),
    );
  }
  return out;
}

export interface Envio {
  vinculo: Vinculo;
  vinculoId: string;
  nome: string;
  bytes: Uint8Array;
  paginasDeclaradas: number | null;
}

/**
 * Recebe UM arquivo. O arquivo original não é guardado. O mesmo conteúdo no mesmo vínculo é
 * processado uma única vez; o mesmo conteúdo já lido para a empresa é reaproveitado sem chamar o conversor.
 */
export async function receber(ctx: Contexto, e: Envio): Promise<AnexoPublico> {
  const { db, empresaId, usuarioId, agora } = ctx;
  const det = detectarTipo(e.bytes, e.nome);
  if (!det.ok) throw new ErroCentral(422, det.motivo, { motivo: motivoLegivel(det.motivo) });
  if (e.paginasDeclaradas !== null && e.paginasDeclaradas > LIMITE_PAGINAS)
    throw new ErroCentral(422, 'PAGINAS_ACIMA_DO_LIMITE', {
      motivo: motivoLegivel('PAGINAS_ACIMA_DO_LIMITE'),
    });
  const sha = await sha256Hex(e.bytes);

  const existente = await db
    .prepare(
      `SELECT ${COLUNAS} FROM anexos a WHERE a.empresa_id = ? AND a.vinculo = ? AND a.vinculo_id = ? AND a.sha256 = ? AND a.estado <> 'excluido'`,
    )
    .bind(empresaId, e.vinculo, e.vinculoId, sha)
    .first<Linha>();
  if (existente?.estado === 'extraido') return publico(existente, true);

  const ativos = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM anexos WHERE empresa_id = ? AND vinculo = ? AND vinculo_id = ? AND estado = 'extraido'`,
    )
    .bind(empresaId, e.vinculo, e.vinculoId)
    .first<{ n: number }>();
  if ((ativos?.n ?? 0) >= MAX_ATIVOS_POR_VINCULO[e.vinculo])
    throw new ErroCentral(409, 'LIMITE_DE_ANEXOS_DO_VINCULO', {
      maximo: MAX_ATIVOS_POR_VINCULO[e.vinculo],
    });
  const dia = await db
    .prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(tipo = 'pdf' AND reaproveitado = 0), 0) AS pdfs FROM anexos WHERE empresa_id = ? AND criado_em > ?`,
    )
    .bind(empresaId, agora - UM_DIA)
    .first<{ n: number; pdfs: number }>();
  if ((dia?.n ?? 0) >= MAX_ANEXOS_EMPRESA_DIA)
    throw new ErroCentral(409, 'LIMITE_DE_ANEXOS_NO_DIA');

  const guardado = await db
    .prepare(
      `SELECT COALESCE(SUM(caracteres), 0) AS c FROM anexos WHERE empresa_id = ? AND estado = 'extraido'`,
    )
    .bind(empresaId)
    .first<{ c: number }>();
  if ((guardado?.c ?? 0) >= MAX_CARACTERES_EMPRESA)
    throw new ErroCentral(409, 'ARMAZENAMENTO_DE_ANEXOS_CHEIO');

  // Reaproveitamento: o mesmo conteúdo já lido para esta empresa não é lido de novo.
  const previo = await db
    .prepare(
      `SELECT id, tipo, paginas, caracteres, truncado FROM anexos WHERE empresa_id = ? AND sha256 = ? AND estado = 'extraido' ORDER BY criado_em LIMIT 1`,
    )
    .bind(empresaId, sha)
    .first<{
      id: string;
      tipo: TipoAnexo;
      paginas: number | null;
      caracteres: number;
      truncado: number;
    }>();

  const id = crypto.randomUUID();
  let tipo: TipoAnexo = det.tipo;
  let trechos: Trecho[] = [];
  let paginas = e.paginasDeclaradas;
  let truncado = false;
  let motivo: MotivoRecusa | null = null;
  let reaproveitado = false;

  if (previo) {
    tipo = previo.tipo;
    trechos = await trechosDoAnexo(db, empresaId, previo.id);
    paginas = previo.paginas ?? paginas;
    truncado = previo.truncado === 1;
    reaproveitado = true;
  } else if (det.tipo === 'pdf') {
    if ((dia?.pdfs ?? 0) >= MAX_PDF_EMPRESA_DIA) throw new ErroCentral(409, 'LIMITE_DE_PDF_NO_DIA');
    if (!ctx.conversor) motivo = 'LEITURA_DE_PDF_INDISPONIVEL';
    else {
      const r = await ctx.conversor(e.nome, e.bytes);
      if (!r.ok) motivo = r.motivo;
      else {
        const conv = trechosDeMarkdown(r.markdown);
        if (conv.paginas !== null && conv.paginas > LIMITE_PAGINAS)
          motivo = 'PAGINAS_ACIMA_DO_LIMITE';
        else if (conv.trechos.length === 0) motivo = 'SEM_TEXTO';
        else {
          if (conv.paginas !== null) paginas = conv.paginas;
          const t = aplicarTeto(conv.trechos);
          trechos = t.trechos;
          truncado = t.truncado;
        }
      }
    }
  } else {
    const texto = decodificarTexto(e.bytes);
    if (texto === null) motivo = 'BINARIO';
    else if (det.tipo === 'csv') {
      const c = extrairCsv(texto);
      if (c.trechos.length === 0) motivo = 'CSV_SEM_LINHAS';
      else {
        const t = aplicarTeto(c.trechos);
        trechos = t.trechos;
        truncado = t.truncado || c.cortado;
      }
    } else {
      const t = aplicarTeto(extrairTxt(texto));
      trechos = t.trechos;
      truncado = t.truncado;
      if (trechos.length === 0) motivo = 'SEM_TEXTO';
    }
  }

  const estado = motivo ? 'falhou' : 'extraido';
  const caracteres = trechos.reduce((n, t) => n + t.texto.length, 0);
  const lote: D1PreparedStatement[] = [];
  if (existente) {
    // Tentativa anterior que falhou: sai do caminho para a nova poder ser gravada.
    lote.push(
      db
        .prepare(
          `UPDATE anexos SET estado = 'excluido', atualizado_em = ? WHERE empresa_id = ? AND id = ?`,
        )
        .bind(agora, empresaId, existente.id),
    );
  }
  lote.push(
    db
      .prepare(
        `INSERT INTO anexos (id, empresa_id, autor_id, vinculo, vinculo_id, nome, tipo, tamanho, paginas, sha256, estado, motivo, caracteres, truncado, reaproveitado, criado_em, atualizado_em)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        empresaId,
        usuarioId,
        e.vinculo,
        e.vinculoId,
        nomeSeguro(e.nome),
        tipo,
        e.bytes.length,
        paginas,
        sha,
        estado,
        motivo,
        caracteres,
        truncado ? 1 : 0,
        reaproveitado ? 1 : 0,
        agora,
        agora,
      ),
  );
  lote.push(...(await gravarTrechos(db, empresaId, id, trechos)));
  lote.push(
    auditoria(db, {
      empresaId,
      agora,
      atorTipo: 'usuario',
      atorId: usuarioId,
      acao: 'anexo.recebido',
      entidade: 'anexo',
      entidadeId: id,
      depois: { vinculo: e.vinculo, tipo, estado, trechos: trechos.length, reaproveitado },
    }),
  );
  await db.batch(lote);
  const gravado = await db
    .prepare(`SELECT ${COLUNAS} FROM anexos a WHERE a.empresa_id = ? AND a.id = ?`)
    .bind(empresaId, id)
    .first<Linha>();
  return publico(gravado!);
}

/** Exclusão segura: apaga o texto extraído e marca o anexo; só quem o enviou. */
export async function excluir(ctx: Contexto, id: string): Promise<boolean> {
  const { db, empresaId, usuarioId, agora } = ctx;
  const a = await db
    .prepare(
      `SELECT id FROM anexos WHERE empresa_id = ? AND id = ? AND autor_id = ? AND estado <> 'excluido'`,
    )
    .bind(empresaId, id, usuarioId)
    .first();
  if (!a) return false;
  await db.batch([
    db
      .prepare(`DELETE FROM anexo_trechos WHERE empresa_id = ? AND anexo_id = ?`)
      .bind(empresaId, id),
    db
      .prepare(
        `UPDATE anexos SET estado = 'excluido', caracteres = 0, atualizado_em = ? WHERE empresa_id = ? AND id = ?`,
      )
      .bind(agora, empresaId, id),
    auditoria(db, {
      empresaId,
      agora,
      atorTipo: 'usuario',
      atorId: usuarioId,
      acao: 'anexo.excluido',
      entidade: 'anexo',
      entidadeId: id,
    }),
  ]);
  return true;
}

/** Blocos de texto para o prompt dos Guardiões: trechos curtos com a origem, dentro de um teto. */
export async function documentosParaPrompt(
  db: D1Database,
  empresaId: string,
  conversaId: string,
  teto: number,
  /** Quem vai ler: o servidor filtra por Guardião e perfil (ANX-SEG); sem isto nada é entregue. */
  leitor: { guardiao: IdGuardiao; perfil: Perfil },
): Promise<string[]> {
  const rodada = conversaId.includes(':') ? conversaId.split(':')[0]! : null;
  const r = await db
    .prepare(
      `SELECT a.id, a.nome, t.origem, t.texto FROM anexos a JOIN anexo_trechos t ON t.anexo_id = a.id AND t.empresa_id = a.empresa_id
        WHERE a.empresa_id = ? AND a.estado = 'extraido'
          AND ((a.vinculo IN ('conversa', 'livro') AND a.vinculo_id = ?) OR (a.vinculo = 'rodada' AND a.vinculo_id = ?))
        ORDER BY a.criado_em, a.id, t.ordem LIMIT 200`,
    )
    .bind(empresaId, conversaId, rodada ?? '')
    .all<{ id: string; nome: string; origem: string; texto: string }>();
  const saida: string[] = [];
  let usado = 0;
  let retidos = 0;
  const anterior = new Map<string, EscopoLeitura[]>();
  for (const l of r.results) {
    let exigidos = escoposExigidos(l.texto);
    // Continuação de uma seção sem rótulo próprio: vale o que o trecho anterior do mesmo documento exigia.
    if (exigidos.length === 0) exigidos = anterior.get(l.id) ?? [];
    anterior.set(l.id, exigidos);
    if (!liberadoPara(leitor.guardiao, leitor.perfil, exigidos)) {
      retidos += 1;
      continue;
    }
    const linha = `[${l.nome} — ${l.origem}] ${l.texto}`;
    if (usado + linha.length > teto) break;
    usado += linha.length;
    saida.push(linha);
  }
  if (retidos > 0)
    saida.push(
      `(${retidos} trecho(s) do documento foram retidos pelo servidor por estarem fora da sua área de acesso; não peça nem suponha esse conteúdo.)`,
    );
  return saida;
}
