import { describe, expect, it } from 'vitest';
import {
  dataNoFuso,
  descreverPendencia,
  formatarData,
  FUSO_EMPRESA,
  inicioDoMes,
  validarPeriodo,
} from './periodo';

describe('período e fuso da empresa (Auditoria 015)', () => {
  it('o fuso usado é o mesmo padrão do servidor', () => {
    expect(FUSO_EMPRESA).toBe('America/Sao_Paulo');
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
