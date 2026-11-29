import { describe, expect, it } from 'vitest';
import {
  dataNoFuso,
  descreverPendencia,
  formatarData,
  FUSO_PADRAO,
  formatarInstante,
  fusoReconhecido,
  inicioDoMes,
  validarPeriodo,
} from './periodo';

describe('período e fuso da empresa (Auditoria 015)', () => {
  it('o padrão do produto é o mesmo do servidor; só vale quando o servidor não informa fuso válido', () => {
    expect(FUSO_PADRAO).toBe('America/Sao_Paulo');
    expect(fusoReconhecido('America/Manaus')).toBe(true);
    for (const ruim of ['', 'Marte/Olimpo', 'x'.repeat(80), 42, null, undefined])
      expect(fusoReconhecido(ruim)).toBe(false);
  });

  it('o fuso da empresa (do servidor) comanda o dia e a hora exibidos, não o do aparelho', () => {
    const instante = new Date('2027-03-10T02:30:00Z'); // 23:30 do dia 9 em São Paulo; 22:30 em Manaus
    expect(dataNoFuso(instante, 'America/Sao_Paulo')).toBe('2027-03-09');
    expect(dataNoFuso(instante, 'Asia/Tokyo')).toBe('2027-03-10');
    expect(formatarInstante(instante.getTime(), 'America/Manaus')).toBe('09/03/2027, 22:30');
    expect(formatarInstante(instante.getTime(), 'America/Sao_Paulo')).toBe('09/03/2027, 23:30');
    // fuso inválido nunca quebra a tela: usa o padrão do produto.
    expect(formatarInstante(instante.getTime(), 'Marte/Olimpo')).toBe('09/03/2027, 23:30');
  });

  it('"hoje" é o dia de São Paulo, não o do aparelho (virada de dia)', () => {
    // 02:30 UTC de 28/11 ainda é 23:30 de 27/11 em São Paulo (UTC−3)
    expect(dataNoFuso(new Date('2026-11-28T02:30:00Z'))).toBe('2026-11-27');
    // 03:00 UTC já é 00:00 de 28/11 em São Paulo
    expect(dataNoFuso(new Date('2026-11-28T03:00:00Z'))).toBe('2026-11-28');
    // aparelho em outro fuso (Tóquio) não muda o dia da empresa
    expect(dataNoFuso(new Date('2026-11-28T02:30:00Z'), 'America/Sao_Paulo')).toBe('2026-11-27');
    expect(dataNoFuso(new Date('2026-11-28T02:30:00Z'), 'Asia/Tokyo')).toBe('2026-11-28');
  });

  it('virada de mês: 1º de dezembro às 01:00 UTC ainda é novembro em São Paulo', () => {
    const hoje = dataNoFuso(new Date('2026-12-01T01:00:00Z'));
    expect(hoje).toBe('2026-11-30');
    expect(inicioDoMes(hoje)).toBe('2026-11-01');
  });

  it('início do mês parte do texto da data', () => {
    expect(inicioDoMes('2027-01-15')).toBe('2027-01-01');
  });

  it('formatação e validação de datas', () => {
    expect(formatarData('2026-11-27')).toBe('27/11/2026');
    expect(formatarData(null)).toBe('Sem informação');
    expect(formatarData('27/11/2026')).toBe('Sem informação');
    expect(validarPeriodo('2026-11-02', '2026-11-01')).toMatch(/anterior/);
    expect(validarPeriodo('', '2026-11-01')).toMatch(/duas datas/);
    expect(validarPeriodo('2026-11-01', '2026-11-01')).toBeNull();
  });

  it('pendências conhecidas são traduzidas; desconhecidas aparecem como vieram', () => {
    expect(descreverPendencia('MOVIMENTO_NAO_CONCILIADO:2')).toContain('não conciliados: 2');
    expect(descreverPendencia('CODIGO_NOVO')).toBe('CODIGO_NOVO');
  });
});
