import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROTAS_DE_ESCRITA } from '../api/cliente';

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

  it('preferencias.ts só usa as chaves declaradas (visual e checklist pessoal)', () => {
    const chaves = [...leitura(join(SRC, 'preferencias.ts')).matchAll(/'(encanta:[^']+)'/g)].map(
      (m) => m[1],
    );
    // Chaves fixas: movimento reduzido e o prefixo do checklist pessoal do painel (só neste aparelho).
    expect(new Set(chaves)).toEqual(new Set(['encanta:movimento', 'encanta:checklist:']));
  });

  it('escrita no servidor SÓ em api/cliente.ts, e só nas rotas fechadas (decisão/lote/retomada/correção da Central e entradas)', () => {
    const escrita = /method:\s*['"](POST|PUT|PATCH|DELETE)['"]|\bmetodo\s*===?\s*['"]POST['"]/i;
    const comEscrita = producao.filter((f) => escrita.test(leitura(f)));
    expect(rel(comEscrita)).toEqual(['api/cliente.ts']);
    const outros = producao.filter((f) => /['"](PUT|PATCH|DELETE)['"]/.test(leitura(f)));
    expect(rel(outros)).toEqual([]);
    const usaFetch = producao.filter((f) => /\bfetch\(/.test(leitura(f)));
    expect(rel(usaFetch)).toEqual(['api/cliente.ts']);
    // Lista fechada: Central de Aprovações (decisão, retomada, lote, correção de grupo) + entradas.
    expect(ROTAS_DE_ESCRITA.length).toBe(28); // Anexos: só a exclusão do texto extraído de um anexo PRÓPRIO (o envio usa o método dedicado enviarAnexo, com rota fixa); Perfil e logotipo da própria empresa (cadastro em duas etapas); Inclui o suporte e a administração da Fundadora; a designação da Fundadora e a confirmação de leitura da Tábula; inclui o nome de exibição (próprio),  retomada da conversa, feedback privado e as duas rotas do WhatsApp (envio e atendimento).
    for (const r of ROTAS_DE_ESCRITA)
      expect(r.source).toMatch(
        /aprovacoes|entradas|conversas|acesso|empresa|fundadora|producao|suporte|administracao|tabula|simulacoes|minha-memoria|whatsapp|copy|anexos|sessao.{1,2}nome/,
      );
  });

  it('nenhum cálculo de negócio: sem reduce, arredondamento, parseFloat nem aritmética sobre valores (fora do formatador)', () => {
    const calculo =
      /\.reduce\(|Math\.(round|ceil|floor|trunc)|parseFloat|toFixed\(|Number\(|\*\s*100|\/\s*100/;
    const ofensores = producao.filter(
      (f) =>
        !f.endsWith('formato/centavos.ts') &&
        !f.endsWith('formato/quantidade.ts') &&
        !f.endsWith('formato/duracao.ts') &&
        !f.endsWith('formato/arquivo.ts') &&
        !f.endsWith('formato/recorte.ts') &&
        // Parser de entrada de moeda e separador de milhar: só apresentação/entrada, sem regra de negócio.
        !f.endsWith('informar/formularios.ts') &&
        !f.endsWith('precificacao/HistoricoPrecosInsumo.tsx') &&
        calculo.test(leitura(f)),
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
