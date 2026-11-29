import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHAVES_PERMITIDAS, gravarMovimento, lerMovimento } from './preferencias';

describe('preferências visuais', () => {
  afterEach(() => vi.restoreAllMocks());

  it('a lista de chaves permitidas é fixa e só tem a preferência de movimento', () => {
    expect([...CHAVES_PERMITIDAS]).toEqual(['encanta:movimento']);
  });

  it('padrão é seguir o sistema; "reduzido" grava e desfazer apaga a chave', () => {
    expect(lerMovimento()).toBe('sistema');
    gravarMovimento('reduzido');
    expect(lerMovimento()).toBe('reduzido');
    gravarMovimento('sistema');
    expect(window.localStorage.getItem('encanta:movimento')).toBeNull();
  });

  it('valor desconhecido gravado por terceiros é ignorado', () => {
    window.localStorage.setItem('encanta:movimento', 'qualquer-coisa');
    expect(lerMovimento()).toBe('sistema');
  });

  it('armazenamento indisponível não derruba a tela', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(lerMovimento()).toBe('sistema');
    expect(() => gravarMovimento('reduzido')).not.toThrow();
    expect(() => gravarMovimento('sistema')).not.toThrow();
  });
});
