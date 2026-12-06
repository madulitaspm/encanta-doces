/**
 * URLs temporárias do Cloudflare R2 (API S3) para a biblioteca de materiais.
 * Usa a biblioteca `aws4fetch` 1.0.20 (MIT, © 2018 Michael Hart; dependência oficial com versão
 * FIXADA: pequena, sem dependências, assina com Web Crypto). Aviso: docs/LICENCAS_TERCEIROS.md.
 *
 * Nada é criado nem cobrado aqui: sem credenciais configuradas, tudo devolve "indisponível". As
 * credenciais (R2_*) são segredos do Worker e nunca vão para o código nem para o GitHub.
 *
 * Regras: o objeto é endereçado pelo conteúdo (`materiais/<empresa>/<sha256>`), então o hash aprovado
 * na biblioteca É a chave. Envio: URL PUT assinada com `x-amz-content-sha256` (o R2 recusa corpo cujo
 * hash difere). Leitura para publicação: só material `aprovado` e `ativo`, com expiração curta.
 */
import { AwsClient } from 'aws4fetch';
import type { D1Database } from '@cloudflare/workers-types';
import type { MidiaGraph } from './meta-graph';

export interface ConfigR2 {
  contaId: string;
  chaveAcesso: string;
  chaveSecreta: string;
  bucket: string;
}
/** Expiração padrão 15 min; teto 1 h (links de publicação não precisam durar mais). */
export const EXPIRACAO_PADRAO_S = 900;
export const EXPIRACAO_MAXIMA_S = 3600;
export const TAMANHO_MAXIMO_BYTES = 100 * 1024 * 1024;

const SHA = /^[0-9a-f]{64}$/;
export const chaveDoObjeto = (empresaId: string, sha256: string): string => {
  if (!SHA.test(sha256)) throw new Error('hash inválido');
  return `materiais/${encodeURIComponent(empresaId)}/${sha256}`;
};

const limite = (s: number | undefined) =>
  Math.min(Math.max(Math.floor(s ?? EXPIRACAO_PADRAO_S), 1), EXPIRACAO_MAXIMA_S);

async function assinar(
  cfg: ConfigR2,
  metodo: 'GET' | 'PUT',
  chave: string,
  expiraEmS: number,
  cabecalhos: Record<string, string> = {},
): Promise<string> {
  const aws = new AwsClient({
    accessKeyId: cfg.chaveAcesso,
    secretAccessKey: cfg.chaveSecreta,
    service: 's3',
    region: 'auto',
  });
  const url = new URL(
    `https://${cfg.bucket}.${cfg.contaId}.r2.cloudflarestorage.com/${chave.split('/').map(encodeURIComponent).join('/')}`,
  );
  url.searchParams.set('X-Amz-Expires', String(expiraEmS));
  const req = await aws.sign(url.toString(), {
    method: metodo,
    headers: cabecalhos,
    aws: { signQuery: true },
  });
  return req.url;
}

/** URL PUT para enviar o arquivo; o R2 valida o hash declarado contra o corpo recebido. */
export async function urlParaEnvio(
  cfg: ConfigR2,
  empresaId: string,
  sha256: string,
  tipoMime: string,
  tamanhoBytes: number,
  expiraEmS?: number,
): Promise<{ url: string; cabecalhos: Record<string, string>; expiraEmS: number }> {
  if (!/^(image|video)\/[a-z0-9.+-]+$/i.test(tipoMime)) throw new Error('Só imagem ou vídeo.');
  if (!Number.isInteger(tamanhoBytes) || tamanhoBytes < 1 || tamanhoBytes > TAMANHO_MAXIMO_BYTES)
    throw new Error('Tamanho fora do limite.');
  const e = limite(expiraEmS);
  const cabecalhos = { 'content-type': tipoMime, 'x-amz-content-sha256': sha256 };
  return assinar(cfg, 'PUT', chaveDoObjeto(empresaId, sha256), e, cabecalhos).then((url) => ({
    url,
    cabecalhos,
    expiraEmS: e,
  }));
}

/** URL GET temporária de um material APROVADO e ATIVO; qualquer outro caso devolve `null`. */
export async function urlParaPublicacao(
  db: D1Database,
  cfg: ConfigR2 | null,
  empresaId: string,
  sha256: string,
  expiraEmS?: number,
): Promise<MidiaGraph | null> {
  if (!cfg || !SHA.test(sha256)) return null;
  const m = await db
    .prepare(
      `SELECT formato_arquivo FROM materiais
        WHERE empresa_id = ? AND sha256 = ? AND natureza = 'aprovado' AND status = 'ativo' LIMIT 1`,
    )
    .bind(empresaId, sha256)
    .first<{ formato_arquivo: string | null }>();
  if (!m) return null;
  const url = await assinar(cfg, 'GET', chaveDoObjeto(empresaId, sha256), limite(expiraEmS));
  const ext = (m.formato_arquivo ?? '').toLowerCase().replace('.', '');
  return { url, tipo: ['mp4', 'mov', 'm4v', 'webm'].includes(ext) ? 'video' : 'imagem' };
}

/** Resolvedor para o adaptador da Graph API (`resolverMidia`), preso a uma empresa. */
export const resolvedorDeMidia =
  (db: D1Database, cfg: ConfigR2 | null, empresaId: string) => (sha256: string) =>
    urlParaPublicacao(db, cfg, empresaId, sha256);

/** Lê as credenciais dos segredos do Worker; ausentes = `null` (R2 desativado). */
export const configR2DoAmbiente = (env: {
  R2_CONTA_ID?: string | undefined;
  R2_CHAVE_ACESSO?: string | undefined;
  R2_CHAVE_SECRETA?: string | undefined;
  R2_BUCKET?: string | undefined;
}): ConfigR2 | null =>
  env.R2_CONTA_ID && env.R2_CHAVE_ACESSO && env.R2_CHAVE_SECRETA && env.R2_BUCKET
    ? {
        contaId: env.R2_CONTA_ID,
        chaveAcesso: env.R2_CHAVE_ACESSO,
        chaveSecreta: env.R2_CHAVE_SECRETA,
        bucket: env.R2_BUCKET,
      }
    : null;
