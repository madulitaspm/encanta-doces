import { describe, expect, it } from 'vitest';
import { ehAvancoRetido } from '../src/http/https';

const u = (caminho: string) => new URL(`https://exemplo.workers.dev${caminho}`);

describe('Tábula: requisição retida só no avanço da própria rodada', () => {
  it('vale apenas POST em /avancar com processar=1', () => {
    expect(ehAvancoRetido('POST', u('/api/tabula/rodadas/abc-123/avancar?processar=1'))).toBe(true);
  });
  it.each([
    ['GET', '/api/tabula/rodadas/abc/avancar?processar=1'],
    ['POST', '/api/tabula/rodadas/abc/avancar'],
    ['POST', '/api/tabula/rodadas/abc/avancar?processar=0'],
    ['POST', '/api/tabula/rodadas/abc/falas/1/lida?processar=1'],
    ['POST', '/api/conversas/abc/mensagens?processar=1'],
    ['POST', '/api/tabula/rodadas/../x/avancar?processar=1'],
  ])('%s %s não é retida', (metodo, caminho) => {
    expect(ehAvancoRetido(metodo, u(caminho))).toBe(false);
  });
});
