#!/usr/bin/env node
/**
 * Ferramenta do OPERADOR (Claude Code com o token de D1, ou quem controla a conta Cloudflare) para:
 *   convite       --usuario <identificador> --origem <https://host> [--minutos 15]   → link + SQL do convite (só o HASH vai ao banco)
 *   revogar-tudo  --usuario <identificador>                                           → SQL que revoga sessões, aparelhos e convites
 * NÃO acessa o banco: imprime JSON {link?, sql}. Quem executa o SQL (D1 local ou, com autorização, remoto) é o operador.
 * O token do convite aparece SOMENTE no link impresso; nunca no SQL, nunca em arquivo, nunca em log.
 * Recuperação (perdeu os 2 aparelhos): ver docs/AUTENTICACAO_REMOTA.md — é a ÚNICA via; não há "esqueci" no aplicativo.
 */
import { webcrypto as crypto } from 'node:crypto';

const args = Object.fromEntries(
  process.argv
    .slice(3)
    .reduce((acc, v, i, a) => (v.startsWith('--') ? [...acc, [v.slice(2), a[i + 1]]] : acc), []),
);
const cmd = process.argv[2];
const falhar = (m) => {
  console.error(`erro: ${m}`);
  process.exit(2);
};
const b64u = (u8) => Buffer.from(u8).toString('base64url');
const ident = args.usuario;
if (!ident || !/^[\w.-]{1,64}$/.test(ident))
  falhar('--usuario inválido (letras, números, ponto, hífen e sublinhado; até 64)');
const q = (s) => `'${s.replace(/'/g, "''")}'`;
const agora = Date.now();

if (cmd === 'convite') {
  const origem = args.origem;
  let u;
  try {
    u = new URL(origem ?? '');
  } catch {
    falhar('--origem inválida');
  }
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.origin !== origem || !(u.protocol === 'https:' || (local && u.protocol === 'http:')))
    falhar('--origem deve ser a origem exata (https; http só em localhost)');
  const minutos = Number(args.minutos ?? 15);
  if (!Number.isInteger(minutos) || minutos < 1 || minutos > 60)
    falhar('--minutos deve ser de 1 a 60');
  const token = b64u(crypto.getRandomValues(new Uint8Array(32)));
  const hash = b64u(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))),
  );
  const id = crypto.randomUUID();
  const sql =
    `INSERT INTO convites_acesso (id, usuario_id, perfil_na_emissao, token_hash, criado_por, criado_em, expira_em)\n` +
    `SELECT ${q(id)}, u.id, u.perfil, ${q(hash)}, 'operador', ${agora}, ${agora + minutos * 60_000}\n` +
    `  FROM usuarios u WHERE u.identificador = ${q(ident)} AND u.ativo = 1;`;
  console.log(
    JSON.stringify(
      { link: `${origem}/convite#${token}`, expira_em: agora + minutos * 60_000, sql },
      null,
      2,
    ),
  );
} else if (cmd === 'revogar-tudo') {
  const alvo = `(SELECT id FROM usuarios WHERE identificador = ${q(ident)})`;
  const sql = [
    `UPDATE sessoes_web SET revogada_em = ${agora}, motivo_revogacao = 'operador' WHERE usuario_id = ${alvo} AND revogada_em IS NULL;`,
    `UPDATE credenciais_acesso SET revogada_em = ${agora} WHERE usuario_id = ${alvo} AND revogada_em IS NULL;`,
    `UPDATE convites_acesso SET revogado_em = ${agora} WHERE usuario_id = ${alvo} AND usado_em IS NULL AND revogado_em IS NULL;`,
    `INSERT INTO auditoria (id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id, fonte, motivo)\n` +
      `SELECT ${q(crypto.randomUUID())}, ${agora}, 'sistema', 'operador', 'acesso.revogar_tudo', 'usuario', id, 'acesso', 'recuperação/operador' FROM usuarios WHERE identificador = ${q(ident)};`,
  ].join('\n');
  console.log(JSON.stringify({ sql }, null, 2));
} else {
  falhar('uso: operador.mjs convite|revogar-tudo --usuario <id> [--origem <url>] [--minutos N]');
}
