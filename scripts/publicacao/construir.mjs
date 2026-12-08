/**
 * Monta, SOMENTE LOCALMENTE, o pacote do Worker publicável: API + front-end compilado embutido.
 * Não faz nenhuma chamada de rede à Cloudflare (o `wrangler deploy --dry-run` apenas empacota).
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, extname, resolve } from 'node:path';

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

function listar(dir) {
  const out = [];
  for (const nome of readdirSync(dir).sort()) {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) out.push(...listar(p));
    else out.push(p);
  }
  return out;
}

/** Lê o bloco `/*` de `_headers` (um cabeçalho por linha). */
export function lerCabecalhos(texto) {
  const out = {};
  let dentro = false;
  for (const linha of texto.split('\n')) {
    if (/^\S/.test(linha)) dentro = linha.trim() === '/*';
    else if (dentro && linha.trim()) {
      const i = linha.indexOf(':');
      out[linha.slice(0, i).trim()] = linha.slice(i + 1).trim();
    }
  }
  return out;
}

export function gerarManifesto(distDir) {
  if (!existsSync(join(distDir, 'index.html')))
    throw new Error(
      'Front-end não compilado (falta apps/web/dist/index.html). Rode: pnpm --filter @encanta/web build',
    );
  const cabecalhos = lerCabecalhos(readFileSync(join(distDir, '_headers'), 'utf8'));
  if (!cabecalhos['Content-Security-Policy'])
    throw new Error('_headers sem Content-Security-Policy');
  const ativos = {};
  for (const arq of listar(distDir)) {
    const rel = '/' + relative(distDir, arq).split('\\').join('/');
    if (rel === '/_headers') continue;
    const tipo = TIPOS[extname(arq)];
    if (!tipo) throw new Error(`Tipo de arquivo sem mapeamento: ${rel}`);
    const dados = readFileSync(arq);
    ativos[rel] = {
      tipo,
      b64: dados.toString('base64'),
      etag: `"${createHash('sha256').update(dados).digest('hex').slice(0, 20)}"`,
    };
  }
  return { ativos, cabecalhos };
}

export function lerCompatibilityDate(toml) {
  const m = toml.match(/^compatibility_date = "(\d{4}-\d{2}-\d{2})"/m);
  if (!m) throw new Error('compatibility_date não encontrada');
  return m[1];
}

/** Gera os arquivos temporários e empacota. Devolve {modulos, compatibilityDate, resumo}. */
export function construirPacote({ raiz: raizBruta, executarWrangler = true }) {
  const raiz = resolve(raizBruta);
  const api = join(raiz, 'apps/api');
  const tmp = join(api, '.publicacao');
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const manifesto = gerarManifesto(join(raiz, 'apps/web/dist'));
  const compat = lerCompatibilityDate(readFileSync(join(api, 'wrangler.toml'), 'utf8'));
  writeFileSync(
    join(tmp, 'estaticos.gerado.ts'),
    `// GERADO por scripts/publicacao/construir.mjs — não editar nem versionar.\nexport const MANIFESTO = ${JSON.stringify(manifesto)};\n`,
  );
  writeFileSync(
    join(tmp, 'entrada.ts'),
    "import worker from '../src/worker';\nimport { comEstaticos } from '../src/publicado/estatico';\nimport { MANIFESTO } from './estaticos.gerado';\nexport default comEstaticos(worker, MANIFESTO);\n",
  );
  writeFileSync(
    join(tmp, 'wrangler.toml'),
    `name = "encanta-doces-teste"\nmain = "entrada.ts"\ncompatibility_date = "${compat}"\n`,
  );
  const saida = join(tmp, 'saida');
  if (executarWrangler) {
    execFileSync(
      'pnpm',
      [
        'exec',
        'wrangler',
        'deploy',
        '--dry-run',
        '--config',
        join(tmp, 'wrangler.toml'),
        '--outdir',
        saida,
      ],
      { cwd: api, stdio: 'pipe', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } },
    );
  }
  const modulos = existsSync(saida)
    ? readdirSync(saida)
        .filter((n) => n.endsWith('.js'))
        .map((n) => ({
          nome: n === 'entrada.js' ? 'worker.js' : n,
          conteudo: readFileSync(join(saida, n), 'utf8'),
        }))
    : [];
  const extras = existsSync(saida)
    ? readdirSync(saida).filter(
        (n) => !n.endsWith('.js') && !n.endsWith('.map') && n !== 'README.md',
      )
    : [];
  if (extras.length) throw new Error(`Arquivos inesperados no pacote: ${extras.join(', ')}`);
  const bytes = modulos.reduce((s, m) => s + Buffer.byteLength(m.conteudo), 0);
  return {
    modulos,
    compatibilityDate: compat,
    resumo: {
      modulos: modulos.map((m) => m.nome),
      bytes,
      ativos: Object.keys(manifesto.ativos).length,
      sha256: createHash('sha256')
        .update(modulos.map((m) => m.conteudo).join('\0'))
        .digest('hex')
        .slice(0, 16),
    },
  };
}
