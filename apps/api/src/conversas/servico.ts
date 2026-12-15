import { IDS_GUARDIOES, type IdGuardiao } from '@encanta/guardians';
import type { Context } from 'hono';
import type { Configuracao, Env } from '../config';
import { pode, type Perfil, type PrincipalUsuario } from '../auth/rbac';
import { ErroCentral } from '../central/tipos';
import { politicaDoPerfil, semRestricao } from '../protecao/politica';

/**
 * Conversas do Conselho (Fase 03E) e leitura de conteúdo de terceiros (C5, C6, C7).
 *
 * - C5: a conversa pertence a quem a criou. Qualquer outra pessoa (outro usuário, outra empresa,
 *   recurso inexistente) recebe o MESMO 404 uniforme; respostas privadas saem com `no-store`.
 * - D1: fora a proprietária, só Produção entra, e só na sala do Mestre das Receitas.
 * - C6/C7 (D6/N3): conteúdo de TERCEIROS fica FECHADO para todos, inclusive a proprietária, até
 *   existir trilha de leitura funcional e auditada. A trilha existe (tabela imutável, gravada ANTES
 *   de devolver o conteúdo, falha fechada), mas o portão só abre em AMBIENTE DE TESTE, por opção
 *   explícita do código de teste: nunca em desenvolvimento nem produção.
 */
export type Ambiente = {
  Bindings: Env;
  Variables: { config: Configuracao; usuario: PrincipalUsuario };
};
export type C = Context<Ambiente>;

export const SALAS: readonly IdGuardiao[] = IDS_GUARDIOES;

/** Salas por perfil (D1): proprietária nas sete; Produção só em `producao`; os demais, nenhuma. */
export function salasDoPerfil(perfil: Perfil): readonly IdGuardiao[] {
  if (perfil === 'proprietaria') return SALAS;
  if (perfil === 'producao') return ['producao'];
  return [];
}
export const podeNaSala = (perfil: Perfil, sala: string): boolean =>
  (salasDoPerfil(perfil) as readonly string[]).includes(sala);

export interface OpcoesApp {
  /** Só testes: injeta o modelo (roteirizado) dos agentes. Em runtime vem da configuração. */
  agentes?: import('../agentes/manipulador').DependenciasAgentes;
  /** Só vale com `APP_ENV=test`. Abre a leitura de terceiros (com trilha) para os testes de C6/C7. */
  leituraDeTerceiros?: boolean;
  /** Só testes: chaves públicas do Cloudflare Access (em runtime vêm de `https://<time>/cdn-cgi/access/certs`). */
  buscarChavesAccess?: import('../auth/access').BuscarChaves;
  /** Só testes: injeta o conversor de documentos (PDF). Em runtime é o `toMarkdown` do Workers AI. */
  conversor?: import('../anexos/servico').Conversor;
}

export const naoEncontrado = () => new ErroCentral(404, 'NAO_ENCONTRADO');

/** Cabeçalhos de resposta privada. */
export function privado(c: C): void {
  c.header('cache-control', 'no-store');
  c.header('pragma', 'no-cache');
}

/**
 * C6/C7: leitura de conteúdo cujo autor NÃO é quem lê. Sem o portão de teste aberto, ou sem
 * `auditoria:ler`, a resposta é o 404 uniforme. Com o portão aberto, a leitura é REGISTRADA antes
 * de qualquer conteúdo ser devolvido; se o registro falhar, o erro propaga e nada é entregue.
 */
export async function liberarLeituraDeTerceiros(
  c: C,
  opcoes: OpcoesApp,
  alvo: { tipo: 'conversa' | 'entrada'; id: string; autorId: string },
  agora: number,
): Promise<void> {
  const u = c.get('usuario');
  const portao = opcoes.leituraDeTerceiros === true && c.get('config').ambiente === 'test';
  if (!portao || !pode(u, 'auditoria:ler')) throw naoEncontrado();
  await c.env.DB.prepare(
    `INSERT INTO auditoria_leituras (id, empresa_id, leitor_id, alvo_tipo, alvo_id, autor_id, ocorrido_em) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(crypto.randomUUID(), u.empresaId, u.id, alvo.tipo, alvo.id, alvo.autorId, agora)
    .run();
}

const parse = (s: unknown): unknown => (typeof s === 'string' ? JSON.parse(s) : s);

/**
 * Situação de uma entrada (recebida → processada/falhou → grupo criado). Perfil restrito recebe só
 * a projeção explícita: código do erro, códigos das ações propostas e quantidade de perguntas
 * (A017-01); título e perguntas são texto de guardião e ficam com quem decide.
 */
export async function situacaoDaEntrada(
  db: D1Database,
  empresaId: string,
  entradaId: string,
  perfil: Perfil,
): Promise<{ entrada: Record<string, unknown>; grupo: Record<string, unknown> | null } | null> {
  const e = await db
    .prepare(
      `SELECT id, tipo, status, erro, simulacao, recebida_em, correlacao_id, sha256 FROM entradas WHERE empresa_id = ? AND id = ?`,
    )
    .bind(empresaId, entradaId)
    .first<Record<string, unknown> & { erro: string | null }>();
  if (!e) return null;
  const g = await db
    .prepare(
      `SELECT id, titulo, perguntas FROM grupos_aprovacao WHERE empresa_id = ? AND entrada_id = ?`,
    )
    .bind(empresaId, entradaId)
    .first<{ id: string; titulo: string; perguntas: string }>();
  if (semRestricao(politicaDoPerfil(perfil)))
    return { entrada: e, grupo: g ? { ...g, perguntas: parse(g.perguntas) } : null };
  const codigo = e.erro ? (/^[A-Z][A-Z0-9_]{2,60}/.exec(e.erro)?.[0] ?? 'ERRO') : null;
  const entrada = { ...e, erro: codigo };
  if (!g) return { entrada, grupo: null };
  const acoes = await db
    .prepare(
      `SELECT DISTINCT action_type FROM propostas WHERE empresa_id = ? AND grupo_id = ? ORDER BY action_type`,
    )
    .bind(empresaId, g.id)
    .all<{ action_type: string }>();
  return {
    entrada,
    grupo: {
      id: g.id,
      titulo: `Proposta: ${acoes.results.map((x) => x.action_type).join(', ') || 'em preparo'}`,
      perguntas: [],
      quantidade_perguntas: (parse(g.perguntas) as unknown[]).length,
    },
  };
}
