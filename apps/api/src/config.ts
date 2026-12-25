import { lerMapaDeUsuarios } from './auth/access';

/**
 * Validação da configuração em TODA requisição e execução agendada (condicionante 3).
 * Fail-closed: ambiente ausente ou desconhecido é tratado como produção.
 * Autenticação DEV e IA simulada só existem em development/test.
 * Autenticação de produção ainda não foi implementada (decisão pendente), portanto qualquer
 * ambiente que não seja development/test é recusado nesta fase.
 */
export type Ambiente = 'development' | 'test' | 'staging' | 'production';

/** Binding do Workers AI (só o que usamos). Ausente em todos os ambientes por padrão. */
export interface BindingIA {
  run(modelo: string, entrada: Record<string, unknown>): Promise<unknown>;
  /** Conversão de documentos (PDF etc.) para markdown, fora do limite de CPU do Worker. Pode não existir. */
  toMarkdown?(
    documentos: { name: string; blob: Blob }[],
  ): Promise<{ name: string; format: string; data?: string; error?: string }[]>;
}

export interface Env {
  DB: D1Database;
  /** Workers AI. Só existe em ambientes declarados com `[ai]` e `AI_PROVIDER=workers-ai`. */
  AI?: BindingIA | undefined;
  /** R2 privado das mídias (binding nativo). Ausente = armazenamento desativado (nenhum recurso remoto criado). */
  MIDIAS?: R2Bucket | undefined;
  IA_MODELO?: string | undefined;
  /** Operador confirma que a conta está no plano GRATUITO ("1"). Sem isso, nenhuma chamada. */
  IA_CONFIRMA_PLANO_GRATUITO?: string | undefined;
  IA_LIMITE_NEURONS_DIA?: string | undefined;
  IA_LIMITE_CHAMADAS_DIA?: string | undefined;
  /** Neurons por milhão de tokens (valores da documentação oficial, conferidos pelo operador). */
  IA_NEURONS_ENTRADA_POR_MILHAO?: string | undefined;
  IA_NEURONS_SAIDA_POR_MILHAO?: string | undefined;
  IA_MAX_TOKENS_SAIDA?: string | undefined;
  IA_MAX_PASSOS?: string | undefined;
  /** `responses` (gpt-oss) ou `chat`. Padrão pelo modelo; conferir na documentação do modelo. */
  IA_FORMATO?: string | undefined;
  /** Esforço de raciocínio (gpt-oss): low | medium | high. Padrão: low. */
  IA_ESFORCO_RACIOCINIO?: string | undefined;
  IA_TIMEOUT_MS?: string | undefined;
  /** "1"/"0": modo JSON nativo do provedor. Padrão: ligado no formato chat, desligado em responses. */
  IA_JSON_NATIVO?: string | undefined;
  /** "1": envia `reasoning.effort` também no formato chat (a documentação só o descreve para Batch/Responses). */
  IA_ENVIAR_ESFORCO?: string | undefined;
  /** Teto por EMPRESA (opcional); o teto GLOBAL da aplicação é IA_LIMITE_NEURONS_DIA. */
  IA_LIMITE_NEURONS_EMPRESA_DIA?: string | undefined;
  APP_ENV?: string | undefined;
  AUTH_MODE?: string | undefined;
  AI_PROVIDER?: string | undefined;
  AI_ORCAMENTO_DIARIO_MICRO_USD?: string | undefined;
  AI_ORCAMENTO_MENSAL_MICRO_USD?: string | undefined;
  FUSO?: string | undefined;
  /** Ambiente de TESTES da proprietária na rede local (dados fictícios): '1' liga; exige código de acesso. */
  TESTE_REDE_LOCAL?: string | undefined;
  CODIGO_ACESSO_TESTE?: string | undefined;
  /** Código de ativação do primeiro acesso (segredo no painel da Cloudflare, ≥ 24 caracteres). */
  CODIGO_PRIMEIRO_ACESSO?: string | undefined;
  /** Código único para designar a Fundadora (segredo no painel da Cloudflare, ≥ 24 caracteres). */
  CODIGO_FUNDADORA?: string | undefined;
  /** Id interno da empresa Encanta Doces já existente (cadastrado como segredo para sobreviver aos deploys): o ÚNICO destino aceito para o vínculo da Fundadora. */
  ENCANTA_EMPRESA_ID?: string | undefined;
  /** Prazo OBRIGATÓRIO do código (ISO 8601, no máximo 7 dias à frente); vencido ou ausente = rota desativada. */
  CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE?: string | undefined;
  /** Ambiente REMOTO de testes (staging, dados fictícios) protegido pelo Cloudflare Access. */
  AMBIENTE_TESTE_REMOTO?: string | undefined;
  /** Origem pública do ambiente (ex.: https://encanta-doces.<subdominio>.workers.dev) — autenticação por passkey. */
  ACESSO_ORIGEM?: string | undefined;
  /** RP ID do WebAuthn: precisa ser o host da origem. */
  ACESSO_RP_ID?: string | undefined;
  ACESSO_RP_NOME?: string | undefined;
  /** Login com Google (opcional): cliente OAuth criado pela proprietária; cadastrados como Secret no painel. */
  GOOGLE_ID?: string | undefined;
  GOOGLE_SECRET?: string | undefined;
  /** Cloudflare Access está DESATIVADO (decisão D1: sem cartão); só reativável com '1' por decisão explícita. */
  ACCESS_LEGADO_HABILITADO?: string | undefined;
  /** Domínio do time Zero Trust (ex.: meutime.cloudflareaccess.com). */
  ACCESS_TEAM_DOMAIN?: string | undefined;
  /** AUD (64 hex) do aplicativo Access. */
  ACCESS_AUD?: string | undefined;
  /** '1': login pela identidade individual do Cloudflare Access (aditivo ao modo `sessao`; sem senha/código próprios). */
  ACCESS_IDENTIDADE?: string | undefined;
  /** '1': mantém as rotas antigas de senha/passkey/códigos ligadas (rollback controlado). */
  ACESSO_FALLBACK_LEGADO?: string | undefined;
  /** `email=identificador;...` — quem pode entrar e como usuário cadastrado. */
  ACESSO_USUARIOS?: string | undefined;
  /** '1': processa as tarefas dos agentes na própria requisição (sem esperar o Cron). */
  PROCESSAR_NA_REQUISICAO?: string | undefined;
  /** Redes sociais: 'desativado' (padrão) ou 'simulado'. Modo real NÃO é aceito sem autorização específica. */
  SOCIAL_MODO?: string | undefined;
  /** Segredo do app Meta para validar a assinatura do webhook de WhatsApp (só segredo do Worker; nunca no código). */
  WHATSAPP_APP_SECRET?: string | undefined;
  /** Webhook público do WhatsApp (isolado): '1' liga. Padrão: desligado (404). Exige autorização específica. */
  WHATSAPP_WEBHOOK_ATIVO?: string | undefined;
  /** Hotmart (webhooks): '1' liga o caminho /webhooks/hotmart; o Hottok é segredo do Worker (nunca no código). */
  /** SHA completo do commit publicado (definido pela publicação; público, nunca segredo). */
  APP_COMMIT?: string | undefined;
  /** E-mail transacional: 'resend' | 'simulado' | ausente (desligado). Segredos/ajustes do painel da Cloudflare. */
  EMAIL_TRANSPORTE?: string | undefined;
  EMAIL_REMETENTE?: string | undefined;
  RESEND_API_KEY?: string | undefined;
  HOTMART_WEBHOOK_ATIVO?: string | undefined;
  HOTMART_HOTTOK?: string | undefined;
  HOTMART_PRODUTO_ID?: string | undefined;
  /** '1': os eventos recebidos são marcados como TESTE (separados dos reais no painel). */
  HOTMART_MODO_TESTE?: string | undefined;
  /** '1': cadastrar exige uma compra aprovada na Hotmart (e-mail + código da transação). */
  HOTMART_CADASTRO_OBRIGATORIO?: string | undefined;
  WHATSAPP_VERIFY_TOKEN?: string | undefined;
  WHATSAPP_EMPRESA_ID?: string | undefined;
  WHATSAPP_CONTA_ID?: string | undefined;
  /** '1' libera mensagens por modelo (possivelmente tarifadas). Padrão: bloqueadas. */
  WHATSAPP_TARIFADAS_AUTORIZADAS?: string | undefined;
  /** R2 (URLs assinadas da biblioteca de mídias): segredos do Worker; ausentes = desativado. */
  R2_CONTA_ID?: string | undefined;
  R2_CHAVE_ACESSO?: string | undefined;
  R2_CHAVE_SECRETA?: string | undefined;
  R2_BUCKET?: string | undefined;
  /** Orçamento de consultas ao D1 por invocação (plano gratuito: 50); os agentes fecham a resposta ao chegar nele. */
  LIMITE_CONSULTAS_D1?: string | undefined;
  /** Pesquisa externa (Tavily): DESLIGADA por padrão. Exige as três chaves abaixo. */
  PESQUISA_EXTERNA?: string | undefined;
  PESQUISA_CONFIRMA_PLANO_GRATUITO?: string | undefined;
  PESQUISA_LIMITE_CREDITOS_MES?: string | undefined;
  /** Segredo do Worker; nunca em arquivo versionado. */
  TAVILY_API_KEY?: string | undefined;
}

