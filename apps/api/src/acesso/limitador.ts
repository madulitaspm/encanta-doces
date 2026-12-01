import { hashDe } from './nucleo';

/**
 * Limitador de tentativas em D1 (janela fixa). Devolve `true` se a tentativa ainda é permitida.
 * A chave nunca contém o IP em claro: só o hash.
 */
export async function permitirTentativa(
  db: D1Database,
  p: { acao: string; origem: string; limite: number; janelaMs: number; agora: number },
): Promise<boolean> {
  const janela = Math.floor(p.agora / p.janelaMs);
  const chave = `${p.acao}:${await hashDe(p.origem)}`;
  const r = await db
    .prepare(
      `INSERT INTO tentativas_acesso (chave, janela, contagem) VALUES (?, ?, 1)
       ON CONFLICT (chave, janela) DO UPDATE SET contagem = contagem + 1
       RETURNING contagem`,
    )
    .bind(chave, janela)
    .first<{ contagem: number }>();
  const n = r?.contagem ?? 1;
  // Limpeza barata: ao abrir uma janela nova, apaga as de mais de 2 janelas atrás.
  if (n === 1)
    await db
      .prepare(`DELETE FROM tentativas_acesso WHERE janela < ?`)
      .bind(janela - 2)
      .run();
  return n <= p.limite;
}
