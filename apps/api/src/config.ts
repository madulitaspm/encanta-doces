/**
 * Validação da configuração em TODA requisição e execução agendada (condicionante 3).
 * Fail-closed: ambiente ausente ou desconhecido é tratado como produção.
 * Autenticação DEV e IA simulada só existem em development/test.
 * Autenticação de produção ainda não foi implementada (decisão pendente), portanto qualquer
 * ambiente que não seja development/test é recusado nesta fase.
 */
export type Ambiente = 'development' | 'test' | 'staging' | 'production';

export interface Env {
  DB: D1Database;
  APP_ENV?: string | undefined;
  AUTH_MODE?: string | undefined;
  AI_PROVIDER?: string | undefined;
  AI_ORCAMENTO_DIARIO_MICRO_USD?: string | undefined;
  AI_ORCAMENTO_MENSAL_MICRO_USD?: string | undefined;
  FUSO?: string | undefined;
}

export interface Configuracao {
  ambiente: Ambiente;
  autenticacao: 'dev';
  provedorIA: 'simulado' | 'nenhum';
  orcamentoIA: { diarioMicroUsd: number; mensalMicroUsd: number };
  fuso: string;
}

export type ResultadoConfiguracao =
  | { ok: true; config: Configuracao }
  | { ok: false; ambiente: Ambiente; erros: string[] };

const AMBIENTES: readonly Ambiente[] = ['development', 'test', 'staging', 'production'];

function inteiroNaoNegativo(v: string | undefined, nome: string, erros: string[]): number {
  if (v === undefined || v === '') return 0; // sem orçamento definido = nenhum gasto permitido
  const n = /^\d+$/.test(v) ? Number(v) : NaN;
  if (!Number.isSafeInteger(n)) {
    erros.push(`${nome} deve ser inteiro não negativo e seguro (≤ ${Number.MAX_SAFE_INTEGER})`);
    return 0;
  }
  return n;
}

/** Fuso IANA válido no runtime (ex.: America/Sao_Paulo). */
export function fusoValido(fuso: string): boolean {
  if (!/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(fuso)) return false;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(0);
    return true;
  } catch {
    return false;
  }
}

export function validarConfiguracao(env: Partial<Env>): ResultadoConfiguracao {
  const erros: string[] = [];
  const ambiente: Ambiente = AMBIENTES.includes(env.APP_ENV as Ambiente)
    ? (env.APP_ENV as Ambiente)
    : 'production';
  if (!AMBIENTES.includes(env.APP_ENV as Ambiente))
    erros.push('APP_ENV ausente ou inválido: tratado como production');
  const local = ambiente === 'development' || ambiente === 'test';

  const auth = env.AUTH_MODE;
  if (auth === 'dev' && !local) erros.push('AUTH_MODE=dev é proibido fora de development/test');
  else if (auth !== 'dev')
    erros.push(
      'Autenticação de produção não implementada nesta fase (AUTH_MODE deve ser "dev" em ambiente local)',
    );

  const ia = env.AI_PROVIDER ?? 'nenhum';
  if (ia === 'simulado' && !local)
    erros.push('AI_PROVIDER=simulado é proibido fora de development/test');
  else if (ia !== 'simulado' && ia !== 'nenhum')
    erros.push(`AI_PROVIDER "${ia}" não autorizado nesta fase (apenas "simulado" ou "nenhum")`);

  const diario = inteiroNaoNegativo(
    env.AI_ORCAMENTO_DIARIO_MICRO_USD,
    'AI_ORCAMENTO_DIARIO_MICRO_USD',
    erros,
  );
  const mensal = inteiroNaoNegativo(
    env.AI_ORCAMENTO_MENSAL_MICRO_USD,
    'AI_ORCAMENTO_MENSAL_MICRO_USD',
    erros,
  );
  if (diario > mensal) erros.push('Orçamento diário de IA não pode exceder o mensal');
  const fuso = env.FUSO === undefined || env.FUSO === '' ? 'America/Sao_Paulo' : env.FUSO;
  if (!fusoValido(fuso)) erros.push(`FUSO inválido: "${fuso}"`);
  if (!env.DB) erros.push('Binding DB ausente');

  if (erros.length > 0) return { ok: false, ambiente, erros };
  return {
    ok: true,
    config: {
      ambiente,
      autenticacao: 'dev',
      provedorIA: ia as 'simulado' | 'nenhum',
      orcamentoIA: { diarioMicroUsd: diario, mensalMicroUsd: mensal },
      fuso,
    },
  };
}
