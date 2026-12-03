import { describe, expect, it } from 'vitest';
import { prepararMensagem } from './modelos';

describe('D06 — preparar mensagem a partir de modelo', () => {
  it('preenche as variáveis autorizadas e mantém visível o que falta', () => {
    const r = prepararMensagem('Oi {{nome_cliente}}! Seu {{produto}} sai em {{data_entrega}}.', {
      nome_cliente: 'Maria Fictícia',
      produto: 'Bolo de pote',
    });
    expect(r.texto).toBe('Oi Maria Fictícia! Seu Bolo de pote sai em {{data_entrega}}.');
    expect(r.faltando).toEqual(['data_entrega']);
  });
  it('variável fora da lista nunca é preenchida', () => {
    const r = prepararMensagem('Seu CPF {{cpf}}', { nome_cliente: 'x' } as never);
    expect(r.texto).toBe('Seu CPF {{cpf}}');
    expect(r.nao_autorizadas).toEqual(['cpf']);
  });
});
