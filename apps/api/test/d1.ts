import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';

/**
 * Banco D1 LOCAL (workerd via Miniflare) para testes. Nada é criado remotamente.
 */
export interface BancoTeste {
  db: D1Database;
  fechar: () => Promise<void>;
}

const raizApi = fileURLToPath(new URL('..', import.meta.url));

/** Divide um arquivo SQL em instruções, respeitando blocos BEGIN ... END de triggers. */
export function dividirSql(sql: string): string[] {
  const semComentarios = sql
    .split('\n')
    .filter((linha) => !linha.trim().startsWith('--'))
    .join('\n');
  const instrucoes: string[] = [];
  let atual = '';
  let dentroDeTrigger = false;
  for (const linha of semComentarios.split('\n')) {
    atual += linha + '\n';
    const t = linha.trim().toUpperCase();
    if (t.startsWith('CREATE TRIGGER')) dentroDeTrigger = true;
    if (dentroDeTrigger) {
      if (t === 'END;') {
        instrucoes.push(atual.trim());
        atual = '';
        dentroDeTrigger = false;
      }
    } else if (t.endsWith(';')) {
      instrucoes.push(atual.trim());
      atual = '';
    }
  }
  if (atual.trim()) instrucoes.push(atual.trim());
  return instrucoes;
}

export async function aplicarMigracao(db: D1Database, caminhoRelativoApi: string): Promise<void> {
  const sql = readFileSync(`${raizApi}${caminhoRelativoApi}`, 'utf8');
  for (const instrucao of dividirSql(sql)) {
    await db.prepare(instrucao).run();
  }
}

/** Todas as migrações versionadas, em ordem. */
export const MIGRACOES = readdirSync(`${raizApi}migrations`)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => `migrations/${f}`);

export async function criarBancoTeste(migracoes: string[] = MIGRACOES): Promise<BancoTeste> {
  const mf = new Miniflare({
    modules: true,
    script: 'export default { fetch() { return new Response(null, { status: 204 }); } };',
    d1Databases: { DB: 'teste-local' },
  });
  const db = (await mf.getD1Database('DB')) as unknown as D1Database;
  for (const m of migracoes) await aplicarMigracao(db, m);
  return { db, fechar: () => mf.dispose() };
}

/** Semeia as empresas e usuários FICTÍCIOS de `seed/dev.sql`. */
export async function semearDev(db: D1Database): Promise<void> {
  await aplicarMigracao(db, 'seed/dev.sql');
}

export async function criarBancoSemeado(): Promise<BancoTeste> {
  const banco = await criarBancoTeste();
  await semearDev(banco.db);
  return banco;
}
