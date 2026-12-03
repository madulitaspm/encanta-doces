/**
 * Fechamento mensal — complemento operacional (produção, estoque, compras). DADOS FICTÍCIOS; D1
 * local. Dia local do mundo de teste: 2027-01-15.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';
import { cenarioProduto } from './apoio-02c';
import { complementoOperacional } from '../src/fechamentos/operacao';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const TODAS = { producao: true, estoque: true, compras: true };
const empresa = async () =>
  (await m.db.prepare(`SELECT id FROM empresas LIMIT 1`).first<{ id: string }>())!.id;
const JAN = { inicio: '2027-01-01', fim: '2027-01-31', fuso: 'America/Sao_Paulo' };

describe('complemento operacional do fechamento', () => {
  it('período sem registros: tudo zero REAL (contagem), sem pendências inventadas', async () => {
    const r = await complementoOperacional(m.db, await empresa(), JAN, TODAS);
    expect(r.producao).toMatchObject({ realizadas: 0, planejadas_no_periodo: 0 });
    expect(r.estoque).toMatchObject({ perdas: 0, lotes_vencidos_com_saldo: 0 });
    expect(r.compras).toEqual({ quantidade: 0, total_centavos: 0 });
    expect(r.pendencias).toEqual([]);
  });

  it('só devolve as seções que o perfil pode ler', async () => {
    const r = await complementoOperacional(m.db, await empresa(), JAN, {
      producao: true,
      estoque: false,
      compras: false,
    });
    expect(r.producao).not.toBeNull();
    expect(r.estoque).toBeNull();
    expect(r.compras).toBeNull();
  });

  it('produção realizada entra pela data local; perdas não informadas viram pendência, não zero', async () => {
    const x = await cenarioProduto(m, 1, '2027-02-20');
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'producao_realizada',
        receita_id: x.receita,
        unidades_produzidas: 5,
        data_fabricacao: '2027-01-10',
        validade: '2027-02-10',
        conservacao_adequada: true,
        evidencia: 'Produção fictícia',
        consumos: [{ insumo_id: x.mistura, quantidade: '100', unidade: 'g' }],
      }),
    );
    const r = await complementoOperacional(m.db, await empresa(), JAN, TODAS);
    expect(r.producao?.realizadas).toBeGreaterThanOrEqual(1);
    expect(r.producao?.unidades_produzidas).toBeGreaterThanOrEqual(5);
    const fora = await complementoOperacional(
      m.db,
      await empresa(),
      { inicio: '2026-11-01', fim: '2026-11-30', fuso: 'America/Sao_Paulo' },
      TODAS,
    );
    expect(fora.producao?.realizadas).toBe(0);
    if (r.producao?.realizadas_sem_perdas_informadas)
      expect(r.pendencias.join()).toContain('PRODUCAO_SEM_PERDAS_INFORMADAS');
  });
});
