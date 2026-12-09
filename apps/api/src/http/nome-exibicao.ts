import type { D1Database } from '@cloudflare/workers-types';

/** Aparar espaços; vazio vira null (sem nome → só a saudação). false = inválido (controle/tamanho). */
export function normalizarNome(bruto: string): string | null | false {
  const nome = bruto.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (nome === '') return null;
  if (nome.length > 40) return false;
  // Só letras (qualquer idioma), espaço, apóstrofo, hífen e ponto: nada de marcação nem controles.
  if (!/^[\p{L}][\p{L}\p{M} '’.\-]*$/u.test(nome)) return false;
  return nome;
}

export async function nomeDeExibicao(db: D1Database, usuarioId: string): Promise<string | null> {
  const r = await db
    .prepare(`SELECT nome_exibicao FROM preferencias_usuario WHERE usuario_id = ?`)
    .bind(usuarioId)
    .first<{ nome_exibicao: string | null }>();
  return r?.nome_exibicao ?? null;
}
