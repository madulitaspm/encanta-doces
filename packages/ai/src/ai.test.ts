import { describe, expect, it, vi } from 'vitest';
import {
  AVISO_SIMULACAO,
  ErroIA,
  executarComOrcamento,
  ProvedorSimulado,
  reconciliar,
  type Liquidacao,
  type NovaReserva,
  type Orcamento,
  type ProvedorIA,
  type RegistroConsumo,
  type ResultadoLiquidacao,
} from './index';

/** Registro em memória com a mesma semântica do D1 (limite reservado, bloqueio, idempotência). */
class RegistroMemoria implements RegistroConsumo {
  linhas = new Map<
    string,
    { dia: string; limite: number; status: 'reservado' | 'liquidado'; l?: Liquidacao }
  >();
  falharLiquidacao = 0;
  bloqueada = () =>
    [...this.linhas.values()].some(
      (x) => x.status === 'liquidado' && x.l!.custoMicroUsd > x.limite,
    );
  total = (dia: string) =>
    [...this.linhas.values()]
      .filter((x) => x.dia === dia)
      .reduce((s, x) => s + (x.l?.custoMicroUsd ?? x.limite), 0);
  async reservar(r: NovaReserva, o: Orcamento) {
    if (this.bloqueada()) return { ok: false as const, motivo: 'IA_BLOQUEADA' as const };
    if (this.total(r.periodo.dia) + r.limiteMicroUsd > o.diarioMicroUsd)
      return { ok: false as const, motivo: 'ORCAMENTO' as const };
    this.linhas.set(r.id, { dia: r.periodo.dia, limite: r.limiteMicroUsd, status: 'reservado' });
    return { ok: true as const };
  }
  async liquidar(id: string, l: Liquidacao): Promise<ResultadoLiquidacao> {
    if (this.falharLiquidacao > 0) {
      this.falharLiquidacao--;
      throw new Error('D1 indisponível (simulado)');
    }
    const x = this.linhas.get(id);
    if (!x) return 'inexistente';
    if (x.status === 'liquidado')
      return JSON.stringify(x.l) === JSON.stringify(l) ? 'ja_liquidado' : 'conflito';
    x.status = 'liquidado';
    x.l = l;
    return 'liquidado';
  }
}

const fixtures = [
  { proposito: 'extrair' as const, entrada: 'receita de teste', conteudo: { rendimento: null } },
];
const precoFicticio = { microUsdPorTokenEntrada: 1, microUsdPorTokenSaida: 2 };
const req = { proposito: 'extrair' as const, entrada: 'receita de teste', maxTokensSaida: 10 };
// Fictício: estimativa = ceil(16/3)=6 + ceil(10/2)=5×2 → 16; limite = 16×1 + 10×2 = 36.

let sequencia = 0; // IDs únicos entre chamadas concorrentes
const deps = (
  registro: RegistroConsumo,
  orcamento: Orcamento,
  provedor: ProvedorIA = new ProvedorSimulado('test', fixtures, precoFicticio),
) => {
  return {
    provedor,
    registro,
    orcamento,
    periodo: { dia: '2026-11-26', mes: '2026-11' },
    agora: () => 0,
    novoId: () => `r${++sequencia}`,
  };
};
const amplo = { diarioMicroUsd: 1_000, mensalMicroUsd: 10_000 };

describe('IA simulada', () => {
  it('marca toda resposta como simulação', async () => {
    const p = new ProvedorSimulado('test', fixtures);
    const r = await p.executar({ ...req, entrada: ' receita de teste ' });
    expect(r).toMatchObject({
      provedor: 'SIMULADO',
      simulacao: true,
      conteudo: { aviso: AVISO_SIMULACAO, simulacao: true },
    });
  });
  it('não inventa resposta para entrada sem fixture', async () => {
    await expect(
      new ProvedorSimulado('development', fixtures).executar({ ...req, entrada: 'outra' }),
    ).rejects.toMatchObject({
      codigo: 'SEM_FIXTURE',
    });
  });
  it('recusa ser criada fora de development/test e rejeita preço inválido', () => {
    for (const amb of ['production', 'staging', ''])
      expect(() => new ProvedorSimulado(amb, fixtures)).toThrow(ErroIA);
    expect(
      () =>
        new ProvedorSimulado('test', fixtures, {
          microUsdPorTokenEntrada: 0.5,
          microUsdPorTokenSaida: 1,
        }),
    ).toThrow(RangeError);
  });
  it('estimativa (informativa) é distinta do limite máximo verificável', () => {
    const p = new ProvedorSimulado('test', fixtures, precoFicticio);
    expect(p.estimarCustoMicroUsd(req)).toBe(16);
    expect(p.limitePorChamada(req)).toMatchObject({ maxMicroUsd: 36, verificavel: true });
  });
});

