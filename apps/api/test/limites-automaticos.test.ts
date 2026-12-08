import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const limites = async () =>
  (
    await m.json<{
      limites: { chave: string; valor: number | null; versao: number | null; ativo: boolean }[];
    }>('GET', '/api/automacao/limites', 'dona')
  ).corpo.limites;

describe('limites das sugestões automáticas (Central)', () => {
  it('nasce inativo, só muda por proposta aprovada, versiona e pode ser desativado', async () => {
    expect((await limites()).every((l) => !l.ativo && l.valor === null)).toBe(true);

    const definir = await enviarEProcessar(m, {
      tipo: 'limite_automacao',
      chave: 'mensagem_sem_resposta_horas',
      acao: 'definir',
      valor: 12,
    });
    // Proposta apenas: nada vale antes da aprovação.
    expect((await limites())[0]!.ativo).toBe(false);
    await aprovarGrupo(m, definir);
    expect((await limites())[0]).toMatchObject({ valor: 12, versao: 1, ativo: true });

    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'limite_automacao',
        chave: 'mensagem_sem_resposta_horas',
        acao: 'definir',
        valor: 48,
        versao_esperada: 1,
      }),
    );
    expect((await limites())[0]).toMatchObject({ valor: 48, versao: 2 });

    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'limite_automacao',
        chave: 'mensagem_sem_resposta_horas',
        acao: 'desativar',
        versao_esperada: 2,
      }),
    );
    expect((await limites())[0]).toMatchObject({ valor: null, ativo: false });
  });

  it('valida a forma: definir sem valor, desativar com valor e dias acima de 60 são recusados', async () => {
    const base = { tipo: 'limite_automacao', chave: 'conteudo_sem_agenda_dias' };
    for (const corpo of [
      { ...base, acao: 'definir' },
      { ...base, acao: 'desativar', valor: 3 },
      { ...base, acao: 'definir', valor: 90 },
    ]) {
      const r = await m.json('POST', '/api/entradas', 'dona', corpo);
      expect(r.status, JSON.stringify(corpo)).toBe(400);
    }
  });

  it('a leitura exige clientes:ler (Produção não vê)', async () => {
    const r = await m.json('GET', '/api/automacao/limites', 'dev-producao');
    expect(r.status).toBe(403);
  });
});
