import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gerarCss } from './gerar-css';
import tokens from './tokens.json';

const RAIZ_WEB = join(__dirname, '../..');
const SRC = join(RAIZ_WEB, 'src');

const luminancia = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16);
  const canal = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal((n >> 16) & 255) + 0.7152 * canal((n >> 8) & 255) + 0.0722 * canal(n & 255);
};
export const contraste = (a: string, b: string): number => {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

function arquivos(pasta: string): string[] {
  return readdirSync(pasta).flatMap((nome) => {
    const caminho = join(pasta, nome);
    return statSync(caminho).isDirectory() ? arquivos(caminho) : [caminho];
  });
}

describe('tokens (03A-2)', () => {
  it('o CSS gerado versionado coincide com tokens.json (sem divergência)', () => {
    const versionado = readFileSync(join(SRC, 'estilos/tokens.gerado.css'), 'utf8');
    expect(versionado).toBe(gerarCss());
  });

  it('os dois temas (Planner e Conselho) existem e têm os mesmos tokens', () => {
    const css = gerarCss();
    expect(css).toContain("[data-universo='planner']");
    expect(css).toContain("[data-universo='conselho']");
    expect(Object.keys(tokens.temas.planner).sort()).toEqual(
      Object.keys(tokens.temas.conselho).sort(),
    );
  });

  it('a paleta comercial da marca é a da prancha (docs/VISUAL_IDENTITY.json)', () => {
    const doc = JSON.parse(
      readFileSync(join(RAIZ_WEB, '../../docs/VISUAL_IDENTITY.json'), 'utf8'),
    ) as {
      brand: { palette: { role: string; hex: string }[] };
    };
    const hexes = doc.brand.palette.map((p) => p.hex.toLowerCase()).sort();
    expect(Object.values(tokens.marca).sort()).toEqual(hexes);
  });

  describe.each(['planner', 'conselho', 'grimorium'] as const)('contraste AA — tema %s', (tema) => {
    const paleta = tokens.temas[tema] as Record<string, string>;
    it.each(tokens['pares-de-contraste'])(
      '$texto sobre $fundo ≥ $minimo',
      ({ texto, fundo, minimo }) => {
        const t = paleta[texto];
        const f = paleta[fundo];
        expect(t, `token ${texto}`).toBeDefined();
        expect(f, `token ${fundo}`).toBeDefined();
        expect(contraste(t as string, f as string)).toBeGreaterThanOrEqual(minimo);
      },
    );
  });

  it('nenhuma cor literal fora dos tokens (componentes, estilos e páginas)', () => {
    const literal = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;
    const ignorados = ['tokens.gerado.css', 'tokens.json', 'ativos.json'];
    const ofensores = arquivos(SRC)
      .filter((f) => /\.(tsx?|css)$/.test(f))
      .filter((f) => !ignorados.some((i) => f.endsWith(i)))
      .filter((f) => !/\.test\.tsx?$/.test(f) && !f.includes('/testes/'))
      .filter((f) => literal.test(readFileSync(f, 'utf8')))
      .map((f) => relative(SRC, f));
    expect(ofensores).toEqual([]);
  });

  it('alvo mínimo de toque é 44 px e é o token usado pelos botões e campos', () => {
    expect(tokens['alvo-minimo-toque']).toBe('44px');
    const css = readFileSync(join(SRC, 'estilos/componentes.css'), 'utf8');
    expect(css).toMatch(/\.botao\s*{[^}]*min-height:\s*var\(--alvo-minimo\)/);
  });
});

describe('fontes auto-hospedadas (03A-2)', () => {
  const css = readFileSync(join(SRC, 'estilos/fontes.css'), 'utf8');

  it('todo @font-face aponta para um arquivo existente em public/fontes', () => {
    const urls = [...css.matchAll(/url\('([^']+)'\)/g)].map((m) => m[1] as string);
    expect(urls.length).toBeGreaterThanOrEqual(9);
    for (const u of urls) {
      expect(u.startsWith('/fontes/'), u).toBe(true);
      expect(existsSync(join(RAIZ_WEB, 'public', u)), u).toBe(true);
    }
  });

  it('cada família tem o texto da licença OFL ao lado', () => {
    for (const familia of [
      'bagel-fat-one',
      'caprasimo',
      'figtree',
      'dm-mono',
      'caveat',
      'cinzel',
    ]) {
      const licenca = readFileSync(
        join(RAIZ_WEB, `public/fontes/licencas/${familia}-OFL-1.1.txt`),
        'utf8',
      );
      expect(licenca).toContain('SIL Open Font License');
    }
  });

  it('Caprasimo substitui Cooper Black como fonte do título (Cooper Black só como reserva)', () => {
    expect(tokens.tipografia.titulo.startsWith('Caprasimo')).toBe(true);
  });

  it('nenhuma referência a servidores de terceiros no código-fonte nem no index.html', () => {
    const alvo = [
      ...arquivos(SRC).filter((f) => /\.(tsx?|css|json)$/.test(f)),
      join(RAIZ_WEB, 'index.html'),
    ].filter((f) => !/\.test\.tsx?$/.test(f) && !f.includes('/testes/'));
    const externo = /https?:\/\/(?!localhost|127\.0\.0\.1)/;
    const ofensores = alvo
      .filter((f) => externo.test(readFileSync(f, 'utf8')))
      .map((f) => relative(RAIZ_WEB, f));
    expect(ofensores).toEqual([]);
  });
});
