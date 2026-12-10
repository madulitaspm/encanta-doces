/**
 * Verificação ISOLADA do token da fase D: só valida o formato e consulta `tokens/verify` (GET).
 * Não publica, não escreve na Cloudflare, não lê o D1 e nunca imprime o segredo (nem o e-mail).
 */
import { fileURLToPath } from 'node:url';
import {
  ALVO,
  EMAIL_PROPRIETARIA,
  criarCliente,
  criarLog,
  validarFormatoDoToken,
} from './nucleo.mjs';

export async function verificarToken({
  ambiente = process.env,
  buscar = fetch,
  saida = console.log,
}) {
  const token = ambiente.CLOUDFLARE_API_TOKEN ?? '';
  const email = ambiente.ENCANTA_PROPRIETARIA_EMAIL ?? '';
  const r = { formato: 'REPROVADO', autenticacao: 'NAO VERIFICADA', email: 'REPROVADO' };
  try {
    validarFormatoDoToken(token);
    r.formato = 'APROVADO';
  } catch (e) {
    saida(`formato do token: REPROVADO — ${e.message}`);
  }
  r.email = !email
    ? 'DISPENSADO (opcional; vínculo da proprietária não será refeito)'
    : EMAIL_PROPRIETARIA.test(email)
      ? 'APROVADO (formato; valor não exibido)'
      : 'REPROVADO (espaço, quebra de linha, aspas ou formato inválido)';
  if (!token) r.formato = 'REPROVADO (segredo vazio ou ausente neste ambiente)';
  if (r.formato === 'APROVADO') {
    const log = criarLog({ segredos: [token, email].filter(Boolean) });
    const cliente = criarCliente({ buscar, log, fase: 'token-d', token, segredos: [token, email] });
    const t = await cliente.chamar('tokenVerify');
    r.autenticacao =
      t.ok && t.json?.result?.status === 'active'
        ? 'APROVADO (token ativo)'
        : `REPROVADO (HTTP ${t.status}, status=${String(t.json?.result?.status ?? 'desconhecido')})`;
  }
  saida(`alvo: conta ${ALVO.conta}, Worker ${ALVO.worker}`);
  saida(`formato do token: ${r.formato}`);
  saida(`autenticação na Cloudflare (GET tokens/verify): ${r.autenticacao}`);
  saida(`e-mail da proprietária (segredo): ${r.email}`);
  r.ok =
    r.formato === 'APROVADO' &&
    r.autenticacao.startsWith('APROVADO') &&
    !r.email.startsWith('REPROVADO');
  return r;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  verificarToken({})
    .then((r) => process.exit(r.ok ? 0 : 3))
    .catch((e) => {
      console.error(`ABORTADO: ${e.message}`);
      process.exit(1);
    });
}
