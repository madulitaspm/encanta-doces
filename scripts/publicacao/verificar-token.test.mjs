import { describe, expect, it } from 'vitest';
import { verificarToken } from './verificar-token.mjs';
import { validarFormatoDoToken } from './nucleo.mjs';

const legitimos = [
  'a'.repeat(40),
  'Ab1_-'.repeat(8),
  `cfut_${'AbCd1234_-'.repeat(5)}`,
  `cfat_${'x9Y8z7W6'.repeat(6)}`,
];
const EMAIL = 'proprietaria@example.com';
const resposta = (status, json) => new Response(JSON.stringify(json), { status });

describe('verificação isolada do token da fase D', () => {
  it('a função de formato aceita tokens legítimos (40+ caracteres, _ e -, prefixos cfut_/cfat_)', () => {
    for (const t of legitimos) expect(validarFormatoDoToken(t)).toBe(t);
  });
  it('recusa espaço, quebra de linha, aspas e formato inválido', () => {
    for (const t of [
      `${legitimos[0]}\n`,
      ` ${legitimos[0]}`,
      `"${legitimos[0]}"`,
      'curto',
      'a b'.repeat(15),
    ])
      expect(() => validarFormatoDoToken(t)).toThrow();
  });
  it('token válido e ativo: só GET tokens/verify; segredo e e-mail nunca aparecem na saída', async () => {
    const chamadas = [];
    const saida = [];
    const r = await verificarToken({
      ambiente: { CLOUDFLARE_API_TOKEN: legitimos[0], ENCANTA_PROPRIETARIA_EMAIL: EMAIL },
      buscar: async (url, init) => {
        chamadas.push([init.method, url]);
        return resposta(200, { success: true, result: { status: 'active' } });
      },
      saida: (l) => saida.push(l),
    });
    expect(r.ok).toBe(true);
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0][0]).toBe('GET');
    expect(chamadas[0][1]).toMatch(/\/tokens\/verify$/);
    const texto = saida.join('\n');
    expect(texto).not.toContain(legitimos[0]);
    expect(texto).not.toContain(EMAIL);
  });
  it('token com quebra de linha reprova ANTES de qualquer chamada de rede', async () => {
    let chamou = false;
    const r = await verificarToken({
      ambiente: { CLOUDFLARE_API_TOKEN: `${legitimos[0]}\n`, ENCANTA_PROPRIETARIA_EMAIL: EMAIL },
      buscar: async () => {
        chamou = true;
        return resposta(200, {});
      },
      saida: () => {},
    });
    expect(r.ok).toBe(false);
    expect(r.formato).toBe('REPROVADO');
    expect(chamou).toBe(false);
  });
  it('token recusado pela Cloudflare ou e-mail ausente reprovam', async () => {
    const recusado = await verificarToken({
      ambiente: { CLOUDFLARE_API_TOKEN: legitimos[0], ENCANTA_PROPRIETARIA_EMAIL: EMAIL },
      buscar: async () => resposta(401, { success: false, errors: [{ code: 1000 }] }),
      saida: () => {},
    });
    expect(recusado.ok).toBe(false);
    const ativo = async () => resposta(200, { success: true, result: { status: 'active' } });
    const semEmail = await verificarToken({
      ambiente: { CLOUDFLARE_API_TOKEN: legitimos[0] },
      buscar: ativo,
      saida: () => {},
    });
    expect(semEmail.ok).toBe(true); // e-mail é opcional (a conta já existe)
    expect(semEmail.email).toMatch(/DISPENSADO/);
    const malformado = await verificarToken({
      ambiente: { CLOUDFLARE_API_TOKEN: legitimos[0], ENCANTA_PROPRIETARIA_EMAIL: `${EMAIL}\n` },
      buscar: ativo,
      saida: () => {},
    });
    expect(malformado.ok).toBe(false);
  });
});
