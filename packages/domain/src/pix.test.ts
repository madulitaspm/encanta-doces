import { describe, expect, it } from 'vitest';
import { crc16, gerarPixCopiaECola, valorPix } from './pix';

describe('Pix Copia e Cola (BR Code)', () => {
  it('CRC16/CCITT-FALSE confere com o vetor padrão', () => {
    expect(crc16('123456789')).toBe('29B1');
  });
  it('valor em centavos vira texto com ponto, sem ponto flutuante', () => {
    expect(valorPix(5)).toBe('0.05');
    expect(valorPix(12345)).toBe('123.45');
    expect(valorPix(100)).toBe('1.00');
  });
  it('monta o payload com os campos obrigatórios e CRC válido', () => {
    const r = gerarPixCopiaECola({
      chave: 'chave-ficticia@exemplo.com',
      nome: 'Encanta Doces',
      cidade: 'São Paulo',
      valorCentavos: 4250,
      txid: 'CADERNETA001',
    });
    if (!r.ok) throw new Error(r.erro);
    const p = r.payload;
    expect(p.startsWith('000201')).toBe(true);
    expect(p).toContain('0014br.gov.bcb.pix');
    expect(p).toContain('5303986');
    expect(p).toContain('540542.50');
    expect(p).toContain('5802BR');
    expect(p).toContain('5913ENCANTA DOCES');
    expect(p).toContain('6009SAO PAULO');
    expect(p).toContain('0512CADERNETA001');
    expect(p.slice(-8, -4)).toBe('6304');
    expect(p.slice(-4)).toBe(crc16(p.slice(0, -4)));
  });
  it('sem valor omite o campo 54 e usa txid "***"', () => {
    const r = gerarPixCopiaECola({ chave: '12345678909', nome: 'Loja', cidade: 'Rio' });
    if (!r.ok) throw new Error(r.erro);
    expect(r.payload).not.toContain('54');
    expect(r.payload).toContain('62070503***');
  });
  it('recusa entradas inválidas em vez de gerar um código errado', () => {
    const base = { chave: 'x@y.com', nome: 'Loja', cidade: 'Rio' };
    const erro = (e: object) => {
      const r = gerarPixCopiaECola({ ...base, ...e });
      return r.ok ? 'ok' : r.erro;
    };
    expect(erro({ chave: ' ' })).toBe('CHAVE_INVALIDA');
    expect(erro({ nome: '###' })).toBe('NOME_INVALIDO');
    expect(erro({ valorCentavos: 0 })).toBe('VALOR_INVALIDO');
    expect(erro({ valorCentavos: 1.5 })).toBe('VALOR_INVALIDO');
    expect(erro({ txid: 'com espaço' })).toBe('TXID_INVALIDO');
  });
});
