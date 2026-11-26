import { describe, expect, it } from 'vitest';
import {
  alertaCompromisso,
  ANTECEDENCIAS_PROVISORIAS,
  classificarJanela,
  concluirCompromisso,
  dataLocal,
  diasAte,
  gerarAlertas,
  marcarPago,
  type ItemCompromisso,
  type ItemFinanceiro,
  type ItemValidade,
} from './prazos';
import {
  avaliarCompra,
  avaliarVenda,
  chaveNFeValida,
  type Compra,
  type Venda,
} from './ocorrencias';
import { conhecido, desconhecido } from './valor';

describe('datas no fuso America/Sao_Paulo', () => {
  it('virada do dia: 02:59 UTC ainda é o dia anterior em São Paulo', () => {
    expect(dataLocal(Date.UTC(2026, 10, 27, 2, 59))).toBe('2026-11-26');
    expect(dataLocal(Date.UTC(2026, 10, 27, 3, 0))).toBe('2026-11-27');
    expect(dataLocal(Date.UTC(2026, 10, 27, 2, 59), 'UTC')).toBe('2026-11-27');
  });
  it('janelas hoje / 7 / 30 / vencido / futuro', () => {
    const h = '2026-11-26';
    expect(classificarJanela('2026-11-25', h)).toBe('vencido');
    expect(classificarJanela(h, h)).toBe('hoje');
    expect(classificarJanela('2026-12-03', h)).toBe('proximos_7');
    expect(classificarJanela('2026-12-26', h)).toBe('proximos_30');
    expect(classificarJanela('2026-12-27', h)).toBe('futuro');
    expect(diasAte('2027-01-01', '2026-12-31')).toBe(1);
    expect(() => diasAte('2026-02-30', h)).toThrow();
    expect(() => diasAte('ontem', h)).toThrow();
  });
});

describe('três domínios de alerta separados', () => {
  const hoje = '2026-11-26';
  const validade: ItemValidade = {
    dominio: 'validade_alimentar',
    id: 'v1',
    loteId: 'l1',
    validade: conhecido('2026-11-25'),
    descartado: false,
  };
  const conta: ItemFinanceiro = {
    dominio: 'vencimento_financeiro',
    id: 'f1',
    vencimento: '2026-11-25',
    valorCentavos: 15_000,
    status: 'aberto',
  };
  const entrega: ItemCompromisso = {
    dominio: 'compromisso',
    id: 'c1',
    tipo: 'entrega',
    data: conhecido('2026-11-25'),
    status: 'pendente',
  };

  it('itens vencidos no mesmo dia geram alertas em domínios distintos, com ações distintas', () => {
    const a = gerarAlertas([validade, conta, entrega], hoje);
    expect(a.validade_alimentar).toHaveLength(1);
    expect(a.vencimento_financeiro).toHaveLength(1);
    expect(a.compromisso).toHaveLength(1);
    expect(a.validade_alimentar[0]!.acoes).toEqual([
      'bloquear_oferta_e_reserva',
      'encaminhar_descarte_ou_avaliacao_segura',
    ]);
    expect(a.vencimento_financeiro[0]!.acoes).toEqual(['confirmar_pagamento_com_comprovante']);
    expect(a.compromisso[0]!.acoes).toEqual(['verificar_compromisso']);
    expect(a.vencimento_financeiro[0]!.acoes).not.toContain('bloquear_oferta_e_reserva');
  });

  it('deduplica alertas repetidos', () => {
    const a = gerarAlertas([conta, conta, validade, validade], hoje);
    expect(a.vencimento_financeiro).toHaveLength(1);
    expect(a.validade_alimentar).toHaveLength(1);
    expect(a.vencimento_financeiro[0]!.chaveDedupe).toBe('vencimento_financeiro:f1:vencido');
  });

  it('respeita antecedência por domínio', () => {
    const futura = { ...conta, vencimento: '2026-12-02' }; // 6 dias
    expect(gerarAlertas([futura], hoje).vencimento_financeiro).toHaveLength(1);
    expect(
      gerarAlertas([futura], hoje, { ...ANTECEDENCIAS_PROVISORIAS, vencimento_financeiro: 3 })
        .vencimento_financeiro,
    ).toHaveLength(0);
    const lote = { ...validade, validade: conhecido('2026-11-28') }; // 2 dias
    expect(gerarAlertas([lote], hoje).validade_alimentar[0]).toMatchObject({
      janela: 'proximos_7',
      acoes: [],
    });
    expect(
      gerarAlertas([{ ...lote, validade: conhecido('2026-12-20') }], hoje).validade_alimentar,
    ).toHaveLength(0);
    const ent = { ...entrega, data: conhecido('2026-12-20') };
    expect(gerarAlertas([ent], hoje).compromisso).toHaveLength(0);
  });

  it('validade sem confirmação gera alerta "a confirmar" com bloqueio; descartado não alerta', () => {
    const a = gerarAlertas([{ ...validade, validade: desconhecido('?') }], hoje);
    expect(a.validade_alimentar[0]).toMatchObject({
      janela: 'a_confirmar',
      acoes: ['confirmar_validade', 'bloquear_oferta_e_reserva'],
    });
    expect(gerarAlertas([{ ...validade, descartado: true }], hoje).validade_alimentar).toHaveLength(
      0,
    );
  });

  it('conta paga ou cancelada não alerta; pagamento nunca é inferido', () => {
    expect(gerarAlertas([{ ...conta, status: 'pago' }], hoje).vencimento_financeiro).toHaveLength(
      0,
    );
    expect(marcarPago(conta, {})).toMatchObject({ ok: false, erro: 'SEM_EVIDENCIA' });
    expect(marcarPago(conta, { comprovanteId: 'comp-1' })).toMatchObject({
      ok: true,
      valor: { status: 'pago' },
    });
    expect(
      marcarPago({ ...conta, status: 'cancelado' }, { confirmadoPor: 'proprietaria' }),
    ).toMatchObject({ erro: 'STATUS_INVALIDO' });
  });

  it('compromisso sem data pede confirmação; conclusão só com evidência', () => {
    expect(
      alertaCompromisso({ ...entrega, data: desconhecido('?') }, hoje, ANTECEDENCIAS_PROVISORIAS),
    ).toMatchObject({
      janela: 'a_confirmar',
      acoes: ['confirmar_data'],
    });
    expect(
      alertaCompromisso({ ...entrega, status: 'concluido' }, hoje, ANTECEDENCIAS_PROVISORIAS),
    ).toBeNull();
    expect(concluirCompromisso(entrega, '  ')).toMatchObject({ ok: false, erro: 'SEM_EVIDENCIA' });
    expect(concluirCompromisso(entrega, 'foto da entrega')).toMatchObject({
      ok: true,
      valor: { status: 'concluido' },
    });
    expect(concluirCompromisso({ ...entrega, status: 'cancelado' }, 'x')).toMatchObject({
      erro: 'STATUS_INVALIDO',
    });
  });
});