describe('orçamento por limite máximo (Auditoria 003, ponto 1)', () => {
  it('reserva o LIMITE, não a estimativa', async () => {
    const reg = new RegistroMemoria();
    const r = await executarComOrcamento(deps(reg, amplo), req);
    expect(reg.linhas.get(r.consumoId)!.limite).toBe(36);
    expect(r).toMatchObject({ liquidacao: 'liquidada', limiteViolado: false });
  });

  it('custo real acima da estimativa (mas ≤ limite), em chamadas concorrentes, não excede o orçamento', async () => {
    const reg = new RegistroMemoria();
    const caro: ProvedorIA = {
      id: 'SIMULADO',
      simulacao: true,
      estimarCustoMicroUsd: () => 10,
      limitePorChamada: () => ({ maxMicroUsd: 40, verificavel: true, fundamento: 'teste' }),
      executar: async () => ({
        provedor: 'SIMULADO',
        simulacao: true,
        conteudo: null,
        uso: { tokensEntrada: 1, tokensSaida: 1, custoMicroUsd: 40 },
      }),
    };
    const r = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        executarComOrcamento(deps(reg, { diarioMicroUsd: 100, mensalMicroUsd: 1000 }, caro), req),
      ),
    );
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(2);
    expect(reg.total('2026-11-26')).toBe(80); // pela estimativa (10) teriam passado 10 chamadas = 400
  });

  it('violação do limite pelo provedor bloqueia novas chamadas', async () => {
    const reg = new RegistroMemoria();
    const violador: ProvedorIA = {
      id: 'SIMULADO',
      simulacao: true,
      estimarCustoMicroUsd: () => 5,
      limitePorChamada: () => ({ maxMicroUsd: 10, verificavel: true, fundamento: 'teste' }),
      executar: async () => ({
        provedor: 'SIMULADO',
        simulacao: true,
        conteudo: null,
        uso: { tokensEntrada: 1, tokensSaida: 1, custoMicroUsd: 25 },
      }),
    };
    const r = await executarComOrcamento(deps(reg, amplo, violador), req);
    expect(r.limiteViolado).toBe(true);
    await expect(executarComOrcamento(deps(reg, amplo), req)).rejects.toMatchObject({
      codigo: 'IA_BLOQUEADA',
    });
  });

  it('uso inválido informado pelo provedor é tratado como violação', async () => {
    const reg = new RegistroMemoria();
    const p: ProvedorIA = {
      id: 'SIMULADO',
      simulacao: true,
      estimarCustoMicroUsd: () => 1,
      limitePorChamada: () => ({ maxMicroUsd: 10, verificavel: true, fundamento: 't' }),
      executar: async () => ({
        provedor: 'SIMULADO',
        simulacao: true,
        conteudo: null,
        uso: { tokensEntrada: -1, tokensSaida: 0, custoMicroUsd: 1.5 },
      }),
    };
    expect((await executarComOrcamento(deps(reg, amplo, p), req)).limiteViolado).toBe(true);
  });

  it('exige limite verificável e bloqueia API real', async () => {
    const base = new ProvedorSimulado('test', fixtures, precoFicticio);
    const semLimite: ProvedorIA = {
      ...base,
      id: 'SIMULADO',
      simulacao: true,
      estimarCustoMicroUsd: () => 1,
      executar: base.executar.bind(base),
      limitePorChamada: () => ({ maxMicroUsd: 10, verificavel: false, fundamento: 'nenhum' }),
    };
    await expect(
      executarComOrcamento(deps(new RegistroMemoria(), amplo, semLimite), req),
    ).rejects.toMatchObject({ codigo: 'LIMITE_NAO_VERIFICAVEL' });
    const real: ProvedorIA = {
      ...semLimite,
      simulacao: false,
      limitePorChamada: () => ({ maxMicroUsd: 10, verificavel: true, fundamento: 'x' }),
    };
    await expect(
      executarComOrcamento(deps(new RegistroMemoria(), amplo, real), req),
    ).rejects.toMatchObject({ codigo: 'USO_PROIBIDO' });
  });

  it('valida orçamento, maxTokensSaida e estimativa acima do limite', async () => {
    await expect(
      executarComOrcamento(
        deps(new RegistroMemoria(), { diarioMicroUsd: 2 ** 60, mensalMicroUsd: 1 }),
        req,
      ),
    ).rejects.toThrow(RangeError);
    await expect(
      executarComOrcamento(deps(new RegistroMemoria(), amplo), { ...req, maxTokensSaida: 0 }),
    ).rejects.toThrow(RangeError);
    const d = deps(new RegistroMemoria(), amplo);
    d.provedor.estimarCustoMicroUsd = () => 1_000;
    await expect(executarComOrcamento(d, req)).rejects.toThrow(/acima do limite/);
  });

  it('bloqueia antes de chamar o provedor quando o orçamento não comporta o limite', async () => {
    const p = new ProvedorSimulado('test', fixtures, precoFicticio);
    const espiao = vi.spyOn(p, 'executar');
    await expect(
      executarComOrcamento(
        deps(new RegistroMemoria(), { diarioMicroUsd: 35, mensalMicroUsd: 1000 }, p),
        req,
      ),
    ).rejects.toMatchObject({
      codigo: 'ORCAMENTO_EXCEDIDO',
    });
    expect(espiao).not.toHaveBeenCalled();
  });
});

