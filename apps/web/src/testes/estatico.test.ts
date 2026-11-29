import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..');

function arquivos(pasta: string): string[] {
  return readdirSync(pasta).flatMap((nome) => {
    const caminho = join(pasta, nome);
    return statSync(caminho).isDirectory() ? arquivos(caminho) : [caminho];
  });
}

/** Código de produção: exclui testes e apoio de testes. */
const producao = arquivos(SRC).filter(
  (f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.includes(`${join(SRC, 'testes')}`),
);
/** Lê o arquivo sem comentários (a documentação pode citar o que é proibido). */
const leitura = (f: string) =>
  readFileSync(f, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
const rel = (fs: string[]) => fs.map((f) => relative(SRC, f));

describe('regras de código verificadas sobre o fonte (03A)', () => {
  it('há código de produção para varrer (guarda contra varredura vazia)', () => {
    expect(producao.length).toBeGreaterThan(20);
  });

  it('armazenamento do navegador só é tocado em preferencias.ts (nada de API em localStorage, sessionStorage, IndexedDB, cookies, cache ou service worker)', () => {
    const proibido =
      /\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b|document\.cookie|\bcaches\b|serviceWorker|\bBroadcastChannel\b/;
    const ofensores = producao.filter(
      (f) => !f.endsWith('preferencias.ts') && proibido.test(leitura(f)),
    );
    expect(rel(ofensores)).toEqual([]);
  });

  it('preferencias.ts só usa a chave visual declarada', () => {
    const chaves = [...leitura(join(SRC, 'preferencias.ts')).matchAll(/'(encanta:[^']+)'/g)].map(
      (m) => m[1],
    );
    expect(new Set(chaves)).toEqual(new Set(['encanta:movimento']));
  });

  it('nenhuma escrita no servidor: só GET; fetch só no cliente da API', () => {
    const escrita = /method:\s*['"](POST|PUT|PATCH|DELETE)['"]|\.(post|put|patch|delete)\(/i;
    expect(rel(producao.filter((f) => escrita.test(leitura(f))))).toEqual([]);
    const usaFetch = producao.filter((f) => /\bfetch\(/.test(leitura(f)));
    expect(rel(usaFetch)).toEqual(['api/cliente.ts']);
  });

  it('nenhum cálculo de negócio: sem reduce, arredondamento, parseFloat nem aritmética sobre valores (fora do formatador)', () => {
    const calculo =
      /\.reduce\(|Math\.(round|ceil|floor|trunc)|parseFloat|toFixed\(|Number\(|\*\s*100|\/\s*100/;
    const ofensores = producao.filter(
      (f) => !f.endsWith('formato/centavos.ts') && calculo.test(leitura(f)),
    );
    expect(rel(ofensores)).toEqual([]);
  });

  it('o front-end não importa nenhum pacote de domínio, guardiões, IA ou servidor (regras ficam no servidor)', () => {
    const ofensores = producao.filter((f) => /from ['"](@encanta\/|.*apps\/api)/.test(leitura(f)));
    expect(rel(ofensores)).toEqual([]);
  });

  it('nenhum uso de HTML bruto (dangerouslySetInnerHTML, innerHTML) nem eval', () => {
    const ofensores = producao.filter((f) =>
      /dangerouslySetInnerHTML|\.innerHTML|\beval\(|new Function\(/.test(leitura(f)),
    );
    expect(rel(ofensores)).toEqual([]);
  });

  it('a identidade de desenvolvimento só é usada atrás de import.meta.env.DEV', () => {
    const usos = producao.filter(
      (f) =>
        /cabecalhosDev|PERFIS_DEV|SeletorPerfilDev/.test(leitura(f)) &&
        !f.startsWith(join(SRC, 'dev')),
    );
    for (const f of usos) {
      const texto = leitura(f);
      expect(texto, rel([f])[0]).toMatch(/import\.meta\.env\.DEV/);
    }
  });
});
