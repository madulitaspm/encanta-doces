import type { Configuracao } from '../config';
import { ehPerfil, type Perfil, type PrincipalUsuario } from './rbac';

/**
 * Identidade em DESENVOLVIMENTO (cabeçalhos x-dev-usuario / x-dev-perfil).
 * Só é aceita quando a configuração validada é local (development/test), AUTH_MODE=dev e a
 * requisição chega a um host local (localhost/127.0.0.1/::1). Caso contrário, nenhuma
 * identidade é resolvida. Não há fallback silencioso.
 */
const HOSTS_LOCAIS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
/** Endereço de rede PRIVADA (RFC 1918) ou nome `.local` (mDNS): nunca um endereço público. */
export const ehHostDeRedePrivada = (host: string): boolean => {
  const m = IPV4.exec(host);
  if (m) {
    const [a, b, c, d] = m.slice(1).map(Number) as [number, number, number, number];
    if ([a, b, c, d].some((n) => n > 255)) return false;
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  return /^[a-z0-9-]{1,63}\.local$/i.test(host);
};

/**
 * Host local: loopback sempre; rede privada (celular/tablet na mesma rede doméstica) SÓ no modo de
 * testes `redeLocalDeTeste` (development + código de acesso). Domínio público nunca.
 */
export const ehHostLocal = (url: string, redeLocalDeTeste = false): boolean => {
  try {
    const host = new URL(url).hostname;
    return HOSTS_LOCAIS.has(host) || (redeLocalDeTeste && ehHostDeRedePrivada(host));
  } catch {
    return false;
  }
};
export const CABECALHO_USUARIO = 'x-dev-usuario';
export const CABECALHO_PERFIL = 'x-dev-perfil';

export interface ReivindicacaoDev {
  identificador: string;
  /** Perfil informado no cabeçalho (opcional); só é aceito se coincidir com o do banco. */
  perfil: Perfil | null;
}

/**
 * Lê a identidade DEV dos cabeçalhos. NÃO autentica: o usuário, a empresa e o perfil
 * efetivos vêm do banco em `carregarUsuario` (Auditoria 005: isolamento).
 */
export function resolverIdentidade(
  config: Configuracao,
  url: string,
  cabecalhos: Headers,
): ReivindicacaoDev | null {
  const local = config.ambiente === 'development' || config.ambiente === 'test';
  // Defesa em profundidade: a mesma regra de host local é aplicada aqui e no middleware.
  if (!local || config.autenticacao !== 'dev' || !ehHostLocal(url, config.redeLocalDeTeste))
    return null;
  const identificador = cabecalhos.get(CABECALHO_USUARIO)?.trim();
  const perfilBruto = cabecalhos.get(CABECALHO_PERFIL);
  if (!identificador || !/^[\w.-]{1,64}$/.test(identificador)) return null;
  if (perfilBruto !== null && !ehPerfil(perfilBruto.trim())) return null;
  return { identificador, perfil: perfilBruto === null ? null : (perfilBruto.trim() as Perfil) };
}

/**
 * Carrega o usuário ATIVO pelo identificador. Perfil e empresa vêm do banco; um perfil
 * informado que diverge do cadastrado é tratado como forjado (null → 401).
 */
export async function carregarUsuario(
  db: D1Database,
  r: ReivindicacaoDev,
): Promise<PrincipalUsuario | null> {
  const u = await db
    .prepare(
      `SELECT u.id, u.empresa_id, u.perfil, u.identificador FROM usuarios u
         JOIN empresas e ON e.id = u.empresa_id
        WHERE u.identificador = ? AND u.ativo = 1`,
    )
    .bind(r.identificador)
    .first<{ id: string; empresa_id: string; perfil: string; identificador: string }>();
  if (!u || !ehPerfil(u.perfil)) return null;
  if (r.perfil !== null && r.perfil !== u.perfil) return null;
  return {
    tipo: 'usuario',
    id: u.id,
    perfil: u.perfil,
    empresaId: u.empresa_id,
    identificador: u.identificador,
  };
}

/**
 * Identidade INTERNA dos agentes: as ferramentas de leitura chamam a própria API COMO a pessoa que
 * conversa (mesmo RBAC e mesma projeção de saída). Só o servidor sabe o segredo (gerado por
 * instância, nunca exposto); a pessoa precisa estar ativa e pertencer à empresa informada.
 */
export async function carregarUsuarioPorId(
  db: D1Database,
  empresaId: string,
  usuarioId: string,
): Promise<PrincipalUsuario | null> {
  const u = await db
    .prepare(
      `SELECT u.id, u.empresa_id, u.perfil, u.identificador FROM usuarios u
         JOIN empresas e ON e.id = u.empresa_id
        WHERE u.id = ? AND u.empresa_id = ? AND u.ativo = 1`,
    )
    .bind(usuarioId, empresaId)
    .first<{ id: string; empresa_id: string; perfil: string; identificador: string }>();
  if (!u || !ehPerfil(u.perfil)) return null;
  return {
    tipo: 'usuario',
    id: u.id,
    perfil: u.perfil,
    empresaId: u.empresa_id,
    identificador: u.identificador,
  };
}