export interface AcessoWebConfig {
  origem: string;
  rpId: string;
  rpNome: string;
  /** `true` com origem https: cookie `__Host-` + `Secure`. */
  cookieSeguro: boolean;
}

export interface Configuracao {
  ambiente: Ambiente;
  autenticacao: 'dev' | 'access' | 'sessao';
  /** Só no modo `sessao` (passkey + sessão própria). */
  acessoWeb: AcessoWebConfig | null;
  /** Só no modo `sessao` com ACCESS_IDENTIDADE=1: validação do JWT do Access (assinatura, iss, aud, exp, sub). */
  accessIdentidade: { teamDomain: string; aud: string; fallbackLegado: boolean } | null;
  /** Só no modo `access`. */
  acesso: { teamDomain: string; aud: string; usuarios: Record<string, string> } | null;
  /** Processa as tarefas dos agentes ao responder a requisição (ambiente remoto de testes). */
  processarNaRequisicao: boolean;
  /** `null` = sem controle (ambientes locais). */
  limiteConsultasD1: number | null;
  provedorIA: 'simulado' | 'nenhum' | 'workers-ai';
  /** Integrações Meta/WhatsApp: só desativado ou simulado (M01–M14). */
  socialModo: 'desativado' | 'simulado';
  orcamentoIA: { diarioMicroUsd: number; mensalMicroUsd: number };
  fuso: string;
  /** `true` só em development com código de acesso: aceita hosts de rede privada (celular/tablet em casa). */
  redeLocalDeTeste: boolean;
  /** Agentes generativos reais (Workers AI). `null` = desativados (nenhuma chamada a modelo). */
  agentes: ConfiguracaoAgentes | null;
}

