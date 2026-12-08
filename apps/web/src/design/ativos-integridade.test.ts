import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ATIVOS } from './ativos';

/**
 * B07 — integridade e estado de aprovação dos arquivos visuais. Registrar um arquivo no manifesto
 * NÃO o aprova: referência da proprietária e GIF de estudo não são ativo oficial aprovado.
 */
const RAIZ = join(__dirname, '../../../..');
const PUBLICO = join(RAIZ, 'apps/web/public');
const PASTA = join(PUBLICO, 'assets/identidade-visual');
interface Entrada {
  arquivo: string;
  sha256: string;
  bytes: number;
  formato: string;
  largura: number;
  altura: number;
  quadros: number;
  classe: string;
  aprovado_como_ativo_oficial: boolean;
  usado_na_interface: boolean;
  correspondencia_confirmada: boolean;
}
const manifesto = JSON.parse(
  readFileSync(join(RAIZ, 'docs/ATIVOS_VISUAIS_MANIFESTO.json'), 'utf8'),
) as { arquivos: Entrada[] };

function listar(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? listar(p) : [p];
  });
}
const caminho = (e: Entrada) => join(PUBLICO, e.arquivo.replace(/^public\//, ''));

describe('B07 — arquivos visuais: integridade (hash, tamanho, formato)', () => {
  it('cada arquivo do manifesto existe e tem o mesmo SHA-256 e tamanho registrados', () => {
    expect(manifesto.arquivos).toHaveLength(9);
    for (const e of manifesto.arquivos) {
      expect(existsSync(caminho(e)), e.arquivo).toBe(true);
      const b = readFileSync(caminho(e));
      expect(createHash('sha256').update(b).digest('hex'), e.arquivo).toBe(e.sha256);
      expect(b.length, e.arquivo).toBe(e.bytes);
    }
  });
  it('o conteúdo é do formato declarado (cabeçalho real) e as dimensões do manifesto conferem (GIF)', () => {
    for (const e of manifesto.arquivos) {
      const b = readFileSync(caminho(e));
      if (e.formato === 'WEBP') {
        expect(b.subarray(0, 4).toString('latin1')).toBe('RIFF');
        expect(b.subarray(8, 12).toString('latin1')).toBe('WEBP');
      } else {
        expect(e.formato).toBe('GIF');
        expect(b.subarray(0, 6).toString('latin1')).toBe('GIF89a');
        expect([b.readUInt16LE(6), b.readUInt16LE(8)]).toEqual([e.largura, e.altura]);
        expect(e.quadros).toBe(9);
      }
    }
  });
  it('não há arquivo visual fora do manifesto (nada entra sem inventário), exceto o README', () => {
    const noManifesto = new Set(manifesto.arquivos.map((e) => caminho(e)));
    const soltos = listar(PASTA).filter((p) => !noManifesto.has(p) && !p.endsWith('README.md'));
    expect(soltos.map((p) => relative(PUBLICO, p))).toEqual([]);
  });
});

describe('B07 — referência ou estudo NÃO é ativo oficial aprovado', () => {
  it('nenhum arquivo está aprovado nem em uso na interface; classes distintas', () => {
    for (const e of manifesto.arquivos) {
      expect(e.aprovado_como_ativo_oficial, e.arquivo).toBe(false);
      expect(e.usado_na_interface, e.arquivo).toBe(false);
      expect(e.correspondencia_confirmada, e.arquivo).toBe(false);
    }
    const classes = manifesto.arquivos.reduce<Record<string, number>>(
      (a, e) => ({ ...a, [e.classe]: (a[e.classe] ?? 0) + 1 }),
      {},
    );
    expect(classes).toEqual({
      referencia_enviada_pela_proprietaria: 7,
      estudo_animado_nao_oficial: 2,
    });
  });
  it('os GIFs de estudo e as referências nunca são ativo (D16: só os recortes aprovados, em pastas oficiais)', () => {
    expect(JSON.stringify(ATIVOS)).not.toMatch(/dancando|identidade-visual|\.gif/i);
    const manifestoD16 = JSON.parse(
      readFileSync(join(RAIZ, 'docs/ATIVOS_D16_MANIFESTO.json'), 'utf8'),
    ) as { arquivos: { id: string; arquivo: string; sha256: string; aprovacao: string }[] };
    const comArquivo = ATIVOS.filter((a) => a.arquivo !== null);
    expect(manifestoD16.arquivos.map((m) => m.id).sort()).toEqual(
      comArquivo.map((a) => a.id).sort(),
    );
    for (const m of manifestoD16.arquivos) {
      const b = readFileSync(join(PUBLICO, m.arquivo.replace(/^public\//, '')));
      expect(createHash('sha256').update(b).digest('hex'), m.id).toBe(m.sha256);
      expect(m.aprovacao).toMatch(/aprovação visual da proprietária/);
    }
    const aviso = readFileSync(join(__dirname, 'ativos.json'), 'utf8');
    expect(aviso).toMatch(/aprovação visual da proprietária/);
  });
  it('nenhum código da interface embute uma referência ou estudo como recurso fixo', () => {
    const fontes = listar(join(RAIZ, 'apps/web/src')).filter((p) => /\.(ts|tsx|css)$/.test(p));
    for (const p of fontes) {
      const local = relative(RAIZ, p);
      if (local.includes('/testes/') || /\.(test|spec)\.[^.]+$/.test(local)) continue;
      const t = readFileSync(p, 'utf8');
      for (const e of manifesto.arquivos) {
        expect(t, `${local}: ${e.arquivo}`).not.toContain(basename(e.arquivo));
      }
      // A biblioteca D03 valida um diretório permitido; isso não registra arte oficial nem
      // embute um arquivo específico. O prefixo não deve aparecer no restante da interface.
      const fonte =
        local === 'apps/web/src/paginas/materiais/integridade.ts'
          ? t.replace("'assets/identidade-visual/'", '')
          : t;
      expect(fonte, local).not.toMatch(/identidade-visual|dancando\.gif|referencias\/0\d/);
    }
  });
});
