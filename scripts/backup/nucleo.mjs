// Backup criptografado do D1 para o repositório privado "grimorium-backup".
// Núcleo puro: sem rede e sem disco. A leitura do banco entra por `consultar(sql)` (somente SELECT).
// Não grava senhas, hashes, tokens, cookies, chaves nem credenciais: tabelas e colunas sensíveis ficam de fora.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/** Tabelas que NUNCA saem do banco (credenciais, sessões, convites, desafios, limitadores, tokens sociais, caches). */
export const TABELAS_EXCLUIDAS = Object.freeze([
  'credenciais_acesso',
  'credenciais_senha',
  'sessoes_senha',
  'sessoes_web',
  'convites_acesso',
  'desafios_acesso',
  'tentativas_acesso',
  'redefinicoes_senha',
  'fundadora',
  'social_credenciais',
  'pesquisa_cache',
]);
/** Qualquer coluna com estes nomes é removida, mesmo em tabela permitida. */
export const COLUNA_SENSIVEL =
  /(senha|hash|token|segredo|secret|cipher|credencial|cookie|chave_api|api_key)/i;
const INTERNA = /^(sqlite_|_cf_|d1_migrations$|_guarda$|_transicoes_|_efeito_)/;
const SOMENTE_LEITURA = /^\s*(SELECT|PRAGMA)\b/i;
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

export class ErroBackup extends Error {}

export function chaveDe(base64) {
  const k = Buffer.from(String(base64 ?? ''), 'base64');
  if (k.length !== 32)
    throw new ErroBackup('BACKUP_KEY deve ter 32 bytes em base64 (gere com gerar-chave.mjs).');
  return k;
}
export const gerarChave = () => randomBytes(32).toString('base64');
const sha256 = (b) => createHash('sha256').update(b).digest('hex');

/** AES-256-GCM; o caminho do arquivo entra como dado autenticado (AAD) para impedir troca de arquivos. */
export function cifrar(chave, caminho, texto) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chave, iv);
  c.setAAD(Buffer.from(caminho));
  const dados = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return Buffer.concat([Buffer.from('GRB1'), iv, c.getAuthTag(), dados]);
}
export function decifrar(chave, caminho, bytes) {
  if (bytes.length < 32 || bytes.subarray(0, 4).toString() !== 'GRB1')
    throw new ErroBackup(`Arquivo inválido: ${caminho}`);
  try {
    const d = createDecipheriv('aes-256-gcm', chave, bytes.subarray(4, 16));
    d.setAAD(Buffer.from(caminho));
    d.setAuthTag(bytes.subarray(16, 32));
    return Buffer.concat([d.update(bytes.subarray(32)), d.final()]).toString('utf8');
  } catch {
    throw new ErroBackup(`Falha de autenticação (chave errada ou arquivo alterado): ${caminho}`);
  }
}

/** Lê o banco e devolve { tabelas, excluidas, colunasRemovidas }. Só SELECT/PRAGMA. */
export async function lerBanco(consultar) {
  const q = async (sql) => {
    if (!SOMENTE_LEITURA.test(sql)) throw new ErroBackup('Somente leitura é permitida no backup.');
    return consultar(sql);
  };
  const nomes = (await q("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")).map(
    (r) => r.name,
  );
  const tabelas = {};
  const excluidas = [];
  const colunasRemovidas = {};
  for (const nome of nomes) {
    if (!IDENT.test(nome)) throw new ErroBackup(`Nome de tabela inesperado: ${nome}`);
    if (INTERNA.test(nome) || TABELAS_EXCLUIDAS.includes(nome)) {
      excluidas.push(nome);
      continue;
    }
    const cols = (await q(`PRAGMA table_info(${nome})`)).map((c) => c.name);
    const boas = cols.filter((c) => IDENT.test(c) && !COLUNA_SENSIVEL.test(c));
    const fora = cols.filter((c) => !boas.includes(c));
    if (fora.length) colunasRemovidas[nome] = fora;
    if (boas.length === 0) {
      excluidas.push(nome);
      continue;
    }
    tabelas[nome] = { colunas: boas, linhas: await q(`SELECT ${boas.join(', ')} FROM ${nome}`) };
  }
  return { tabelas, excluidas, colunasRemovidas };
}

/** Monta os arquivos cifrados por empresa/ano/mês, mais o manifesto (que não contém dados de negócio). */
export function montarBackup({ tabelas, excluidas, colunasRemovidas }, chave, agora = new Date()) {
  const ano = String(agora.getUTCFullYear());
  const mes = String(agora.getUTCMonth() + 1).padStart(2, '0');
  const porEmpresa = new Map();
  for (const [nome, t] of Object.entries(tabelas)) {
    const ix = t.colunas.indexOf('empresa_id');
    for (const l of t.linhas) {
      const dono = ix >= 0 && l.empresa_id ? String(l.empresa_id) : 'plataforma';
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(dono))
        throw new ErroBackup('Identificador de empresa inesperado.');
      const mapa = porEmpresa.get(dono) ?? {};
      (mapa[nome] ??= { colunas: t.colunas, linhas: [] }).linhas.push(l);
      porEmpresa.set(dono, mapa);
    }
  }
  const arquivos = [];
  for (const [dono, mapa] of [...porEmpresa].sort()) {
    const caminho = `${dono === 'plataforma' ? 'plataforma' : `empresas/${dono}`}/${ano}/${mes}/dados.json.enc`;
    const enc = cifrar(chave, caminho, JSON.stringify(mapa));
    arquivos.push({ caminho, bytes: enc, sha256: sha256(enc) });
  }
  const manifesto = {
    versao: 1,
    gerado_em: agora.toISOString(),
    cifra: 'AES-256-GCM',
    arquivos: arquivos.map((a) => ({
      caminho: a.caminho,
      sha256: a.sha256,
      tamanho: a.bytes.length,
    })),
    tabelas_incluidas: Object.keys(tabelas),
    tabelas_excluidas: excluidas,
    colunas_removidas: colunasRemovidas,
  };
  return { arquivos, manifesto };
}

/** Confere hashes do manifesto, decifra e devolve o SQL de restauração (INSERT OR REPLACE) ou lança erro. */
export function restaurar({ manifesto, ler }, chave) {
  const comandos = [];
  const tabelas = {};
  for (const a of manifesto.arquivos) {
    const bytes = ler(a.caminho);
    if (sha256(bytes) !== a.sha256)
      throw new ErroBackup(`Hash divergente (arquivo alterado): ${a.caminho}`);
    const mapa = JSON.parse(decifrar(chave, a.caminho, bytes));
    for (const [nome, t] of Object.entries(mapa)) {
      if (
        !IDENT.test(nome) ||
        TABELAS_EXCLUIDAS.includes(nome) ||
        t.colunas.some((c) => !IDENT.test(c) || COLUNA_SENSIVEL.test(c))
      )
        throw new ErroBackup(`Conteúdo não permitido na restauração: ${nome}`);
      (tabelas[nome] ??= { colunas: t.colunas, linhas: [] }).linhas.push(...t.linhas);
    }
  }
  const lit = (v) =>
    v === null || v === undefined
      ? 'NULL'
      : typeof v === 'number'
        ? String(v)
        : `'${String(v).replaceAll("'", "''")}'`;
  for (const [nome, t] of Object.entries(tabelas))
    for (const l of t.linhas)
      comandos.push(
        `INSERT OR REPLACE INTO ${nome} (${t.colunas.join(', ')}) VALUES (${t.colunas.map((c) => lit(l[c])).join(', ')});`,
      );
  return { sql: comandos.join('\n'), linhas: comandos.length };
}
