// Exporta o D1 (somente leitura) e grava os arquivos cifrados em DESTINO (clone do repositório privado grimorium-backup).
// Variáveis: CLOUDFLARE_API_TOKEN (leitura de D1), CLOUDFLARE_ACCOUNT_ID, D1_DATABASE_ID, BACKUP_KEY, DESTINO.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { chaveDe, lerBanco, montarBackup } from './nucleo.mjs';

const {
  CLOUDFLARE_API_TOKEN: token,
  CLOUDFLARE_ACCOUNT_ID: conta,
  D1_DATABASE_ID: banco,
  BACKUP_KEY,
  DESTINO,
} = process.env;
if (!token || !conta || !banco || !BACKUP_KEY || !DESTINO) {
  console.error(
    'Faltam variáveis: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, D1_DATABASE_ID, BACKUP_KEY, DESTINO.',
  );
  process.exit(2);
}
const consultar = async (sql) => {
  const r = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${conta}/d1/database/${banco}/query`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ sql }),
    },
  );
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) throw new Error(`D1 recusou a consulta (HTTP ${r.status}).`);
  return j.result?.[0]?.results ?? [];
};
const { arquivos, manifesto } = montarBackup(await lerBanco(consultar), chaveDe(BACKUP_KEY));
for (const a of arquivos) {
  const f = join(DESTINO, a.caminho);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, a.bytes);
}
const ano = manifesto.gerado_em.slice(0, 4);
const mes = manifesto.gerado_em.slice(5, 7);
mkdirSync(join(DESTINO, 'manifestos', ano, mes), { recursive: true });
writeFileSync(
  join(DESTINO, 'manifestos', ano, mes, `${manifesto.gerado_em.replaceAll(':', '-')}.json`),
  JSON.stringify(manifesto, null, 2),
);
console.log(
  `Backup cifrado: ${arquivos.length} arquivo(s), ${manifesto.tabelas_incluidas.length} tabela(s); ${manifesto.tabelas_excluidas.length} excluída(s).`,
);
