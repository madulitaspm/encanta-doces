import { describe, expect, it } from 'vitest';
import {
  duracaoDoPasso,
  passosDaReuniao,
  REUNIAO_INICIAL,
  reduzirReuniao,
  type FalaReal,
} from './reuniao';

const fala = (ordem: number, sala: string, texto: string | null, extra = {}): FalaReal => ({
  ordem,
  sala,
  sintese: false,
  estado: texto === null ? 'indisponivel' : 'respondida',
  texto,
  fontes: [],
  ...extra,
});

describe('passosDaReuniao', () => {
  it('cada fala real vira um passo, na ordem do servidor, sem inventar nada', () => {
    const p = passosDaReuniao(
      [
        fala(2, 'vendas', 'B', { fontes: [{ tipo: 'ferramenta', detalhe: 'x' }] }),
        fala(1, 'planner', 'A'),
      ],
      (s) => `G-${s}`,
    );
    expect(p.map((x) => [x.ordem, x.autor, x.texto, x.fontes])).toEqual([
      [1, 'G-planner', 'A', 0],
      [2, 'G-vendas', 'B', 1],
    ]);
  });
  it('sem texto mostra o estado registrado, e a síntese é do Sábio', () => {
    const [a, b] = passosDaReuniao(
      [fala(1, 'vendas', null), fala(2, 'planner', 'S', { sintese: true })],
      (s) => s,
    );
    expect(a).toMatchObject({ texto: 'indisponivel', semTexto: true });
    expect(b).toMatchObject({ autor: 'Síntese (Sábio)', sintese: true });
  });
});

describe('reduzirReuniao', () => {
  it('começa tocando; navegar à mão pausa; "Do início" volta a tocar', () => {
    let e = REUNIAO_INICIAL;
    e = reduzirReuniao(e, { tipo: 'avancar' }, 3);
    expect(e).toEqual({ indice: 1, tocando: false });
    e = reduzirReuniao(e, { tipo: 'voltar' }, 3);
    expect(e.indice).toBe(0);
    e = reduzirReuniao(e, { tipo: 'inicio' }, 3);
    expect(e).toEqual({ indice: 0, tocando: true });
  });
  it('respeita os limites e só avança sozinho enquanto toca', () => {
    expect(reduzirReuniao({ indice: 2, tocando: true }, { tipo: 'avancar' }, 3).indice).toBe(2);
    expect(reduzirReuniao({ indice: 0, tocando: true }, { tipo: 'voltar' }, 3).indice).toBe(0);
    expect(reduzirReuniao({ indice: 0, tocando: true }, { tipo: 'passo' }, 3).indice).toBe(1);
    expect(reduzirReuniao({ indice: 0, tocando: false }, { tipo: 'passo' }, 3).indice).toBe(0);
    expect(reduzirReuniao({ indice: 2, tocando: true }, { tipo: 'passo' }, 3).indice).toBe(2);
    expect(reduzirReuniao(REUNIAO_INICIAL, { tipo: 'ir', indice: 9 }, 3).indice).toBe(2);
    expect(reduzirReuniao(REUNIAO_INICIAL, { tipo: 'ir', indice: -1 }, 3).indice).toBe(0);
  });
  it('o tempo de leitura cresce com o texto', () => {
    expect(duracaoDoPasso('a'.repeat(200))).toBeGreaterThan(duracaoDoPasso('a'));
  });
});
