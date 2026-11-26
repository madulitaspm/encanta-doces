import { describe, expect, it } from 'vitest';
import { POLITICA_PROVISORIA } from './arredondamento';
import { fracao } from './fracao';
import { calcularRendimento } from './rendimento';
import {
  aplicarMovimento,
  disponivel,
  divergenciaRendimento,
  saldoDeMovimentos,
  SALDO_ZERO,
} from './estoque';
import { avaliarLote, selecionarLotesParaBaixa, type Lote } from './lotes';
import { conhecido, desconhecido } from './valor';

const P = POLITICA_PROVISORIA;

describe('calculadora de rendimento (p.6)', () => {
  const itens = [
    { insumoId: 'leite-condensado', dimensao: 'massa' as const, quantidadeMilesimos: 395_000n },
    { insumoId: 'creme', dimensao: 'volume' as const, quantidadeMilesimos: 200_000n },
  ];
  it('escala proporcionalmente e indica arredondamentos', () => {
    const r = calcularRendimento(itens, 10, 15, P);
    expect(r.fator).toEqual(fracao(3, 2));
    expect(r.itens[0]).toMatchObject({ quantidadeMilesimos: 592_500n, arredondado: false });
    const r2 = calcularRendimento(itens, 3, 1, P);
    expect(r2.itens[0]).toMatchObject({ quantidadeMilesimos: 131_667n, arredondado: true });
    expect(r2.itens[0]!.diferencaMilesimos).toEqual(fracao(1, 3));
  });
  it('modo receitas inteiras informa sobra', () => {
    const r = calcularRendimento(itens, 10, 15, P, { somenteReceitasInteiras: true });
    expect(r).toMatchObject({ receitasInteiras: 2, unidadesProduzidas: 20, sobraUnidades: 5 });
    expect(r.itens[1]!.quantidadeMilesimos).toBe(400_000n);
  });
  it('valida entradas', () => {
    expect(() => calcularRendimento(itens, 0, 1, P)).toThrow();
    expect(() => calcularRendimento(itens, 10, 1.5, P)).toThrow();
  });
});

describe('estoque básico', () => {
  const entrada = { tipo: 'entrada_compra' as const, quantidadeMilesimos: 10_000n };
  it('entradas, reservas, liberação e saídas mantêm físico/reservado/disponível', () => {
    const r = saldoDeMovimentos([
      entrada,
      { tipo: 'reserva', quantidadeMilesimos: 4_000n },
      { tipo: 'saida_venda_reservada', quantidadeMilesimos: 3_000n },
      { tipo: 'liberacao_reserva', quantidadeMilesimos: 1_000n },
      { tipo: 'saida_venda', quantidadeMilesimos: 2_000n },
    ]);
    expect(r).toEqual({ ok: true, valor: { fisico: 5_000n, reservado: 0n } });
  });
  it('bloqueia estoque negativo (T-08) e uso de quantidade reservada', () => {
    expect(
      aplicarMovimento(SALDO_ZERO, { tipo: 'saida_venda', quantidadeMilesimos: 1n }),
    ).toMatchObject({
      ok: false,
      erro: 'ESTOQUE_NEGATIVO',
    });
    const s = { fisico: 10n, reservado: 8n };
    expect(
      aplicarMovimento(s, { tipo: 'consumo_producao', quantidadeMilesimos: 5n }),
    ).toMatchObject({
      erro: 'DISPONIVEL_INSUFICIENTE',
    });
    expect(aplicarMovimento(s, { tipo: 'reserva', quantidadeMilesimos: 3n })).toMatchObject({
      erro: 'DISPONIVEL_INSUFICIENTE',
    });
    expect(
      aplicarMovimento(s, { tipo: 'liberacao_reserva', quantidadeMilesimos: 9n }),
    ).toMatchObject({ erro: 'RESERVA_INSUFICIENTE' });
    expect(
      aplicarMovimento(s, { tipo: 'saida_venda_reservada', quantidadeMilesimos: 9n }),
    ).toMatchObject({ erro: 'RESERVA_INSUFICIENTE' });
    expect(disponivel(s)).toBe(2n);
  });
  it('ajustes e descarte exigem evidência; quantidade deve ser positiva', () => {
    expect(
      aplicarMovimento(SALDO_ZERO, { tipo: 'ajuste_positivo', quantidadeMilesimos: 1n }),
    ).toMatchObject({
      erro: 'EVIDENCIA_OBRIGATORIA',
    });
    expect(
      aplicarMovimento(SALDO_ZERO, {
        tipo: 'ajuste_positivo',
        quantidadeMilesimos: 1n,
        evidencia: 'contagem 26/11',
      }),
    ).toMatchObject({ ok: true });
    expect(
      aplicarMovimento(
        { fisico: 5n, reservado: 0n },
        { tipo: 'descarte', quantidadeMilesimos: 1n, evidencia: ' ' },
      ),
    ).toMatchObject({
      erro: 'EVIDENCIA_OBRIGATORIA',
    });
    expect(
      aplicarMovimento(SALDO_ZERO, { tipo: 'entrada_compra', quantidadeMilesimos: 0n }),
    ).toMatchObject({
      erro: 'QUANTIDADE_NAO_POSITIVA',
    });
  });
  it('histórico inválido informa o movimento problemático', () => {
    expect(saldoDeMovimentos([{ tipo: 'perda', quantidadeMilesimos: 1n }])).toEqual({
      ok: false,
      erro: 'ESTOQUE_NEGATIVO',
      detalhe: 'movimento 0',
    });
  });
  it('produção realizada evidencia divergência de rendimento', () => {
    expect(
      divergenciaRendimento({ consumos: [], unidadesPrevistas: 10n, unidadesProduzidas: 9n }),
    ).toEqual({
      diferenca: -1n,
      divergente: true,
    });
    expect(
      divergenciaRendimento({ consumos: [], unidadesPrevistas: 10n, unidadesProduzidas: 10n })
        .divergente,
    ).toBe(false);
  });
});