describe('falha do fornecedor × falha de liquidação (Auditoria 003, ponto 2)', () => {
  it('falha do fornecedor: liquida pelo limite, uma única chamada, erro FALHA_PROVEDOR', async () => {
    const reg = new RegistroMemoria();
    const p = new ProvedorSimulado('test', fixtures, precoFicticio);
    const espiao = vi.spyOn(p, 'executar');
    const erro = await executarComOrcamento(deps(reg, amplo, p), {
      ...req,
      entrada: 'sem fixture',
    }).catch((e: unknown) => e);
    expect(erro).toMatchObject({
      codigo: 'FALHA_PROVEDOR',
      detalhes: { causa: 'SEM_FIXTURE', liquidacao: 'liquidada' },
    });
    expect(espiao).toHaveBeenCalledTimes(1);
    expect([...reg.linhas.values()][0]).toMatchObject({
      status: 'liquidado',
      l: { desfecho: 'falha_provedor', custoMicroUsd: 31 }, // limite: 11 + 10×2
    });
  });

  it('falha do fornecedor + falha de persistência: reserva preservada e pendência devolvida', async () => {
    const reg = new RegistroMemoria();
    reg.falharLiquidacao = 1;
    const erro = (await executarComOrcamento(deps(reg, amplo), {
      ...req,
      entrada: 'sem fixture',
    }).catch((e: unknown) => e)) as ErroIA;
    expect(erro.detalhes).toMatchObject({ liquidacao: 'pendente_reconciliacao' });
    expect([...reg.linhas.values()][0]!.status).toBe('reservado'); // ainda contabilizada pelo limite
  });

  it('sucesso + falha de liquidação: resposta entregue, provedor NÃO repetido, reconciliação idempotente', async () => {
    const reg = new RegistroMemoria();
    reg.falharLiquidacao = 1;
    const p = new ProvedorSimulado('test', fixtures, precoFicticio);
    const espiao = vi.spyOn(p, 'executar');
    const r = await executarComOrcamento(deps(reg, amplo, p), req);
    expect(espiao).toHaveBeenCalledTimes(1);
    expect(r.liquidacao).toBe('pendente_reconciliacao');
    expect(r.resposta.simulacao).toBe(true);
    expect(reg.linhas.get(r.consumoId)!.status).toBe('reservado');
    expect(reg.total('2026-11-26')).toBe(36); // contabilizada pelo limite enquanto pendente
    expect(await reconciliar(reg, r.pendencia!, 1)).toBe('liquidado');
    expect(await reconciliar(reg, r.pendencia!, 2)).toBe('ja_liquidado');
    expect(
      await reconciliar(
        reg,
        { ...r.pendencia!, liquidacao: { ...r.pendencia!.liquidacao, custoMicroUsd: 1 } },
        3,
      ),
    ).toBe('conflito');
  });

  it('liquidação recusada (conflito/inexistente) também vira pendência', async () => {
    const reg = new RegistroMemoria();
    reg.liquidar = async () => 'inexistente';
    const r = await executarComOrcamento(deps(reg, amplo), req);
    expect(r).toMatchObject({
      liquidacao: 'pendente_reconciliacao',
      pendencia: { erro: 'liquidação inexistente' },
    });
  });
});
