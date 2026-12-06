/**
 * D15.1 — receitas compostas: o custo da sub-receita entra na ficha da receita que a usa,
 * propaga em cascata e ciclos são bloqueados. DADOS FICTÍCIOS.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  aprovarGrupo,
  criarMundo,
  enviarEProcessar,
  receitaFicticia,
  type Mundo,
} from './apoio-02a';
import { bloqueios, um } from './apoio-02c';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const frac = (t: string) => {
  const [n, d] = t.split('/');
  return Number(n) / Number(d ?? 1);
};

async function preparar() {
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'receita',
      nome: 'Cobertura fictícia',
      preparo: 'Misturar.',
      rendimento_unidades: 5,
      tempo_minutos: 10,
      perda_pb: 0,
      energia_centavos: 0,
      embalagem_dispensada: true,
      itens: [{ nome: 'Mistura fictícia', quantidade: '500', unidade: 'g' }],
    }),
  );
  await aprovarGrupo(
    m,
    await enviarEProcessar(
      m,
      receitaFicticia({
        nome: 'Bolo composto fictício',
        produto: { nome: 'Bolo composto fictício' },
      }),
    ),
  );
  for (const e of [
    { insumo: 'Mistura fictícia', preco_centavos: 4000, conteudo: '1', unidade: 'kg' },
    { insumo: 'Pote fictício', preco_centavos: 1500, conteudo: '10', unidade: 'un' },
  ])
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'preco_insumo',
        data_referencia: '2026-11-20',
        fornecedor: 'Fornecedor fictício',
        ...e,
      }),
    );
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 1800 }),
  );
  await m.cron(3);
  await m.cron(3);
  const sub = await um<{ id: string }>(
    m,
    `SELECT id FROM receitas WHERE nome = 'Cobertura fictícia'`,
  );
  const pai = await um<{ id: string }>(
    m,
    `SELECT id FROM receitas WHERE nome = 'Bolo composto fictício'`,
  );
  return { sub: sub.id, pai: pai.id };
}

const fichaVigente = (receita: string) =>
  um<{ unitario_exato: string | null; premissas: string }>(
    m,
    `SELECT f.unitario_exato, f.premissas FROM fichas_tecnicas f JOIN receitas r ON r.versao_vigente_id = f.receita_versao_id
      WHERE r.id = ? ORDER BY f.calculada_em DESC, f.rowid DESC LIMIT 1`,
    receita,
  );

describe('D15.1 — receitas compostas', () => {
  it('o custo da sub-receita entra na ficha, sem alterar o histórico, e ciclo é bloqueado', async () => {
    const { sub, pai } = await preparar();
    const antes = await fichaVigente(pai);
    const custoSub = frac((await fichaVigente(sub)).unitario_exato!);
    expect(custoSub).toBeGreaterThan(0);

    const g = await enviarEProcessar(m, {
      tipo: 'receita_composicao',
      receita_id: pai,
      componentes: [{ sub_receita_id: sub, quantidade_milesimos: 2000 }],
    });
    expect(bloqueios(g, 'receita.definir_composicao')).toBe('');
    await aprovarGrupo(m, g);
    await m.cron(4);

    const depois = await fichaVigente(pai);
    // 2 unidades rendidas da cobertura, divididas pelo rendimento (10) da receita composta.
    expect(frac(depois.unitario_exato!) - frac(antes.unitario_exato!)).toBeCloseTo(
      (2 * custoSub) / 10,
      6,
    );
    expect(depois.premissas).toContain('Cobertura fictícia');
    // ficha anterior preservada (histórico não é reescrito)
    const n = await um<{ n: number }>(
      m,
      `SELECT COUNT(*) AS n FROM fichas_tecnicas f JOIN receitas r ON r.versao_vigente_id = f.receita_versao_id WHERE r.id = ?`,
      pai,
    );
    expect(n.n).toBeGreaterThanOrEqual(2);

    // ciclo: a cobertura não pode usar o bolo que já usa a cobertura
    const ciclo = await enviarEProcessar(m, {
      tipo: 'receita_composicao',
      receita_id: sub,
      componentes: [{ sub_receita_id: pai, quantidade_milesimos: 1000 }],
    });
    expect(bloqueios(ciclo, 'receita.definir_composicao')).toMatch(/Ciclo/);
  });

  it('versão esperada desatualizada é bloqueada; auto-referência é recusada no contrato', async () => {
    const { sub, pai } = await preparar();
    const g = await enviarEProcessar(m, {
      tipo: 'receita_composicao',
      receita_id: pai,
      versao_esperada: 3,
      componentes: [{ sub_receita_id: sub, quantidade_milesimos: 1000 }],
    });
    expect(bloqueios(g, 'receita.definir_composicao')).toMatch(/desatualizada/);
    const r = await m.json('POST', '/api/entradas', 'dona', {
      tipo: 'estruturada',
      conteudo: {
        tipo: 'receita_composicao',
        receita_id: pai,
        componentes: [{ sub_receita_id: pai, quantidade_milesimos: 1000 }],
      },
    });
    expect(r.status).toBe(400);
  });
});