describe('identidade de ocorrências econômicas (hash não é identidade)', () => {
  const CHAVE = '43251100000000000001555500100000000110000006';
  const base: Compra = {
    id: 'c1',
    entradaId: 'e1',
    fornecedorId: 'f1',
    data: '2026-11-20',
    totalCentavos: 8_990,
  };

  it('valida chave NF-e (44 dígitos e DV módulo 11)', () => {
    expect(chaveNFeValida(CHAVE)).toBe(true);
    expect(chaveNFeValida(CHAVE.slice(0, 43) + '7')).toBe(false);
    expect(chaveNFeValida('123')).toBe(false);
  });

  it('mesma chave NF-e é duplicata confirmada (T-04), mesmo com hash diferente', () => {
    const r = avaliarCompra(
      { ...base, id: 'c2', entradaId: 'e2', chaveNFe: CHAVE, hashDocumento: 'h2' },
      [{ ...base, chaveNFe: CHAVE, hashDocumento: 'h1' }],
    );
    expect(r).toEqual({
      resultado: 'duplicata_confirmada',
      referencias: ['c1'],
      exigeDecisao: true,
      bloquearCriacao: true,
    });
  });

  it('fornecedor + número + série identificam a nota sem chave', () => {
    const r = avaliarCompra({ ...base, id: 'c2', numero: '123', serie: '1' }, [
      { ...base, numero: '123', serie: '1' },
    ]);
    expect(r.resultado).toBe('duplicata_confirmada');
  });

  it('mesmo hash de arquivo é apenas possível reenvio: pergunta, não bloqueia', () => {
    const r = avaliarCompra({ ...base, id: 'c2', fornecedorId: 'f9', hashDocumento: 'h1' }, [
      { ...base, hashDocumento: 'h1' },
    ]);
    expect(r).toEqual({
      resultado: 'possivel_reenvio',
      referencias: ['c1'],
      exigeDecisao: true,
      bloquearCriacao: false,
    });
  });

  it('notas diferentes com chaves válidas distintas não são duplicatas, mesmo com valores iguais', () => {
    const outra = '43251100000000000001555500100000000210000008';
    const valida = chaveNFeValida(outra) ? outra : null;
    expect(valida).not.toBeNull();
    const r = avaliarCompra({ ...base, id: 'c2', chaveNFe: outra }, [{ ...base, chaveNFe: CHAVE }]);
    expect(r.resultado).toBe('nova');
  });

  it('sem identificadores fortes, mesmo fornecedor/data/total é candidata: proprietária decide', () => {
    const r = avaliarCompra({ ...base, id: 'c2', entradaId: 'e2' }, [base]);
    expect(r).toMatchObject({
      resultado: 'candidata_duplicata',
      exigeDecisao: true,
      bloquearCriacao: false,
    });
    expect(avaliarCompra({ ...base, id: 'c2', totalCentavos: 1 }, [base]).resultado).toBe('nova');
  });

  const venda: Venda = {
    id: 'v1',
    entradaId: 'e1',
    itemEntrada: 0,
    hashEntrada: 'h-relato',
    produtoId: 'bolo-oreo-ficticio',
    quantidade: 8,
    precoCentavos: 1290,
    data: '2026-11-26',
  };

  it('duas vendas iguais de entradas diferentes são legítimas', () => {
    expect(
      avaliarVenda({ ...venda, id: 'v2', entradaId: 'e2', hashEntrada: 'h-outro' }, [venda])
        .resultado,
    ).toBe('nova');
  });
  it('duas vendas iguais na mesma entrada (itens distintos) são legítimas', () => {
    expect(avaliarVenda({ ...venda, id: 'v2', itemEntrada: 1 }, [venda]).resultado).toBe('nova');
  });
  it('reprocessar o mesmo item da mesma entrada é duplicata', () => {
    expect(avaliarVenda({ ...venda, id: 'v2' }, [venda])).toMatchObject({
      resultado: 'duplicata_confirmada',
      bloquearCriacao: true,
    });
  });
  it('o mesmo relato reenviado (mesmo hash, outra entrada) é possível reenvio', () => {
    expect(avaliarVenda({ ...venda, id: 'v2', entradaId: 'e2' }, [venda])).toMatchObject({
      resultado: 'possivel_reenvio',
      bloquearCriacao: false,
    });
  });
});
