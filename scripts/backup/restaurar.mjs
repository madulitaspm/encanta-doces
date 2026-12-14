// Restaura para um ARQUIVO SQL (não toca o banco remoto). Aplique-o num D1 local/novo com `wrangler d1 execute --local --file`.
// Uso: BACKUP_KEY=... node scripts/backup/restaurar.mjs <manifesto.json> <pasta-do-backup> <saida.sql>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chaveDe, restaurar } from './nucleo.mjs';

const [manifestoPath, pasta, saida] = process.argv.slice(2);
if (!manifestoPath || !pasta || !saida || !process.env.BACKUP_KEY) {
  console.error(
    'Uso: BACKUP_KEY=... node scripts/backup/restaurar.mjs <manifesto.json> <pasta> <saida.sql>',
  );
  process.exit(2);
}
const manifesto = JSON.parse(readFileSync(manifestoPath, 'utf8'));
const r = restaurar(
  { manifesto, ler: (c) => readFileSync(join(pasta, c)) },
  chaveDe(process.env.BACKUP_KEY),
);
writeFileSync(saida, r.sql);
console.log(`Restauração preparada: ${r.linhas} linha(s) em ${saida}.`);
