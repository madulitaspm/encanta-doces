/**
 * Gravação atômica no D1 com guardas.
 *
 * O D1 não oferece transação interativa; `db.batch()` executa as instruções em uma única
 * transação e reverte tudo se qualquer uma falhar. Um `UPDATE ... WHERE versao = ?` que não
 * encontra linha NÃO gera erro (afeta 0 linhas) — por isso toda gravação condicionada começa
 * com uma GUARDA: um INSERT em `_guarda` cujo valor é uma subconsulta escalar. Se o registro
 * não existir ou a versão divergir, a subconsulta retorna NULL, o trigger aborta e nenhum
 * efeito dependente do lote é confirmado (ADR 0002).
 */

const IDENTIFICADOR = /^[a-z_][a-z0-9_]*$/;

function identificador(nome: string): string {
  if (!IDENTIFICADOR.test(nome)) throw new Error(`Identificador SQL inválido: ${nome}`);
  return nome;
}

/** Falha o lote se o registro não existir ou se a versão for diferente da esperada. */
export function guardaVersao(
  db: D1Database,
  tabela: string,
  id: string,
  versaoEsperada: number,
): D1PreparedStatement {
  const t = identificador(tabela);
  return db
    .prepare(
      `INSERT INTO _guarda (rotulo, ok) VALUES (?, (SELECT 1 FROM ${t} WHERE id = ? AND versao = ?))`,
    )
    .bind(`versao:${t}`, id, versaoEsperada);
}

/** Falha o lote se a condição (um SELECT que retorna 1 quando válida) não for satisfeita. */
export function guardaCondicao(
  db: D1Database,
  rotulo: string,
  selectRetornaUm: string,
  ...parametros: unknown[]
): D1PreparedStatement {
  return db
    .prepare(`INSERT INTO _guarda (rotulo, ok) VALUES (?, (${selectRetornaUm}))`)
    .bind(rotulo, ...parametros);
}

export type MotivoFalhaLote = 'GUARDA_FALHOU' | 'EFEITO_JA_EXECUTADO' | 'RESTRICAO' | 'ERRO';

export type ResultadoLote =
  | { ok: true; resultados: D1Result[] }
  | { ok: false; motivo: MotivoFalhaLote; erro: string };

export function classificarErro(erro: unknown): MotivoFalhaLote {
  const mensagem = erro instanceof Error ? erro.message : String(erro);
  if (mensagem.includes('GUARDA_FALHOU')) return 'GUARDA_FALHOU';
  if (mensagem.includes('UNIQUE constraint failed: execucoes_efeitos.chave'))
    return 'EFEITO_JA_EXECUTADO';
  if (/constraint failed|AUDITORIA_IMUTAVEL/i.test(mensagem)) return 'RESTRICAO';
  return 'ERRO';
}

/** Executa o lote de forma atômica e classifica a falha, sem lançar exceção. */
export async function executarLote(
  db: D1Database,
  instrucoes: D1PreparedStatement[],
): Promise<ResultadoLote> {
  try {
    const resultados = await db.batch(instrucoes);
    return { ok: true, resultados };
  } catch (erro) {
    return {
      ok: false,
      motivo: classificarErro(erro),
      erro: erro instanceof Error ? erro.message : String(erro),
    };
  }
}

/**
 * Registra a execução de um efeito de forma idempotente: a chave é inserida no MESMO lote
 * dos efeitos. Reexecução gera violação de UNIQUE, o lote inteiro é revertido e o resultado
 * é "já executado" — nunca um efeito duplicado.
 */
export function registroEfeito(
  db: D1Database,
  chave: string,
  tarefaId: string | null,
  agora: number,
): D1PreparedStatement {
  return db
    .prepare('INSERT INTO execucoes_efeitos (chave, tarefa_id, executado_em) VALUES (?, ?, ?)')
    .bind(chave, tarefaId, agora);
}
