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
  | 'codigo-invalido'
  | 'primeiro-acesso-encerrado'
  | 'limite-aparelhos'
  | 'tentativas'
  | 'recusado'
  | 'rede'
  | 'indisponivel'
  | 'credenciais-invalidas'
  | 'senha-curta'
  | 'senha-fraca'
  | 'email-diferente'
  | 'email-ja-cadastrado'
  | 'compra-nao-validada'
  | 'link-invalido'
  | 'ativacao-indisponivel'
  | 'sem-licenca'
  | 'identidade-divergente'
  | 'access-invalido';

export type ResultadoAcesso = { ok: true } | { ok: false; motivo: MotivoAcesso };

export const MENSAGEM_ACESSO: Readonly<Record<MotivoAcesso, string>> = {
  'sem-suporte':
    'Este navegador ou aparelho não consegue usar chave de acesso. Use o navegador atualizado do tablet ou do celular, com o bloqueio de tela ligado.',
  cancelado: 'Nada foi feito: a confirmação foi cancelada. Toque no botão para tentar de novo.',
  'convite-invalido':
    'Este convite não vale mais (já foi usado, venceu ou foi cancelado). Peça um convite novo.',
  'codigo-invalido':
    'Este código de ativação não confere. Confira o que você cadastrou no painel da Cloudflare e tente de novo.',
  'primeiro-acesso-encerrado':
    'O primeiro acesso já foi concluído (ou há mais de uma proprietária). Entre com a chave de acesso deste aparelho.',
  'limite-aparelhos':
    'Já existem aparelhos demais cadastrados. Remova um aparelho antes de adicionar outro.',
  tentativas: 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.',
  recusado: 'Não foi possível confirmar a chave de acesso. Tente de novo ou peça ajuda.',
  rede: 'Sem conexão com o servidor. Confira a internet e tente de novo.',
  indisponivel: 'A entrada por chave de acesso não está disponível neste ambiente.',
  'credenciais-invalidas': 'E-mail ou senha incorretos. Confira e tente de novo.',
  'senha-curta': 'A senha precisa ter pelo menos 6 caracteres.',
  'senha-fraca':
    'Essa senha é fácil de adivinhar. Use uma frase longa, sem seu nome nem o nome da loja.',
  'email-diferente': 'Este não é o e-mail cadastrado para a proprietária. Confira o endereço.',
  'email-ja-cadastrado':
    'Já existe uma conta com este e-mail. Use Entrar, ou Esqueci minha senha se não lembra dela.',
  'compra-nao-validada':
    'Não encontramos uma compra aprovada com este e-mail e este código de transação. Use o mesmo e-mail da compra e o código que a Hotmart enviou a você. Cada compra cria uma única conta.',
  'link-invalido':
    'Este link não vale mais (já foi usado, venceu ou foi substituído por um mais novo). Peça um novo link de acesso.',
  'sem-licenca':
    'Não encontramos uma compra aprovada para esta conta. Entre com o mesmo e-mail usado na compra da Hotmart; se já comprou e não funcionou, fale com o suporte.',
  'identidade-divergente':
    'Esta identidade Cloudflare não é a da conta deste e-mail. Entre com a conta que você usou no primeiro acesso.',
  'access-invalido': 'Sua identificação pela Cloudflare não foi aceita ou expirou. Entre de novo.',
  'ativacao-indisponivel':
    'O código de ativação ainda não está valendo neste ambiente. Confira, no painel da Cloudflare, os dois segredos (código e data limite em até 7 dias) e se clicou em Deploy.',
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

/**
 * Gera, NO NAVEGADOR, um código de ativação com aleatoriedade criptográfica (28 símbolos de um alfabeto de 32 =
 * 140 bits; sem viés porque 32 divide 256). Nada é enviado nem guardado: a pessoa copia e cadastra no painel.
 */
export function gerarCodigoDeAtivacao(): string {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = crypto.getRandomValues(new Uint8Array(28));
  let t = '';
  for (const x of b) t += alfabeto[x & 31];
  return t;
}

/**
 * Primeiro acesso: troca o código de ativação (segredo do Worker, cadastrado no painel da Cloudflare) por um
 * convite comum de uso único. O código só passa pela memória desta tela e pela chamada à API.
 */
export async function ativarPrimeiroAcesso(
  codigo: string,
  fetchImpl?: typeof fetch,
): Promise<{ ok: true; convite: string } | { ok: false; motivo: MotivoAcesso }> {
  try {
    const r = await postarAcessoPublico('/api/acesso/primeiro-acesso', { codigo }, fetchImpl);
    const convite = r.corpo?.['convite'];
    if (r.status === 200 && typeof convite === 'string' && /^[A-Za-z0-9_-]{43}$/.test(convite))
      return { ok: true, convite };
    if (r.status === 403) return { ok: false, motivo: 'codigo-invalido' };
    if (r.status === 409) return { ok: false, motivo: 'primeiro-acesso-encerrado' };
    return { ok: false, motivo: porStatus(r.status, r.corpo?.['erro']) };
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

const motivoDaSenha = (status: number, erro: unknown): MotivoAcesso => {
  if (status === 401) return 'credenciais-invalidas';
  if (status === 403) return 'codigo-invalido';
  if (status === 404)
    return erro === 'COMPRA_NAO_VALIDADA'
      ? 'compra-nao-validada'
      : erro === 'LINK_INVALIDO'
        ? 'link-invalido'
        : 'ativacao-indisponivel';
  if (status === 409)
    return erro === 'EMAIL_DIFERENTE'
      ? 'email-diferente'
      : erro === 'EMAIL_JA_CADASTRADO'
        ? 'email-ja-cadastrado'
        : 'primeiro-acesso-encerrado';
  if (status === 422) return erro === 'SENHA_CURTA' ? 'senha-curta' : 'senha-fraca';
  if (status === 429) return 'tentativas';
  return 'recusado';
};

/** Login diário por e-mail e senha. O cookie de sessão é definido pelo servidor (HttpOnly). */
export async function entrarComSenha(
  email: string,
  senha: string,
  fetchImpl?: typeof fetch,
  manter = false,
): Promise<ResultadoAcesso> {
  try {
    const r = await postarAcessoPublico(
      '/api/acesso/senha/entrar',
      manter ? { email, senha, manter: true } : { email, senha },
      fetchImpl,
    );
    return r.status === 200 && r.corpo?.['ok'] === true
      ? { ok: true }
      : { ok: false, motivo: motivoDaSenha(r.status, r.corpo?.['erro']) };
  } catch (e) {
    return { ok: false, motivo: motivoDaExcecao(e) };
  }
}

/** Cadastro aberto: e-mail e senha criam uma conta com a sua empresa vazia e já abrem a sessão. */
export async function cadastrarConta(
  nome: string,
  email: string,
  senha: string,
  fetchImpl?: typeof fetch,
): Promise<ResultadoAcesso> {
  try {
    const r = await postarAcessoPublico('/api/acesso/cadastro', { nome, email, senha }, fetchImpl);
    return r.status === 201 && r.corpo?.['ok'] === true
      ? { ok: true }
      : { ok: false, motivo: motivoDaSenha(r.status, r.corpo?.['erro']) };
  } catch (e) {
    return { ok: false, motivo: motivoDaExcecao(e) };
  }
}

/** Código de redefinição emitido pela Fundadora (curto, uso único, 30 min): e-mail + código + senha nova. Já abre a sessão. */
export async function redefinirSenha(
  codigo: string,
  email: string,
  senha: string,
  fetchImpl?: typeof fetch,
): Promise<ResultadoAcesso> {
  try {
    const r = await postarAcessoPublico(
      '/api/acesso/senha/redefinir',
      { codigo, email, senha },
      fetchImpl,
    );
    return r.status === 200 && r.corpo?.['ok'] === true
      ? { ok: true }
      : { ok: false, motivo: motivoDaSenha(r.status, r.corpo?.['erro']) };
  } catch (e) {
    return { ok: false, motivo: motivoDaExcecao(e) };
  }
}

/** "Esqueci minha senha": código temporário do painel + e-mail da proprietária + senha nova. Já abre a sessão. */
export async function recuperarSenha(
  codigo: string,
  email: string,
  senha: string,
  fetchImpl?: typeof fetch,
): Promise<ResultadoAcesso> {
  try {
    const r = await postarAcessoPublico(
      '/api/acesso/senha/recuperar',
      { codigo, email, senha },
      fetchImpl,
    );
    return r.status === 200 && r.corpo?.['ok'] === true
      ? { ok: true }
      : { ok: false, motivo: motivoDaSenha(r.status, r.corpo?.['erro']) };
  } catch (e) {
    return { ok: false, motivo: motivoDaExcecao(e) };
  }
}

/** Pedido de redefinição: só avisa a administração; a resposta é sempre a mesma (não revela se a conta existe). */
export async function pedirRedefinicao(
  email: string,
  fetchImpl?: typeof fetch,
): Promise<ResultadoAcesso> {
  try {
    const r = await postarAcessoPublico('/api/acesso/senha/solicitar', { email }, fetchImpl);
    return r.status === 200 && r.corpo?.['ok'] === true
      ? { ok: true }
      : { ok: false, motivo: motivoDaSenha(r.status, r.corpo?.['erro']) };
  } catch (e) {
    return { ok: false, motivo: motivoDaExcecao(e) };
  }
}

/** Recuperação da Fundadora: código secreto da plataforma + e-mail + senha nova (+ vínculo à Encanta Doces). Já abre a sessão. */
export async function recuperarFundadora(
  p: { codigo: string; email: string; senha: string; vincular: boolean; desativarOutras: boolean },
  fetchImpl?: typeof fetch,
): Promise<ResultadoAcesso> {
  try {
    const r = await postarAcessoPublico(
      '/api/fundadora/recuperar',
      {
        codigo: p.codigo,
        email: p.email,
        senha: p.senha,
        ...(p.vincular
          ? { vincular_encanta: true, ...(p.desativarOutras ? { desativar_outras: true } : {}) }
          : {}),
      },
      fetchImpl,
    );
    return r.status === 200 && r.corpo?.['ok'] === true
      ? { ok: true }
      : { ok: false, motivo: motivoDaSenha(r.status, r.corpo?.['erro']) };
  } catch (e) {
    return { ok: false, motivo: motivoDaExcecao(e) };
  }
}

/** Primeiro acesso: código de ativação + e-mail + a senha escolhida (uma única vez). Já abre a sessão. */
export async function definirSenhaPrimeiroAcesso(
  codigo: string,
  email: string,
  senha: string,
  fetchImpl?: typeof fetch,
): Promise<ResultadoAcesso> {
  try {
    const r = await postarAcessoPublico(
      '/api/acesso/senha/definir',
      { codigo, email, senha },
      fetchImpl,
    );
    return r.status === 200 && r.corpo?.['ok'] === true
      ? { ok: true }
      : { ok: false, motivo: motivoDaSenha(r.status, r.corpo?.['erro']) };
  } catch (e) {
    return { ok: false, motivo: motivoDaExcecao(e) };
  }
}

/**
 * Jornada pública sem códigos: o e-mail só leva um link seguro (uso único, expira). O token viaja no
 * FRAGMENTO do endereço (`#...`) e vai ao servidor apenas no corpo de um POST.
 */
const aceita = (status: number, corpo: Record<string, unknown> | null, ok: number[]) =>
  ok.includes(status) && corpo?.['ok'] === true;

/** "Esqueci minha senha": a resposta é sempre a mesma (não revela se a conta existe). */
export async function pedirLinkDeSenha(
  email: string,
  fetchImpl?: typeof fetch,
): Promise<ResultadoAcesso> {
  try {
    const r = await postarAcessoPublico('/api/acesso/senha/esqueci', { email }, fetchImpl);
    return aceita(r.status, r.corpo, [200, 202])
      ? { ok: true }
      : { ok: false, motivo: motivoDaSenha(r.status, r.corpo?.['erro']) };
  } catch (e) {
    return { ok: false, motivo: motivoDaExcecao(e) };
  }
}

/** Nova senha pelo link do e-mail. Já abre a sessão. */
export async function definirNovaSenhaPorLink(
  token: string,
  senha: string,
  manter = false,
  fetchImpl?: typeof fetch,
): Promise<ResultadoAcesso> {
  try {
    const r = await postarAcessoPublico(
      '/api/acesso/senha/nova',
      manter ? { token, senha, manter: true } : { token, senha },
      fetchImpl,
    );
    return aceita(r.status, r.corpo, [200])
      ? { ok: true }
      : { ok: false, motivo: motivoDaSenha(r.status, r.corpo?.['erro']) };
  } catch (e) {
    return { ok: false, motivo: motivoDaExcecao(e) };
  }
}

/** Confere o link de cadastro (sem gastá-lo) e devolve o e-mail da compra para mostrar à pessoa. */
export async function verificarLinkDeCadastro(
  token: string,
  fetchImpl?: typeof fetch,
): Promise<{ ok: true; email: string } | { ok: false; motivo: MotivoAcesso }> {
  try {
    const r = await postarAcessoPublico('/api/acesso/cadastro/verificar', { token }, fetchImpl);
    const email = r.corpo?.['email'];
    return aceita(r.status, r.corpo, [200]) && typeof email === 'string'
      ? { ok: true, email }
      : { ok: false, motivo: motivoDaSenha(r.status, r.corpo?.['erro']) };
  } catch (e) {
    return { ok: false, motivo: motivoDaExcecao(e) };
  }
}

/** Conclui o cadastro com o link da compra: nome, empresa e senha. Já abre a sessão. */
export async function concluirCadastroPorLink(
  p: { token: string; nome: string; empresa: string; senha: string; manter?: boolean },
  fetchImpl?: typeof fetch,
): Promise<ResultadoAcesso> {
  try {
    const r = await postarAcessoPublico(
      '/api/acesso/cadastro/concluir',
      {
        token: p.token,
        nome: p.nome,
        ...(p.empresa.trim() ? { empresa: p.empresa } : {}),
        senha: p.senha,
        ...(p.manter ? { manter: true } : {}),
      },
      fetchImpl,
    );
    return aceita(r.status, r.corpo, [201])
      ? { ok: true }
      : { ok: false, motivo: motivoDaSenha(r.status, r.corpo?.['erro']) };
  } catch (e) {
    return { ok: false, motivo: motivoDaExcecao(e) };
  }
}

/** "Não recebi meu link": a resposta é sempre a mesma. */
export async function reenviarLinkDeCadastro(
  email: string,
  fetchImpl?: typeof fetch,
): Promise<ResultadoAcesso> {
  try {
    const r = await postarAcessoPublico('/api/acesso/cadastro/reenviar', { email }, fetchImpl);
    return aceita(r.status, r.corpo, [200, 202])
      ? { ok: true }
      : { ok: false, motivo: motivoDaSenha(r.status, r.corpo?.['erro']) };
  } catch (e) {
    return { ok: false, motivo: motivoDaExcecao(e) };
  }
}

/** Entrada pela identidade individual do Cloudflare Access: o servidor valida o JWT; a tela não envia senha nem código. */
export async function entrarPorAccess(
  fetchImpl?: typeof fetch,
): Promise<
  | { ok: true; estado: 'entrou' | 'onboarding'; email?: string }
  | { ok: false; motivo: MotivoAcesso }
> {
  try {
    const r = await postarAcessoPublico('/api/acesso/access/entrar', {}, fetchImpl);
    if (r.status === 200 && r.corpo?.['ok'] === true) {
      const estado = r.corpo['estado'] === 'onboarding' ? 'onboarding' : 'entrou';
      const email = typeof r.corpo['email'] === 'string' ? r.corpo['email'] : undefined;
      return { ok: true, estado, ...(email ? { email } : {}) };
    }
    const erro = r.corpo?.['erro'];
    if (r.status === 401) return { ok: false, motivo: 'access-invalido' };
    if (r.status === 403)
      return {
        ok: false,
        motivo: erro === 'IDENTIDADE_DIVERGENTE' ? 'identidade-divergente' : 'sem-licenca',
      };
    return { ok: false, motivo: r.status === 429 ? 'tentativas' : 'recusado' };
  } catch (e) {
    return { ok: false, motivo: motivoDaExcecao(e) };
  }
}

/** Onboarding de quem comprou: só nome e empresa; e-mail e identidade vêm do JWT verificado no servidor. */
export async function concluirPorAccess(
  nome: string,
  empresa: string,
  fetchImpl?: typeof fetch,
): Promise<ResultadoAcesso> {
  try {
    const r = await postarAcessoPublico(
      '/api/acesso/access/concluir',
      empresa.trim() ? { nome, empresa: empresa.trim() } : { nome },
      fetchImpl,
    );
    if (r.status === 201 && r.corpo?.['ok'] === true) return { ok: true };
    if (r.status === 403) return { ok: false, motivo: 'sem-licenca' };
    if (r.status === 409) return { ok: false, motivo: 'email-ja-cadastrado' };
    return { ok: false, motivo: r.status === 429 ? 'tentativas' : 'recusado' };
  } catch (e) {
    return { ok: false, motivo: motivoDaExcecao(e) };
  }
}
