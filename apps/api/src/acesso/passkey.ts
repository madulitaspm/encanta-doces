import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server';
import type { AcessoWebConfig } from '../config';
import { deBase64url, paraBase64url } from './nucleo';

/**
 * WebAuthn por biblioteca CONSOLIDADA (`@simplewebauthn/server`, MIT, versão fixada): nenhuma criptografia é
 * escrita aqui. Este módulo só fixa a POLÍTICA: passkey residente, verificação do usuário (biometria/PIN)
 * OBRIGATÓRIA, apenas ES256, atestado `none`, origem e RP ID exatos, desafio vindo do servidor.
 */
const ES256 = -7;

export async function opcoesDeRegistro(
  cfg: AcessoWebConfig,
  p: {
    desafio: string;
    handle: string;
    identificador: string;
    credenciais: { credential_id: string; transportes: string }[];
  },
): Promise<PublicKeyCredentialCreationOptionsJSON> {
  return generateRegistrationOptions({
    rpName: cfg.rpNome,
    rpID: cfg.rpId,
    userName: p.identificador,
    userDisplayName: p.identificador,
    userID: deBase64url(p.handle),
    challenge: deBase64url(p.desafio),
    attestationType: 'none',
    timeout: 120_000,
    supportedAlgorithmIDs: [ES256],
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    excludeCredentials: p.credenciais.map((c) => ({
      id: c.credential_id,
      transports: JSON.parse(c.transportes) as string[],
    })),
  });
}

export async function verificarRegistro(
  cfg: AcessoWebConfig,
  resposta: RegistrationResponseJSON,
  desafio: string,
) {
  const r = await verifyRegistrationResponse({
    response: resposta,
    expectedChallenge: desafio,
    expectedOrigin: cfg.origem,
    expectedRPID: cfg.rpId,
    requireUserPresence: true,
    requireUserVerification: true,
    supportedAlgorithmIDs: [ES256],
  });
  if (!r.verified || !r.registrationInfo) return null;
  const { credential, credentialDeviceType, credentialBackedUp } = r.registrationInfo;
  return {
    credentialId: credential.id,
    chavePublica: paraBase64url(credential.publicKey),
    contador: credential.counter,
    transportes: credential.transports ?? resposta.response.transports ?? [],
    multiDispositivo: credentialDeviceType === 'multiDevice' || credentialBackedUp,
  };
}

export async function opcoesDeEntrada(
  cfg: AcessoWebConfig,
  desafio: string,
): Promise<PublicKeyCredentialRequestOptionsJSON> {
  return generateAuthenticationOptions({
    rpID: cfg.rpId,
    challenge: deBase64url(desafio),
    userVerification: 'required',
    allowCredentials: [], // passkey residente: o próprio aparelho escolhe a chave
    timeout: 120_000,
  });
}

export async function verificarEntrada(
  cfg: AcessoWebConfig,
  resposta: AuthenticationResponseJSON,
  desafio: string,
  cred: { credential_id: string; chave_publica: string; contador: number; transportes: string },
): Promise<{ novoContador: number } | null> {
  const r = await verifyAuthenticationResponse({
    response: resposta,
    expectedChallenge: desafio,
    expectedOrigin: cfg.origem,
    expectedRPID: cfg.rpId,
    requireUserVerification: true,
    credential: {
      id: cred.credential_id,
      publicKey: deBase64url(cred.chave_publica),
      counter: cred.contador,
      transports: JSON.parse(cred.transportes) as never,
    },
  });
  return r.verified ? { novoContador: r.authenticationInfo.newCounter } : null;
}

/** Lê o desafio do `clientDataJSON` (sem confiar nele: o servidor só o usa para localizar o desafio EMITIDO por ele). */
export function desafioDaResposta(resposta: {
  response?: { clientDataJSON?: unknown };
}): string | null {
  const cd = resposta?.response?.clientDataJSON;
  if (typeof cd !== 'string' || cd.length > 4096) return null;
  try {
    const j = JSON.parse(new TextDecoder().decode(deBase64url(cd))) as { challenge?: unknown };
    return typeof j.challenge === 'string' && /^[A-Za-z0-9_-]{43}$/.test(j.challenge)
      ? j.challenge
      : null;
  } catch {
    return null;
  }
}