describe('lotes e validade alimentar', () => {
  const lote = (
    id: string,
    validade: Lote['validade'],
    saldo = 5_000n,
    estado: Lote['estado'] = 'disponivel',
  ): Lote => ({
    id,
    itemId: 'bolo-pote-ficticio',
    estado,
    validade,
    saldoMilesimos: saldo,
  });
  const hoje = '2026-11-26';

  it('lote vencido é bloqueado para oferta e reserva (T-09)', () => {
    const a = avaliarLote(lote('l1', conhecido('2026-11-25')), hoje);
    expect(a).toMatchObject({
      estadoEfetivo: 'vencido',
      podeOfertar: false,
      podeReservar: false,
      acaoSugerida: 'encaminhar_descarte_ou_avaliacao_segura',
    });
  });
  it('no dia da validade: bloqueado no padrão conservador; liberado se a regra permitir', () => {
    expect(avaliarLote(lote('l1', conhecido(hoje)), hoje).podeOfertar).toBe(false);
    expect(
      avaliarLote(lote('l1', conhecido(hoje)), hoje, { ofertarNoDiaDaValidade: true }).podeOfertar,
    ).toBe(true);
  });
  it('validade ausente ou estimada não é inventada: fica a confirmar e bloqueada', () => {
    expect(avaliarLote(lote('l1', desconhecido('não informada')), hoje)).toMatchObject({
      podeOfertar: false,
      motivos: ['VALIDADE_A_CONFIRMAR'],
      acaoSugerida: 'confirmar_validade',
    });
    expect(avaliarLote(lote('l1', conhecido('2026-12-10', 'estimado')), hoje).motivos).toContain(
      'VALIDADE_ESTIMADA',
    );
  });
  it('estado indisponível ou sem saldo bloqueia', () => {
    expect(
      avaliarLote(lote('l1', conhecido('2026-12-10'), 5n, 'bloqueado'), hoje).motivos,
    ).toContain('ESTADO_INDISPONIVEL');
    expect(avaliarLote(lote('l1', conhecido('2026-12-10'), 0n), hoje).motivos).toContain(
      'SEM_SALDO',
    );
    expect(avaliarLote(lote('l1', conhecido('2026-12-10')), hoje)).toMatchObject({
      podeOfertar: true,
      motivos: [],
    });
  });
  it('rejeita datas inválidas', () => {
    expect(() => avaliarLote(lote('l1', conhecido('26/11/2026')), hoje)).toThrow();
    expect(() => avaliarLote(lote('l1', conhecido('2026-12-10')), 'hoje')).toThrow();
  });
  it('baixa por venda usa validade mais próxima e nunca lote vencido ou a confirmar', () => {
    const lotes = [
      lote('vencido', conhecido('2026-11-20'), 9_000n),
      lote('sem-data', desconhecido('?'), 9_000n),
      lote('b', conhecido('2026-12-05'), 3_000n),
      lote('a', conhecido('2026-11-28'), 2_000n),
    ];
    expect(selecionarLotesParaBaixa(lotes, 4_000n, hoje)).toEqual({
      ok: true,
      valor: [
        { loteId: 'a', quantidadeMilesimos: 2_000n },
        { loteId: 'b', quantidadeMilesimos: 2_000n },
      ],
    });
    expect(selecionarLotesParaBaixa(lotes, 6_000n, hoje)).toMatchObject({
      ok: false,
      erro: 'SALDO_LIBERADO_INSUFICIENTE',
    });
    expect(selecionarLotesParaBaixa(lotes, 0n, hoje)).toMatchObject({
      ok: false,
      erro: 'QUANTIDADE_NAO_POSITIVA',
    });
  });
  it('desempate determinístico por id quando a validade é igual', () => {
    const lotes = [
      lote('z', conhecido('2026-12-01'), 1_000n),
      lote('y', conhecido('2026-12-01'), 1_000n),
    ];
    const r = selecionarLotesParaBaixa(lotes, 1_000n, hoje);
    expect(r.ok && r.valor[0]!.loteId).toBe('y');
  });
});
