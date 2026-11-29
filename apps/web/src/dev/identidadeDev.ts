/**
 * Identidade de DESENVOLVIMENTO (só existe no build de desenvolvimento).
 * O servidor só a aceita em host local, com AUTH_MODE=dev, e confere perfil e empresa no banco
 * (apps/api/src/auth/identidade.ts). Os identificadores são os do seed fictício
 * apps/api/seed/dev.sql. NÃO é autenticação: não há senha, e ela nunca existe em produção.
 * Todo uso deste módulo fica atrás de `import.meta.env.DEV`, de modo que o build de produção
 * não contém este texto (verificado por teste sobre o build real).
 */
export const PERFIS_DEV = [
  { usuario: 'dev-proprietaria', rotulo: 'Proprietária' },
  { usuario: 'dev-producao', rotulo: 'Produção' },
  { usuario: 'dev-atendimento', rotulo: 'Atendimento' },
  { usuario: 'dev-marketing', rotulo: 'Marketing' },
] as const;

export const cabecalhosDev = (usuario: string): Record<string, string> => ({
  'x-dev-usuario': usuario,
});
