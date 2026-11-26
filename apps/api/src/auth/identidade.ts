import type { Configuracao } from '../config';
import { ehPerfil, type PrincipalUsuario } from './rbac';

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

export function resolverIdentidade(
  config: Configuracao,
  url: string,
  cabecalhos: Headers,
): PrincipalUsuario | null {
  const local = config.ambiente === 'development' || config.ambiente === 'test';
  // Defesa em profundidade: a mesma regra de host local é aplicada aqui e no middleware.
  if (!local || config.autenticacao !== 'dev' || !ehHostLocal(url)) return null;
  const id = cabecalhos.get(CABECALHO_USUARIO)?.trim();
  const perfil = cabecalhos.get(CABECALHO_PERFIL)?.trim() ?? '';
  if (!id || !/^[\w.-]{1,64}$/.test(id) || !ehPerfil(perfil)) return null;
  return { tipo: 'usuario', id, perfil };
}
