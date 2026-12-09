/** Caderneta Encantada: apuração pura e rotas de leitura. FICTÍCIO. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarMundo, type Mundo } from './apoio-02a';
import {
  apurarParcela,
  resumirPorCliente,
  vencimentoNoDia,
  type ParcelaBruta,
} from '../src/caderneta/extrato';

const p = (o: Partial<ParcelaBruta>): ParcelaBruta => ({
  clienteId: 'c1',
  parcelaId: 'p1',
  pedidoId: 'ped1',
  numero: 1,
  vencimento: '2027-01-30',
  liquidoCentavos: 10000,
  alocadoCentavos: 0,
  ...o,
});

describe('apuração da caderneta (pura)', () => {
  it('saldo = líquido − alocado; vencida só com saldo e data anterior a hoje', () => {
    expect(apurarParcela(p({ alocadoCentavos: 4000 }), '2027-01-15')).toMatchObject({
      saldoCentavos: 6000,
      vencida: false,
    });
    const v = apurarParcela(p({ vencimento: '2027-01-10' }), '2027-01-15');
    expect(v).toMatchObject({ vencida: true, diasDeAtraso: 5 });
    expect(
      apurarParcela(p({ vencimento: '2027-01-10', alocadoCentavos: 10000 }), '2027-01-15').vencida,
    ).toBe(false);
  });
  it('consolida por cliente: pendente, vencido e próximo vencimento; quitadas não entram', () => {
    const r = resumirPorCliente(
      [
        p({
          parcelaId: 'a',
          vencimento: '2027-01-05',
          liquidoCentavos: 3000,
          alocadoCentavos: 1000,
        }),
        p({ parcelaId: 'b', vencimento: '2027-01-30', liquidoCentavos: 5000 }),
        p({ parcelaId: 'c', liquidoCentavos: 2000, alocadoCentavos: 2000 }),
        p({ parcelaId: 'd', clienteId: 'c2', liquidoCentavos: 700 }),
      ],
      '2027-01-15',
    );
    expect(r.find((x) => x.clienteId === 'c1')).toEqual({
      clienteId: 'c1',
      pendenteCentavos: 7000,
      vencidoCentavos: 2000,
      parcelasPendentes: 2,
      proximoVencimento: '2027-01-30',
    });
    expect(r[0]!.clienteId).toBe('c1'); // maior vencido primeiro
  });
  it('vencimento recorrente no dia 30 usa o último dia em meses curtos', () => {
    expect(vencimentoNoDia(30, '2027-01-10')).toBe('2027-01-30');
    expect(vencimentoNoDia(30, '2027-02-10')).toBe('2027-02-28');
    expect(vencimentoNoDia(30, '2028-02-10')).toBe('2028-02-29');
  });
});

describe('rotas /api/caderneta', () => {
  let m: Mundo;
  beforeEach(async () => {
    m = await criarMundo();
  });
  afterEach(async () => m.fechar());

  it('proprietária lê a lista (vazia sem parcelas) e recebe 404 para cliente inexistente', async () => {
    const r = await m.json<{ clientes: unknown[]; hoje: string }>('GET', '/api/caderneta');
    expect(r.status).toBe(200);
    expect(r.corpo.clientes).toEqual([]);
    expect((await m.json('GET', '/api/caderneta/clientes/inexistente')).status).toBe(404);
  });

  it('prévia de lembretes: envio desativado, sem contato na resposta e vazia sem pendências', async () => {
    const r = await m.json<{ envio: string; itens: unknown[]; motivoDoEnvioDesativado: string }>(
      'GET',
      '/api/caderneta/lembretes',
    );
    expect(r.status).toBe(200);
    expect(r.corpo.envio).toBe('desativado');
    expect(r.corpo.itens).toEqual([]);
    expect(r.corpo.motivoDoEnvioDesativado).toMatch(/tarifado/);
    expect(JSON.stringify(r.corpo)).not.toMatch(/cliente_contato/);
  });
});
