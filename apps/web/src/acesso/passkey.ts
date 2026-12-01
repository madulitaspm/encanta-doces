import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import { postarAcessoPublico } from '../api/cliente';
import { ErroApi } from '../api/erros';

/**
 * Entrada por passkey (biblioteca consolidada `@simplewebauthn/browser`). O navegador faz a criptografia e a
 * verificação do usuário (digital, rosto ou PIN); o servidor valida tudo. Aqui só se conversa com a API.
 */
export type MotivoAcesso =
  | 'sem-suporte'
  | 'cancelado'
  | 'convite-invalido'
  | 'limite-aparelhos'
  | 'tentativas'
  | 'recusado'
  | 'rede'
  | 'indisponivel';

export type ResultadoAcesso = { ok: true } | { ok: false; motivo: MotivoAcesso };

export const MENSAGEM_ACESSO: Readonly<Record<MotivoAcesso, string>> = {
  'sem-suporte':
    'Este navegador ou aparelho não consegue usar chave de acesso. Use o navegador atualizado do tablet ou do celular, com o bloqueio de tela ligado.',
  cancelado: 'Nada foi feito: a confirmação foi cancelada. Toque no botão para tentar de novo.',
  'convite-invalido':
    'Este convite não vale mais (já foi usado, venceu ou foi cancelado). Peça um convite novo.',
  'limite-aparelhos':
    'Já existem aparelhos demais cadastrados. Remova um aparelho antes de adicionar outro.',
  tentativas: 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.',
  recusado: 'Não foi possível confirmar a chave de acesso. Tente de novo ou peça ajuda.',
  rede: 'Sem conexão com o servidor. Confira a internet e tente de novo.',
  indisponivel: 'A entrada por chave de acesso não está disponível neste ambiente.',
};

export const suportaPasskey = (): boolean => browserSupportsWebAuthn();

const porStatus = (status: number, erro: unknown): MotivoAcesso => {
  if (status === 404 && erro === 'CONVITE_INVALIDO') return 'convite-invalido';
  if (status === 404) return 'indisponivel';
  if (status === 409) return 'limite-aparelhos';
  if (status === 429) return 'tentativas';
  return 'recusado';
};

const motivoDaExcecao = (e: unknown): MotivoAcesso => {
  if (e instanceof ErroApi) return 'rede';
  const nome =
    e && typeof e === 'object' && 'name' in e ? String((e as { name: unknown }).name) : '';
  if (nome === 'NotAllowedError' || nome === 'AbortError') return 'cancelado';
  return 'recusado';
};

/** Entra (ou confirma de novo) com a chave de acesso já cadastrada neste aparelho. */
export async function entrarComPasskey(fetchImpl?: typeof fetch): Promise<ResultadoAcesso> {
  if (!suportaPasskey()) return { ok: false, motivo: 'sem-suporte' };
  try {
    const op = await postarAcessoPublico('/api/acesso/passkey/entrada/opcoes', {}, fetchImpl);
    if (op.status !== 200 || !op.corpo?.['opcoes'])
      return { ok: false, motivo: porStatus(op.status, op.corpo?.['erro']) };
    const resposta = await startAuthentication({ optionsJSON: op.corpo['opcoes'] as never });
    const v = await postarAcessoPublico(
      '/api/acesso/passkey/entrada/verificar',
      { resposta },
      fetchImpl,
    );
    return v.status === 200
      ? { ok: true }
      : { ok: false, motivo: porStatus(v.status, v.corpo?.['erro']) };
  } catch (e) {
    return { ok: false, motivo: motivoDaExcecao(e) };
  }
}

/** Cadastra ESTE aparelho com o convite de uso único. */
export async function cadastrarAparelho(
  convite: string,
  nomeDoAparelho: string,
  fetchImpl?: typeof fetch,
): Promise<ResultadoAcesso> {
  if (!suportaPasskey()) return { ok: false, motivo: 'sem-suporte' };
  try {
    const aparelho = nomeDoAparelho.trim().slice(0, 60) || 'Meu aparelho';
    const op = await postarAcessoPublico(
      '/api/acesso/passkey/registro/opcoes',
      { convite, aparelho },
      fetchImpl,
    );
    if (op.status !== 200 || !op.corpo?.['opcoes'])
      return { ok: false, motivo: porStatus(op.status, op.corpo?.['erro']) };
    const resposta = await startRegistration({ optionsJSON: op.corpo['opcoes'] as never });
    const v = await postarAcessoPublico(
      '/api/acesso/passkey/registro/verificar',
      { convite, aparelho, resposta },
      fetchImpl,
    );
    return v.status === 200
      ? { ok: true }
      : { ok: false, motivo: porStatus(v.status, v.corpo?.['erro']) };
  } catch (e) {
    return { ok: false, motivo: motivoDaExcecao(e) };
  }
}

/**
 * O convite viaja no FRAGMENTO do endereço (`#...`), que o navegador nunca envia ao servidor. Lê e apaga o
 * fragmento do histórico logo na abertura.
 */
export function lerConviteDoEndereco(): string | null {
  const t = window.location.hash.replace(/^#/, '');
  if (t !== '') window.history.replaceState(null, '', window.location.pathname);
  return /^[A-Za-z0-9_-]{43}$/.test(t) ? t : null;
}
