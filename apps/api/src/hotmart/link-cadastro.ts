import { criarLink, revogarLink } from '../acesso/links';
import {
  emailDeCadastro,
  enviarEmail,
  transporteConfigurado,
  type AmbienteEmail,
} from '../email/transporte';
import { acessoVale, type EstadoCompra } from './webhook';

export interface AmbienteLinkCadastro extends AmbienteEmail {
  ACESSO_ORIGEM?: string | undefined;
  HOTMART_MODO_TESTE?: string | undefined;
}
export type ResultadoLink = 'enviado' | 'ja_enviado' | 'nao_aplicavel' | 'desligado' | 'falha';

/**
 * Envia ao e-mail DA COMPRA o link seguro para criar a conta. Só para compra aprovada, com acesso vigente,
 * ainda sem conta vinculada e do mesmo ambiente (teste × real) em que o sistema está. Nunca devolve o token.
 */
export async function enviarLinkDeCadastro(
  env: AmbienteLinkCadastro,
  db: D1Database,
  compraId: string,
  agora: number,
  opcoes: { reenviar?: boolean; buscar?: typeof fetch } = {},
): Promise<ResultadoLink> {
  const c = await db
    .prepare(
      `SELECT email, estado, acesso_ate, empresa_id, teste FROM hotmart_compras WHERE id = ?`,
    )
    .bind(compraId)
    .first<{
      email: string | null;
      estado: EstadoCompra;
      acesso_ate: number | null;
      empresa_id: string | null;
      teste: number;
    }>();
  if (
    !c ||
    !c.email ||
    c.empresa_id !== null ||
    !acessoVale(c.estado, c.acesso_ate, agora) ||
    (c.teste === 1) !== (env.HOTMART_MODO_TESTE === '1') ||
    !env.ACESSO_ORIGEM
  )
    return 'nao_aplicavel';
  if (!transporteConfigurado(env)) return 'desligado';
  if (!opcoes.reenviar) {
    const aberto = await db
      .prepare(
        `SELECT 1 AS x FROM links_acesso WHERE compra_id = ? AND tipo = 'cadastro'
            AND usado_em IS NULL AND revogado_em IS NULL AND expira_em > ?`,
      )
      .bind(compraId, agora)
      .first();
    if (aberto) return 'ja_enviado';
  }
  const { id, token } = await criarLink(db, { tipo: 'cadastro', compraId, agora });
  const origem = env.ACESSO_ORIGEM.replace(/\/+$/, '');
  const r = await enviarEmail(
    env,
    emailDeCadastro(c.email, `${origem}/criar-conta#${token}`, 72),
    opcoes.buscar,
  );
  if (!r.ok) {
    await revogarLink(db, id, agora);
    return 'falha';
  }
  return 'enviado';
}
