import { describe, expect, it } from 'vitest';
import {
  AVISO_SIMULACAO,
  ErroIA,
  executarComOrcamento,
  ProvedorSimulado,
  type NovaReserva,
  type Orcamento,
  type RegistroConsumo,
} from './index';

class RegistroMemoria implements RegistroConsumo {
  linhas = new Map<string, { dia: string; estimado: number; real: number | null }>();
  total = (dia: string) =>
    [...this.linhas.values()]
      .filter((l) => l.dia === dia)
      .reduce((s, l) => s + (l.real ?? l.estimado), 0);
  async reservar(r: NovaReserva, o: Orcamento) {
    if (this.total(r.periodo.dia) + r.estimadoMicroUsd > o.diarioMicroUsd)
      return { ok: false as const, motivo: 'ORCAMENTO' as const };
    this.linhas.set(r.id, { dia: r.periodo.dia, estimado: r.estimadoMicroUsd, real: null });
    return { ok: true as const };
  }
  async liquidar(id: string, uso: { custoMicroUsd: number }) {
    this.linhas.get(id)!.real = uso.custoMicroUsd;
  }
}

const fixtures = [
  { proposito: 'extrair' as const, entrada: 'receita de teste', conteudo: { rendimento: null } },
];
const precoFicticio = { microUsdPorTokenEntrada: 1, microUsdPorTokenSaida: 2 };

describe('IA simulada', () => {
  it('marca toda resposta como simulação', async () => {
    const p = new ProvedorSimulado('test', fixtures);
    const r = await p.executar({
      proposito: 'extrair',
      entrada: ' receita de teste ',
      maxTokensSaida: 100,
    });
    expect(r).toMatchObject({
      provedor: 'SIMULADO',
      simulacao: true,
      conteudo: { aviso: AVISO_SIMULACAO, simulacao: true },
    });
    expect(p.simulacao).toBe(true);
  });
  it('não inventa resposta para entrada sem fixture', async () => {
    const p = new ProvedorSimulado('development', fixtures);
    await expect(
      p.executar({ proposito: 'extrair', entrada: 'outra', maxTokensSaida: 10 }),
    ).rejects.toMatchObject({
      codigo: 'SEM_FIXTURE',
    });
  });
  it('recusa ser criada fora de development/test', () => {
    for (const amb of ['production', 'staging', ''])
      expect(() => new ProvedorSimulado(amb, fixtures)).toThrow(ErroIA);
  });
});

describe('controle de consumo', () => {
  const deps = (registro: RegistroConsumo, orcamento: Orcamento) => {
    let n = 0;
    return {
      provedor: new ProvedorSimulado('test', fixtures, precoFicticio),
      registro,
      orcamento,
      periodo: { dia: '2026-11-26', mes: '2026-11' },
      agora: () => 0,
      novoId: () => `r${++n}`,
    };
  };
  const req = { proposito: 'extrair' as const, entrada: 'receita de teste', maxTokensSaida: 10 };
  // estimativa: ceil(16/3)=6 tokens × 1 + 10 × 2 = 26 micro-USD (fictício)

  it('reserva pela estimativa e liquida pelo custo real', async () => {
    const reg = new RegistroMemoria();
    await executarComOrcamento(deps(reg, { diarioMicroUsd: 100, mensalMicroUsd: 1000 }), req);
    const linha = [...reg.linhas.values()][0]!;
    expect(linha.estimado).toBe(26);
    expect(linha.real).toBeLessThanOrEqual(26);
  });
  it('bloqueia a chamada quando o orçamento seria excedido, sem chamar o provedor', async () => {
    const reg = new RegistroMemoria();
    await expect(
      executarComOrcamento(deps(reg, { diarioMicroUsd: 25, mensalMicroUsd: 1000 }), req),
    ).rejects.toMatchObject({
      codigo: 'ORCAMENTO_EXCEDIDO',
    });
    expect(reg.linhas.size).toBe(0);
  });
  it('falha do provedor liquida pela estimativa (conservador)', async () => {
    const reg = new RegistroMemoria();
    await expect(
      executarComOrcamento(deps(reg, { diarioMicroUsd: 100, mensalMicroUsd: 1000 }), {
        ...req,
        entrada: 'sem fixture',
      }),
    ).rejects.toMatchObject({ codigo: 'SEM_FIXTURE' });
    expect([...reg.linhas.values()][0]!.real).toBe([...reg.linhas.values()][0]!.estimado);
  });
  it('rejeita estimativa inválida', async () => {
    const d = deps(new RegistroMemoria(), { diarioMicroUsd: 100, mensalMicroUsd: 100 });
    d.provedor.estimarCustoMicroUsd = () => -1;
    await expect(executarComOrcamento(d, req)).rejects.toThrow(RangeError);
  });
});
