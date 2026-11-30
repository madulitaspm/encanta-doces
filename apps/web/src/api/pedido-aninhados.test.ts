import { describe, expect, it } from 'vitest';
import { contrato } from '../testes/contratos';
import { criarValidadorPedido } from './validadores03c';

/**
 * Lacuna de cobertura da 03C (revisão complementar): devoluções, ocorrências e compromissos
 * aninhados no detalhe do pedido. Textos livres (N6) só para a proprietária; valores só com
 * `pedidos:valores`; ausente nunca vira zero. Os registros são injetados sobre a resposta real.
 */
type Obj = Record<string, unknown>;
const base = contrato<Obj>('03c/pedido-detalhe-proprietaria').corpo;
const corpo = {
  ...base,
  devolucoes: [
    {
      id: 'd1',
      entrega_item_id: 'ei',
      quantidade: 1,
      tipo: 'fisica',
      destino_fisico: 'descarte_registrado',
      data_efetiva: '2027-01-15',
      motivo: 'SENT_MOTIVO',
      evidencia: 'SENT_EVID',
    },
  ],
  ocorrencias: [
    {
      id: 'o1',
      data_efetiva: '2027-01-15',
      estado: 'pendente',
      valor_relatado_centavos: 3870,
      motivo: 'SENT_MOTIVO_OC',
      evidencia: 'SENT_EVID_OC',
    },
  ],
};

describe('detalhe do pedido: devoluções e ocorrências por perfil', () => {
  it('proprietária recebe os textos livres e o valor relatado', () => {
    const p = criarValidadorPedido('proprietaria')(corpo);
    expect(p.devolucoes[0]).toMatchObject({ motivo: 'SENT_MOTIVO', evidencia: 'SENT_EVID' });
    expect(p.ocorrencias[0]).toMatchObject({
      motivo: 'SENT_MOTIVO_OC',
      valorRelatadoCentavos: 3870,
    });
  });

  it.each(['producao', 'atendimento', 'marketing'] as const)(
    '%s: nenhum texto livre é copiado (mesmo que um servidor o enviasse)',
    (perfil) => {
      const saida = JSON.stringify(criarValidadorPedido(perfil)(corpo));
      expect(saida).not.toContain('SENT_');
    },
  );

  it('sem valor enviado, o valor relatado é nulo, nunca zero', () => {
    const semValor = Object.fromEntries(
      Object.entries((corpo.ocorrencias as Obj[])[0]!).filter(
        ([k]) => k !== 'valor_relatado_centavos',
      ),
    );
    const p = criarValidadorPedido('producao')({ ...corpo, ocorrencias: [semValor] });
    expect(p.ocorrencias[0]?.valorRelatadoCentavos).toBeNull();
  });
});
