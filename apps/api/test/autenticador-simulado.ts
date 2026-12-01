/**
 * Autenticador WebAuthn SIMULADO (só para testes): gera chaves ES256 reais e monta respostas no formato que o
 * navegador devolve (attestationObject `none`, authenticatorData, assinatura ECDSA em DER). A verificação
 * é feita pela biblioteca de produção (`@simplewebauthn/server`), sem atalhos.
 */
const enc = new TextEncoder();
const b64u = (b: Uint8Array | ArrayBuffer): string => {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = '';
  for (const x of u) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const deB64u = (s: string): Uint8Array<ArrayBuffer> => {
  const b = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  return Uint8Array.from(atob(b), (c) => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>;
};
const concat = (...p: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(p.reduce((n, x) => n + x.length, 0));
  let i = 0;
  for (const x of p) {
    out.set(x, i);
    i += x.length;
  }
  return out;
};

// ---- CBOR mínimo (só o que o teste precisa) ----
const cabeca = (tipo: number, n: number): Uint8Array =>
  n < 24
    ? Uint8Array.of((tipo << 5) | n)
    : n < 256
      ? Uint8Array.of((tipo << 5) | 24, n)
      : Uint8Array.of((tipo << 5) | 25, n >> 8, n & 255);
const cInt = (n: number): Uint8Array => (n >= 0 ? cabeca(0, n) : cabeca(1, -1 - n));
const cBytes = (b: Uint8Array): Uint8Array => concat(cabeca(2, b.length), b);
const cTexto = (s: string): Uint8Array => concat(cabeca(3, enc.encode(s).length), enc.encode(s));
const cMapa = (pares: [Uint8Array, Uint8Array][]): Uint8Array =>
  concat(cabeca(5, pares.length), ...pares.flatMap(([k, v]) => [k, v]));

/** ECDSA bruto (r||s) → DER, como o autenticador real envia. */
function paraDer(raw: Uint8Array): Uint8Array {
  const inteiro = (x: Uint8Array): Uint8Array => {
    let i = 0;
    while (i < x.length - 1 && x[i] === 0) i++;
    let v: Uint8Array = x.slice(i);
    if (v[0]! & 0x80) v = concat(Uint8Array.of(0), v);
    return concat(Uint8Array.of(0x02, v.length), v);
  };
  const r = inteiro(raw.slice(0, 32));
  const s = inteiro(raw.slice(32));
  return concat(Uint8Array.of(0x30, r.length + s.length), r, s);
}

export interface OpcoesDeResposta {
  origem?: string;
  rpId?: string;
  desafio?: string;
  verificado?: boolean;
  presente?: boolean;
  contador?: number;
  tipo?: string;
}

export class AutenticadorSimulado {
  readonly credId = crypto.getRandomValues(new Uint8Array(32));
  private constructor(
    private readonly par: CryptoKeyPair,
    private readonly x: Uint8Array,
    private readonly y: Uint8Array,
    public contador = 0,
  ) {}
  static async criar(): Promise<AutenticadorSimulado> {
    const par = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    const jwk = (await crypto.subtle.exportKey('jwk', par.publicKey)) as { x: string; y: string };
    return new AutenticadorSimulado(par, deB64u(jwk.x), deB64u(jwk.y));
  }
  get id(): string {
    return b64u(this.credId);
  }
  private async rpHash(rpId: string): Promise<Uint8Array> {
    return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(rpId)));
  }
  private flags(o: OpcoesDeResposta, at: boolean): number {
    return (
      (o.presente === false ? 0 : 0x01) | (o.verificado === false ? 0 : 0x04) | (at ? 0x40 : 0)
    );
  }
  private clientData(tipo: string, desafio: string, o: OpcoesDeResposta): Uint8Array {
    return enc.encode(
      JSON.stringify({
        type: o.tipo ?? tipo,
        challenge: o.desafio ?? desafio,
        origin: o.origem ?? 'http://localhost:5173',
        crossOrigin: false,
      }),
    );
  }
  /** Resposta de CADASTRO (`navigator.credentials.create`). */
  async cadastrar(opcoes: { challenge: string; rp: { id?: string } }, o: OpcoesDeResposta = {}) {
    const rpId = o.rpId ?? opcoes.rp.id ?? 'localhost';
    const cose = cMapa([
      [cInt(1), cInt(2)],
      [cInt(3), cInt(-7)],
      [cInt(-1), cInt(1)],
      [cInt(-2), cBytes(this.x)],
      [cInt(-3), cBytes(this.y)],
    ]);
    const cont = new Uint8Array(4);
    new DataView(cont.buffer).setUint32(0, o.contador ?? 0);
    const lenId = Uint8Array.of(this.credId.length >> 8, this.credId.length & 255);
    const authData = concat(
      await this.rpHash(rpId),
      Uint8Array.of(this.flags(o, true)),
      cont,
      new Uint8Array(16),
      lenId,
      this.credId,
      cose,
    );
    const attObj = cMapa([
      [cTexto('fmt'), cTexto('none')],
      [cTexto('attStmt'), cMapa([])],
      [cTexto('authData'), cBytes(authData)],
    ]);
    return {
      id: this.id,
      rawId: this.id,
      type: 'public-key',
      authenticatorAttachment: 'platform',
      clientExtensionResults: {},
      response: {
        clientDataJSON: b64u(this.clientData('webauthn.create', opcoes.challenge, o)),
        attestationObject: b64u(attObj),
        transports: ['internal'],
      },
    };
  }
  /** Resposta de ENTRADA (`navigator.credentials.get`). `corromper` altera a assinatura. */
  async entrar(
    opcoes: { challenge: string; rpId?: string },
    o: OpcoesDeResposta & { corromper?: boolean } = {},
  ) {
    const rpId = o.rpId ?? opcoes.rpId ?? 'localhost';
    this.contador = o.contador ?? this.contador + 1;
    const cont = new Uint8Array(4);
    new DataView(cont.buffer).setUint32(0, this.contador);
    const authData = concat(await this.rpHash(rpId), Uint8Array.of(this.flags(o, false)), cont);
    const cd = this.clientData('webauthn.get', opcoes.challenge, o);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', cd));
    const raw = new Uint8Array(
      await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        this.par.privateKey,
        concat(authData, hash),
      ),
    );
    if (o.corromper) raw[5] = raw[5]! ^ 0xff;
    return {
      id: this.id,
      rawId: this.id,
      type: 'public-key',
      authenticatorAttachment: 'platform',
      clientExtensionResults: {},
      response: {
        clientDataJSON: b64u(cd),
        authenticatorData: b64u(authData),
        signature: b64u(paraDer(raw)),
        userHandle: b64u(crypto.getRandomValues(new Uint8Array(16))),
      },
    };
  }
}
