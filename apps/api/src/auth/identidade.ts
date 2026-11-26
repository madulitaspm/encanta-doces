import type { Configuracao } from '../config';
import { ehPerfil, type Perfil, type PrincipalUsuario } from './rbac';

/**
 * Identidade em DESENVOLVIMENTO (cabeçalhos x-dev-usuario / x-dev-perfil).
 * Só é aceita quando a configuração validada é local (development/test), AUTH_MODE=dev e a
 * requisição chega a um host local (localhost/127.0.0.1/::1). Caso contrário, nenhuma
 * identidade é resolvida. Não há fallback silencioso.
 */
const HOSTS_LOCAIS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export const ehHostLocal = (url: string): boolean => {
  try {
    return HOSTS_LOCAIS.has(new URL(url).hostname);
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
  if (!local || config.autenticacao !== 'dev' || !ehHostLocal(url)) return null;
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