export interface ConfiguracaoAgentes {
  modelo: string;
  limiteNeuronsDia: number;
  limiteChamadasDia: number;
  neuronsEntradaPorMilhao: number;
  neuronsSaidaPorMilhao: number;
  maxTokensSaida: number;
  maxPassos: number;
  /** Formato de entrada/saída do modelo (a documentação do modelo manda). */
  formato: 'responses' | 'chat';
  /** Esforço de raciocínio pedido ao modelo (baixo por padrão). */
  esforco: 'low' | 'medium' | 'high';
  /** Tempo máximo de uma chamada ao modelo. */
  timeoutMs: number;
  jsonNativo: boolean;
  enviarEsforco: boolean;
  /** Teto diário por empresa (≤ global). */
  limiteNeuronsEmpresaDia: number;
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
  let acesso: Configuracao['acesso'] = null;
  let acessoWeb: AcessoWebConfig | null = null;
  let accessIdentidade: Configuracao['accessIdentidade'] = null;
  if (auth === 'dev' && !local) erros.push('AUTH_MODE=dev é proibido fora de development/test');
  else if (auth === 'access') {
    // DESATIVADO (decisão D1: sem cartão). O código permanece testado, mas só liga por decisão explícita.
    if (env.ACCESS_LEGADO_HABILITADO !== '1')
      erros.push(
        'AUTH_MODE=access está DESATIVADO (decisão D1: sem cadastro de pagamento); use AUTH_MODE=sessao',
      );
    // Ambiente REMOTO de TESTES (dados fictícios). Nunca produção: exige staging + declaração explícita.
    if (ambiente !== 'staging')
      erros.push('AUTH_MODE=access só é aceito com APP_ENV=staging (ambiente remoto de TESTES)');
    if (env.AMBIENTE_TESTE_REMOTO !== '1')
      erros.push(
        'AUTH_MODE=access exige AMBIENTE_TESTE_REMOTO=1 (dados fictícios; nunca produção)',
      );
    const time = (env.ACCESS_TEAM_DOMAIN ?? '').toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,62}\.cloudflareaccess\.com$/.test(time))
      erros.push('ACCESS_TEAM_DOMAIN deve ser <time>.cloudflareaccess.com');
    if (!/^[a-f0-9]{64}$/.test(env.ACCESS_AUD ?? ''))
      erros.push('ACCESS_AUD deve ser o AUD (64 hex) do aplicativo Access');
    const usuarios = lerMapaDeUsuarios(env.ACESSO_USUARIOS);
    if (!usuarios)
      erros.push('ACESSO_USUARIOS deve ser "email=identificador;..." (1 a 10, sem repetir)');
    if (env.TESTE_REDE_LOCAL === '1') erros.push('TESTE_REDE_LOCAL não existe no ambiente remoto');
    if (usuarios && erros.length === 0)
      acesso = { teamDomain: time, aud: env.ACCESS_AUD!, usuarios };
  } else if (auth === 'sessao') {
    // Passkey + sessão própria em D1: ambiente remoto de TESTES (staging declarado) ou execução local.
    if (!local && !(ambiente === 'staging' && env.AMBIENTE_TESTE_REMOTO === '1'))
      erros.push(
        'AUTH_MODE=sessao só é aceito em development/test ou em staging com AMBIENTE_TESTE_REMOTO=1 (dados fictícios; nunca produção)',
      );
    if (env.TESTE_REDE_LOCAL === '1')
      erros.push('TESTE_REDE_LOCAL não existe com AUTH_MODE=sessao');
    if (env.ACCESS_IDENTIDADE === '1') {
      const time = (env.ACCESS_TEAM_DOMAIN ?? '').toLowerCase();
      if (!/^[a-z0-9][a-z0-9-]{0,62}\.cloudflareaccess\.com$/.test(time))
        erros.push('ACCESS_TEAM_DOMAIN deve ser <time>.cloudflareaccess.com');
      else if (!/^[a-f0-9]{64}$/.test(env.ACCESS_AUD ?? ''))
        erros.push('ACCESS_AUD deve ser o AUD (64 hex) do aplicativo Access');
      else
        accessIdentidade = {
          teamDomain: time,
          aud: env.ACCESS_AUD!,
          fallbackLegado: env.ACESSO_FALLBACK_LEGADO === '1',
        };
    }
    let origem: URL | null = null;
    try {
      origem = new URL(env.ACESSO_ORIGEM ?? '');
    } catch {
      origem = null;
    }
    const origemLocal =
      !!origem && (origem.hostname === 'localhost' || origem.hostname === '127.0.0.1');
    if (
      !origem ||
      origem.origin !== (env.ACESSO_ORIGEM ?? '') ||
      !(origem.protocol === 'https:' || (local && origemLocal && origem.protocol === 'http:')) ||
      (!local &&
        (origem.port !== '' || /^[\d.]+$/.test(origem.hostname) || origem.hostname === 'localhost'))
    )
      erros.push(
        'ACESSO_ORIGEM deve ser a origem https exata do ambiente (sem caminho nem porta; http só em localhost local)',
      );
    else {
      const rpId = env.ACESSO_RP_ID ?? origem.hostname;
      if (rpId !== origem.hostname) erros.push('ACESSO_RP_ID deve ser o host de ACESSO_ORIGEM');
      else
        acessoWeb = {
          origem: origem.origin,
          rpId,
          rpNome: (env.ACESSO_RP_NOME ?? 'Encanta Doces — TESTES').slice(0, 60),
          cookieSeguro: origem.protocol === 'https:',
        };
    }
  } else if (auth !== 'dev')
    erros.push(
      'Autenticação de produção não implementada nesta fase (AUTH_MODE deve ser "dev" em ambiente local)',
    );
  const remoto =
    (auth === 'access' || auth === 'sessao') &&
    ambiente === 'staging' &&
    env.AMBIENTE_TESTE_REMOTO === '1';

  const ia = env.AI_PROVIDER ?? 'nenhum';
  if (ia === 'simulado' && !local)
    erros.push('AI_PROVIDER=simulado é proibido fora de development/test');
  else if (ia === 'workers-ai' && !local && !remoto)
    erros.push(
      'AI_PROVIDER=workers-ai só é aceito em development/test ou no ambiente remoto de testes (produção segue bloqueada)',
    );
  else if (ia !== 'simulado' && ia !== 'nenhum' && ia !== 'workers-ai')
    erros.push(
      `AI_PROVIDER "${ia}" não autorizado nesta fase (apenas "simulado", "workers-ai" ou "nenhum")`,
    );
  // Workers AI: custo zero. Tudo abaixo é obrigatório e FECHA a chamada se faltar (sem padrões).
  let agentes: ConfiguracaoAgentes | null = null;
  if (ia === 'workers-ai') {
    const faltas: string[] = [];
    if (!env.AI) faltas.push('binding AI ausente');
    if (!env.IA_MODELO || !/^@cf\/[\w.\-/]+$/.test(env.IA_MODELO))
      faltas.push('IA_MODELO deve ser um identificador @cf/... do Workers AI');
    if (env.IA_CONFIRMA_PLANO_GRATUITO !== '1')
      faltas.push('IA_CONFIRMA_PLANO_GRATUITO=1 (plano gratuito confirmado pelo operador)');
    const num = (v: string | undefined, nome: string, min = 1) => {
      const n = v !== undefined && /^\d{1,12}$/.test(v) ? Number(v) : 0;
      if (n < min) faltas.push(`${nome} (inteiro ≥ ${min}) é obrigatório`);
      return n;
    };
    const limiteNeuronsDia = num(env.IA_LIMITE_NEURONS_DIA, 'IA_LIMITE_NEURONS_DIA');
    const limiteChamadasDia = num(env.IA_LIMITE_CHAMADAS_DIA, 'IA_LIMITE_CHAMADAS_DIA');
    const neuronsEntradaPorMilhao = num(
      env.IA_NEURONS_ENTRADA_POR_MILHAO,
      'IA_NEURONS_ENTRADA_POR_MILHAO',
    );
    const neuronsSaidaPorMilhao = num(
      env.IA_NEURONS_SAIDA_POR_MILHAO,
      'IA_NEURONS_SAIDA_POR_MILHAO',
    );
    const raciocinador = /gpt-oss/i.test(env.IA_MODELO ?? '');
    const maxTokensSaida = env.IA_MAX_TOKENS_SAIDA
      ? num(env.IA_MAX_TOKENS_SAIDA, 'IA_MAX_TOKENS_SAIDA')
      : raciocinador
        ? 1_500
        : 700;
    // Documentação oficial (Workers AI, gpt-oss-120b): a execução síncrona (binding / REST /ai/run)
    // recebe `messages`; a Responses API existe só no endpoint compatível com OpenAI (/ai/v1/responses).
    const formato = env.IA_FORMATO ?? 'chat';
    if (formato !== 'responses' && formato !== 'chat')
      faltas.push('IA_FORMATO deve ser responses ou chat');
    const esforco = env.IA_ESFORCO_RACIOCINIO ?? 'low';
    if (esforco !== 'low' && esforco !== 'medium' && esforco !== 'high')
      faltas.push('IA_ESFORCO_RACIOCINIO deve ser low, medium ou high');
    const jsonNativo =
      env.IA_JSON_NATIVO !== undefined ? env.IA_JSON_NATIVO === '1' : formato === 'chat';
    const timeoutMs = env.IA_TIMEOUT_MS ? num(env.IA_TIMEOUT_MS, 'IA_TIMEOUT_MS', 5_000) : 45_000;
    if (timeoutMs > 120_000) faltas.push('IA_TIMEOUT_MS acima de 120000');
    const limiteEmpresa = env.IA_LIMITE_NEURONS_EMPRESA_DIA
      ? num(env.IA_LIMITE_NEURONS_EMPRESA_DIA, 'IA_LIMITE_NEURONS_EMPRESA_DIA')
      : limiteNeuronsDia;
    if (limiteEmpresa > limiteNeuronsDia)
      faltas.push('IA_LIMITE_NEURONS_EMPRESA_DIA não pode exceder o limite global');
    const maxPassos = env.IA_MAX_PASSOS ? num(env.IA_MAX_PASSOS, 'IA_MAX_PASSOS') : 5;
    if (maxTokensSaida > 4_000) faltas.push('IA_MAX_TOKENS_SAIDA acima de 4000');
    if (maxPassos > 8) faltas.push('IA_MAX_PASSOS acima de 8');
    if (faltas.length > 0) erros.push(`Workers AI recusado: ${faltas.join('; ')}`);
    else
      agentes = {
        modelo: env.IA_MODELO!,
        limiteNeuronsDia,
        limiteChamadasDia,
        neuronsEntradaPorMilhao,
        neuronsSaidaPorMilhao,
        maxTokensSaida,
        maxPassos,
        formato: formato as 'responses' | 'chat',
        esforco: esforco as 'low' | 'medium' | 'high',
        timeoutMs,
        jsonNativo,
        enviarEsforco: env.IA_ENVIAR_ESFORCO === '1' || formato === 'responses',
        limiteNeuronsEmpresaDia: limiteEmpresa,
      };
  }

  let limiteD1: number | null = null;
  if (env.LIMITE_CONSULTAS_D1 !== undefined && env.LIMITE_CONSULTAS_D1 !== '') {
    const n = /^\d{1,3}$/.test(env.LIMITE_CONSULTAS_D1) ? Number(env.LIMITE_CONSULTAS_D1) : 0;
    if (n < 10 || n > 50) erros.push('LIMITE_CONSULTAS_D1 deve ser um inteiro entre 10 e 50');
    else limiteD1 = n;
  }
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
  const redeLocal = env.TESTE_REDE_LOCAL === '1';
  if (env.TESTE_REDE_LOCAL !== undefined && env.TESTE_REDE_LOCAL !== '' && !redeLocal)
    erros.push('TESTE_REDE_LOCAL deve ser "1" ou ausente');
  if (redeLocal && ambiente !== 'development')
    erros.push('TESTE_REDE_LOCAL só é aceito com APP_ENV=development');
  if (redeLocal && (env.CODIGO_ACESSO_TESTE ?? '').length < 8)
    erros.push('TESTE_REDE_LOCAL exige CODIGO_ACESSO_TESTE com no mínimo 8 caracteres');
  const socialModo =
    env.SOCIAL_MODO === undefined || env.SOCIAL_MODO === '' ? 'desativado' : env.SOCIAL_MODO;
  if (socialModo !== 'desativado' && socialModo !== 'simulado')
    erros.push(
      'SOCIAL_MODO só aceita "desativado" ou "simulado": integração real exige autorização específica',
    );
  if (!env.DB) erros.push('Binding DB ausente');

  if (erros.length > 0) return { ok: false, ambiente, erros };
  return {
    ok: true,
    config: {
      ambiente,
      autenticacao: auth === 'access' ? 'access' : auth === 'sessao' ? 'sessao' : 'dev',
      acesso,
      acessoWeb,
      accessIdentidade,
      processarNaRequisicao: env.PROCESSAR_NA_REQUISICAO === '1' && remoto,
      limiteConsultasD1: limiteD1,
      provedorIA: ia as 'simulado' | 'nenhum' | 'workers-ai',
      socialModo: socialModo as 'desativado' | 'simulado',
      orcamentoIA: { diarioMicroUsd: diario, mensalMicroUsd: mensal },
      fuso,
      redeLocalDeTeste: redeLocal,
      agentes,
    },
  };
}
