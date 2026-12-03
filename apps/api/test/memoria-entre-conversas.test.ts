/** Memória entre conversas: autoria, isolamento por pessoa e por Guardião. DADOS FICTÍCIOS; D1 local. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarMundo, type Mundo } from './apoio-02a';
import { recuperarConversasAnteriores } from '../src/agentes/manipulador';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

async function ids() {
  const e = (await m.db.prepare(`SELECT id FROM empresas LIMIT 1`).first<{ id: string }>())!.id;
  const us = (
    await m.db
      .prepare(`SELECT id FROM usuarios WHERE empresa_id = ? ORDER BY id`)
      .bind(e)
      .all<{ id: string }>()
  ).results.map((u) => u.id);
  return { e, a: us[0]!, b: us[1] ?? us[0]! };
}

async function conversa(
  e: string,
  autor: string,
  sala: string,
  n: string,
  pergunta: string,
  resposta: string,
  em: number,
) {
  await m.db
    .prepare(
      `INSERT INTO conversas (id, empresa_id, sala, autor_id, criado_em) VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(`c-${n}`, e, sala, autor, em)
    .run();
  await m.db
    .prepare(
      `INSERT INTO mensagens (id, empresa_id, conversa_id, autor_id, conteudo, criado_em) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(`m-${n}`, e, `c-${n}`, autor, pergunta, em)
    .run();
  await m.db
    .prepare(
      `INSERT INTO agente_respostas (id, empresa_id, conversa_id, mensagem_id, usuario_id, guardiao, estado, texto, criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, ?, ?, 'respondida', ?, ?, ?)`,
    )
    .bind(`r-${n}`, e, `c-${n}`, `m-${n}`, autor, sala, resposta, em, em)
    .run();
}

describe('recuperação entre conversas', () => {
  it('traz só as conversas da MESMA pessoa com o MESMO guardião, sem a conversa atual', async () => {
    const { e, a, b } = await ids();
    await conversa(e, a, 'financeiro', '1', 'Como foi o caixa?', 'Caixa fictício ok', 1_000);
    await conversa(e, a, 'producao', '2', 'E o estoque?', 'Estoque fictício', 2_000);
    await conversa(e, a, 'financeiro', '3', 'Pergunta atual', 'Resposta atual', 3_000);
    if (b !== a)
      await conversa(e, b, 'financeiro', '4', 'Pergunta de outra pessoa', 'Segredo alheio', 4_000);
    const r = await recuperarConversasAnteriores(m.db, e, a, 'financeiro', 'c-3');
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('Como foi o caixa?');
    expect(r.join()).not.toContain('Estoque fictício');
    expect(r.join()).not.toContain('Segredo alheio');
    expect(r.join()).not.toContain('Resposta atual');
    expect(r[0]).toContain('reconsulte');
  });
});
