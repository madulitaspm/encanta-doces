/**
 * E-mail transacional (cadastro e recuperação de senha). Sem custo e sem contratação por padrão:
 *  - EMAIL_TRANSPORTE ausente  → DESLIGADO (nada é enviado; o sistema responde com segurança);
 *  - 'simulado'                → guarda em memória (somente testes e ensaios locais);
 *  - 'resend'                  → API HTTPS do Resend (plano gratuito); exige RESEND_API_KEY e EMAIL_REMETENTE
 *                                (remetente de domínio VERIFICADO no Resend), cadastrados como segredos.
 * O conteúdo traz links com token; nunca é gravado nem registrado em log por este módulo.
 */
export interface MensagemEmail {
  para: string;
  assunto: string;
  texto: string;
  html: string;
}
export interface AmbienteEmail {
  EMAIL_TRANSPORTE?: string | undefined;
  EMAIL_REMETENTE?: string | undefined;
  RESEND_API_KEY?: string | undefined;
}
export type ResultadoEnvio = { ok: true } | { ok: false; motivo: 'desligado' | 'falha' };

/** Caixa de saída do adaptador simulado (só existe na memória do processo de teste). */
export const caixaSimulada: MensagemEmail[] = [];

export function transporteConfigurado(env: AmbienteEmail): boolean {
  if (env.EMAIL_TRANSPORTE === 'simulado') return true;
  return (
    env.EMAIL_TRANSPORTE === 'resend' &&
    !!env.RESEND_API_KEY &&
    env.RESEND_API_KEY.length >= 16 &&
    !!env.EMAIL_REMETENTE &&
    /^[^<>\r\n]{1,80}<[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+>$|^[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+$/.test(
      env.EMAIL_REMETENTE,
    )
  );
}

export async function enviarEmail(
  env: AmbienteEmail,
  msg: MensagemEmail,
  buscar: typeof fetch = fetch,
): Promise<ResultadoEnvio> {
  if (!transporteConfigurado(env)) return { ok: false, motivo: 'desligado' };
  if (/[\r\n]/.test(msg.para) || /[\r\n]/.test(msg.assunto)) return { ok: false, motivo: 'falha' };
  if (env.EMAIL_TRANSPORTE === 'simulado') {
    caixaSimulada.push(msg);
    return { ok: true };
  }
  try {
    const r = await buscar('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: env.EMAIL_REMETENTE,
        to: [msg.para],
        subject: msg.assunto,
        text: msg.texto,
        html: msg.html,
      }),
      signal: AbortSignal.timeout(8000),
    });
    return r.ok ? { ok: true } : { ok: false, motivo: 'falha' };
  } catch {
    return { ok: false, motivo: 'falha' };
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function moldura(titulo: string, paragrafos: string[], botao: string, link: string, nota: string) {
  const texto = `${titulo}\n\n${paragrafos.join('\n\n')}\n\n${botao}: ${link}\n\n${nota}\n`;
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f7f3ea;font-family:Georgia,serif;color:#16372f"><div style="max-width:520px;margin:0 auto;padding:32px 20px"><h1 style="font-size:22px;color:#0f4a3c;margin:0 0 16px">${esc(titulo)}</h1>${paragrafos
    .map((p) => `<p style="line-height:1.55">${esc(p)}</p>`)
    .join(
      '',
    )}<p style="margin:28px 0"><a href="${esc(link)}" style="background:#0f4a3c;color:#f7f3ea;padding:13px 22px;border-radius:8px;text-decoration:none;display:inline-block">${esc(botao)}</a></p><p style="font-size:13px;color:#5b6b64;line-height:1.5">${esc(nota)}</p></div></body></html>`;
  return { texto, html };
}

export function emailDeCadastro(para: string, link: string, horas: number): MensagemEmail {
  const m = moldura(
    'Sua compra foi confirmada',
    [
      'Obrigada por escolher o Grimorium! Toque no botão para criar sua senha e montar o planner da sua confeitaria.',
    ],
    'Criar minha conta',
    link,
    `Este link é pessoal, vale uma vez só e expira em ${horas} horas. Se você não fez essa compra, ignore este e-mail.`,
  );
  return { para, assunto: 'Grimorium: crie sua conta', ...m };
}

export function emailDeRecuperacao(para: string, link: string, minutos: number): MensagemEmail {
  const m = moldura(
    'Redefinir sua senha',
    ['Recebemos um pedido para criar uma nova senha no Grimorium. Toque no botão para continuar.'],
    'Criar nova senha',
    link,
    `Este link vale uma vez só e expira em ${minutos} minutos. Se você não pediu, ignore este e-mail: sua senha continua a mesma.`,
  );
  return { para, assunto: 'Grimorium: nova senha', ...m };
}
