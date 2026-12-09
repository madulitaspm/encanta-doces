/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { criarApp } from '../src/http/app';
import { validarConfiguracao, type Env } from '../src/config';
import { emitirConvite } from '../src/acesso/convites';
import { AutenticadorSimulado } from './autenticador-simulado';
import { criarBancoSemeado, type BancoTeste } from './d1';

/**
 * Passkey + sessão própria (ambiente remoto de TESTES). A verificação WebAuthn é a da biblioteca de produção;
 * o autenticador é simulado (ES256 real). Tudo local; nenhum recurso remoto.
 */
const ORIGEM = 'http://localhost:5173';
const T0 = 1_800_000_000_000;
const MIN = 60_000;

let banco: BancoTeste | undefined;
afterEach(async () => {
  await banco?.fechar();
  banco = undefined;
  vi.restoreAllMocks();
});

async function ambiente(extra: Partial<Env> = {}) {
  banco = await criarBancoSemeado();
  const relogio = { agora: T0 };
  const env: Env = {
    DB: banco.db,
    APP_ENV: 'test',
    AUTH_MODE: 'sessao',
    ACESSO_ORIGEM: ORIGEM,
    AI_PROVIDER: 'nenhum',
    ...extra,
  };
  const app = criarApp(() => relogio.agora);
  let cookie = '';
  const chamar = async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
    h: Record<string, string | null> = {},
  ): Promise<Response> => {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      ...(metodo !== 'GET' ? { origin: ORIGEM } : {}),
    };
    if (cookie) headers['cookie'] = cookie;
    for (const [k, v] of Object.entries(h)) {
      if (v === null) delete headers[k];
      else headers[k] = v;
    }
    const r = await Promise.resolve(
      app.request(
        caminho,
        {
          method: metodo,
          headers,
          ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
        },
        env,
      ),
    );
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.startsWith('encanta_sessao=;') ? '' : sc.split(';')[0]!;
    return r;
  };
  const json = async (r: Response) => (await r.json()) as any;
  const db = banco.db;
  const convite = async (ident = 'dona', agora = relogio.agora) => {
    const u = (await db
      .prepare(`SELECT id, perfil FROM usuarios WHERE identificador = ?`)
      .bind(ident)
      .first<any>())!;
    const r = await emitirConvite(db, {
      usuarioId: u.id,
      perfil: u.perfil,
      criadoPor: 'teste',
      agora,
    });
    if (r === 'LIMITE_DE_CONVITES') throw new Error('limite');
    return r.token;
  };
  /** Cadastra um aparelho com o convite e devolve o autenticador (já logado: cookie guardado). */
  const cadastrar = async (token: string, a?: AutenticadorSimulado, nome = 'Tablet') => {
    const aut = a ?? (await AutenticadorSimulado.criar());
    cookie = '';
    const op = await chamar('POST', '/api/acesso/passkey/registro/opcoes', {
      convite: token,
      aparelho: nome,
    });
    if (op.status !== 200) return { aut, op };
    const { opcoes } = await json(op);
    const resp = await aut.cadastrar(opcoes);
    const ver = await chamar('POST', '/api/acesso/passkey/registro/verificar', {
      convite: token,
      aparelho: nome,
      resposta: resp,
    });
    return { aut, op, ver, opcoes, resp };
  };
  const entrar = async (aut: AutenticadorSimulado, o: any = {}) => {
    const op = await chamar('POST', '/api/acesso/passkey/entrada/opcoes', {});
    const { opcoes } = await json(op);
    const resp = await aut.entrar({ challenge: opcoes.challenge, rpId: opcoes.rpId }, o);
    return chamar('POST', '/api/acesso/passkey/entrada/verificar', { resposta: resp });
  };
  const sessao = () => chamar('GET', '/api/sessao');
  return {
    env,
    app,
    relogio,
    chamar,
    json,
    db,
    convite,
    cadastrar,
    entrar,
    sessao,
    setCookie: (c: string) => (cookie = c),
    getCookie: () => cookie,
  };
}

describe('cadastro do aparelho por convite individual de uso único', () => {
  it('fluxo completo: convite → opções → passkey (UV) → cookie de sessão → API com a identidade DO BANCO', async () => {
    const a = await ambiente();
    const t = await a.convite('dona');
    const { op, ver, opcoes } = await a.cadastrar(t);
    expect(op.status).toBe(200);
    expect(opcoes.authenticatorSelection).toMatchObject({
      residentKey: 'required',
      userVerification: 'required',
    });
    expect(opcoes.rp.id).toBe('localhost');
    expect(opcoes.attestation).toBe('none');
    expect(opcoes.pubKeyCredParams.map((p: any) => p.alg)).toEqual([-7]);
    expect(ver!.status).toBe(200);
    const sc = ver!.headers.get('set-cookie')!;
    expect(sc).toMatch(/^encanta_sessao=[A-Za-z0-9_-]{43};/); // local/http: sem __Host-/Secure
    expect(sc).toMatch(/HttpOnly/);
    expect(sc).toMatch(/SameSite=Strict/);
    expect(sc).toMatch(/Path=\//);
    const r = await a.sessao();
    expect(r.status).toBe(200);
    expect(await a.json(r)).toMatchObject({ usuario: 'dona', perfil: 'proprietaria' });
  });

  it('convite é de USO ÚNICO: o segundo uso é recusado; expirado, revogado, malformado e desconhecido também', async () => {
    const a = await ambiente();
    const t = await a.convite('dona');
    expect((await a.cadastrar(t)).ver!.status).toBe(200);
    const de_novo = await a.cadastrar(t);
    expect(de_novo.op.status).toBe(404);
    // expirado
    const t2 = await a.convite('dona');
    a.relogio.agora += 16 * MIN;
    expect((await a.cadastrar(t2)).op.status).toBe(404);
    a.relogio.agora = T0;
    // revogado
    const t3 = await a.convite('dona');
    await a.db
      .prepare(
        `UPDATE convites_acesso SET revogado_em = ? WHERE usuario_id IS NOT NULL AND usado_em IS NULL`,
      )
      .bind(T0)
      .run();
    expect((await a.cadastrar(t3)).op.status).toBe(404);
    // malformado e desconhecido
    expect(
      (
        await a.chamar('POST', '/api/acesso/passkey/registro/opcoes', {
          convite: 'curto',
          aparelho: 'x',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await a.chamar('POST', '/api/acesso/passkey/registro/opcoes', {
          convite: 'A'.repeat(43),
          aparelho: 'x',
        })
      ).status,
    ).toBe(404);
  });

  it('o convite NÃO concede permissão: perfil vem do banco e muda → convite deixa de valer; usuário inativo → recusa', async () => {
    const a = await ambiente();
    const t = await a.convite('dev-producao');
    await a.db
      .prepare(`UPDATE usuarios SET perfil = 'proprietaria' WHERE identificador = 'dev-producao'`)
      .run();
    expect((await a.cadastrar(t)).op.status).toBe(404); // tentativa de escalar perfil
    await a.db
      .prepare(`UPDATE usuarios SET perfil = 'producao' WHERE identificador = 'dev-producao'`)
      .run();
    const t2 = await a.convite('dev-producao');
    expect(await a.json((await a.cadastrar(t2)).ver!)).toMatchObject({ perfil: 'producao' });
    expect(await a.json(await a.sessao())).toMatchObject({ perfil: 'producao' });
    const t3 = await a.convite('dev-atendimento');
    await a.db
      .prepare(`UPDATE usuarios SET ativo = 0 WHERE identificador = 'dev-atendimento'`)
      .run();
    expect((await a.cadastrar(t3)).op.status).toBe(404);
  });

  it('corrida: dois cadastros com o MESMO convite — só um vence (consumo atômico); 1 credencial e 1 sessão', async () => {
    const a = await ambiente();
    const t = await a.convite('dona');
    const [x, y] = [await AutenticadorSimulado.criar(), await AutenticadorSimulado.criar()];
    const pre = async (aut: AutenticadorSimulado) => {
      const { opcoes } = await a.json(
        await a.chamar('POST', '/api/acesso/passkey/registro/opcoes', {
          convite: t,
          aparelho: 'A',
        }),
      );
      return aut.cadastrar(opcoes);
    };
    const [rx, ry] = [await pre(x), await pre(y)];
    const envio = (resp: any) =>
      a.chamar('POST', '/api/acesso/passkey/registro/verificar', {
        convite: t,
        aparelho: 'A',
        resposta: resp,
      });
    const rs = await Promise.all([envio(rx), envio(ry)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 404]);
    expect(
      (await a.db.prepare(`SELECT COUNT(*) AS n FROM credenciais_acesso`).first<any>()).n,
    ).toBe(1);
  });

  it.each([
    ['origem errada', { origem: 'https://evil.example' }],
    ['RP ID errado', { rpId: 'evil.example' }],
    ['sem verificação do usuário (UV)', { verificado: false }],
    ['sem presença do usuário (UP)', { presente: false }],
    ['tipo errado (webauthn.get no cadastro)', { tipo: 'webauthn.get' }],
  ])('recusa o cadastro: %s', async (_n, o) => {
    const a = await ambiente();
    const t = await a.convite('dona');
    const aut = await AutenticadorSimulado.criar();
    const { opcoes } = await a.json(
      await a.chamar('POST', '/api/acesso/passkey/registro/opcoes', { convite: t, aparelho: 'x' }),
    );
    const r = await a.chamar('POST', '/api/acesso/passkey/registro/verificar', {
      convite: t,
      aparelho: 'x',
      resposta: await aut.cadastrar(opcoes, o as any),
    });
    expect(r.status).toBe(400);
    expect(
      (await a.db.prepare(`SELECT COUNT(*) AS n FROM credenciais_acesso`).first<any>()).n,
    ).toBe(0);
    // a falha NÃO queima o convite (a pessoa pode tentar de novo)
    expect(
      (await a.db.prepare(`SELECT usado_em FROM convites_acesso`).first<any>()).usado_em,
    ).toBeNull();
  });

  it('desafio de uso único: repetir a mesma resposta, desafio inventado, expirado ou de outra finalidade → recusado', async () => {
    const a = await ambiente();
    const t = await a.convite('dona');
    const aut = await AutenticadorSimulado.criar();
    const { opcoes } = await a.json(
      await a.chamar('POST', '/api/acesso/passkey/registro/opcoes', { convite: t, aparelho: 'x' }),
    );
    const resp = await aut.cadastrar(opcoes);
    const envio = (r: any) =>
      a.chamar('POST', '/api/acesso/passkey/registro/verificar', {
        convite: t,
        aparelho: 'x',
        resposta: r,
      });
    expect((await envio(resp)).status).toBe(200);
    const t2 = await a.convite('dona');
    // replay da resposta antiga com convite novo: o desafio já foi usado
    const replay = await a.chamar('POST', '/api/acesso/passkey/registro/verificar', {
      convite: t2,
      aparelho: 'x',
      resposta: resp,
    });
    expect(replay.status).toBe(400);
    // desafio inventado pelo cliente (não emitido pelo servidor)
    const aut2 = await AutenticadorSimulado.criar();
    await a.chamar('POST', '/api/acesso/passkey/registro/opcoes', { convite: t2, aparelho: 'x' });
    const falso = await aut2.cadastrar({ ...opcoes, challenge: 'B'.repeat(43) });
    expect(
      (
        await a.chamar('POST', '/api/acesso/passkey/registro/verificar', {
          convite: t2,
          aparelho: 'x',
          resposta: falso,
        })
      ).status,
    ).toBe(400);
    // desafio expirado (5 min) com o convite ainda válido (15 min)
    const { opcoes: o3 } = await a.json(
      await a.chamar('POST', '/api/acesso/passkey/registro/opcoes', { convite: t2, aparelho: 'x' }),
    );
    a.relogio.agora += 6 * MIN;
    expect(
      (
        await a.chamar('POST', '/api/acesso/passkey/registro/verificar', {
          convite: t2,
          aparelho: 'x',
          resposta: await aut2.cadastrar(o3),
        })
      ).status,
    ).toBe(400);
    // desafio de ENTRADA usado no cadastro
    a.relogio.agora = T0 + 20 * MIN;
    const t4 = await a.convite('dona');
    await a.chamar('POST', '/api/acesso/passkey/registro/opcoes', { convite: t4, aparelho: 'x' });
    const { opcoes: oe } = await a.json(
      await a.chamar('POST', '/api/acesso/passkey/entrada/opcoes', {}),
    );
    const cruzado = await aut2.cadastrar({ ...opcoes, challenge: oe.challenge });
    expect(
      (
        await a.chamar('POST', '/api/acesso/passkey/registro/verificar', {
          convite: t4,
          aparelho: 'x',
          resposta: cruzado,
        })
      ).status,
    ).toBe(400);
  });

  it('limite de 5 aparelhos por pessoa', async () => {
    const a = await ambiente();
    for (let i = 0; i < 5; i++)
      expect((await a.cadastrar(await a.convite('dona'), undefined, `A${i}`)).ver!.status).toBe(
        200,
      );
    expect((await a.cadastrar(await a.convite('dona'))).op.status).toBe(409);
  });

  it('cadastra DOIS aparelhos (tablet e celular): segundo convite emitido pela própria pessoa logada', async () => {
    const a = await ambiente();
    const tablet = (await a.cadastrar(await a.convite('dona'), undefined, 'Tablet')).aut;
    const r = await a.chamar('POST', '/api/acesso/convites', {});
    expect(r.status).toBe(200);
    const { link, para } = await a.json(r);
    expect(para).toBe('dona');
    expect(link).toMatch(/^http:\/\/localhost:5173\/convite#[A-Za-z0-9_-]{43}$/);
    const celular = (await a.cadastrar(link.split('#')[1], undefined, 'Celular')).aut;
    const lista = await a.json(await a.chamar('GET', '/api/acesso/aparelhos'));
    expect(lista.aparelhos.map((x: any) => x.nome).sort()).toEqual(['Celular', 'Tablet']);
    // cada aparelho entra sozinho
    expect((await a.entrar(tablet)).status).toBe(200);
    expect((await a.entrar(celular)).status).toBe(200);
  });
});

describe('entrada diária com a passkey e sessões', () => {
  async function comAparelho() {
    const a = await ambiente();
    const aut = (await a.cadastrar(await a.convite('dona'))).aut;
    return { a, aut };
  }

  it('entrada com sucesso cria sessão NOVA e encerra a anterior do mesmo aparelho (sem fixação de sessão)', async () => {
    const { a, aut } = await comAparelho();
    const antigo = a.getCookie();
    const r = await a.entrar(aut);
    expect(r.status).toBe(200);
    expect(a.getCookie()).not.toBe(antigo);
    expect((await a.sessao()).status).toBe(200);
    a.setCookie(antigo);
    expect((await a.sessao()).status).toBe(401);
  });

  it('cookie escolhido pelo atacante (fixação) nunca vira sessão: o token é sempre gerado no servidor', async () => {
    const { a, aut } = await comAparelho();
    const fixo = 'encanta_sessao=' + 'F'.repeat(43);
    a.setCookie(fixo);
    const r = await a.entrar(aut);
    expect(r.status).toBe(200);
    expect(a.getCookie()).not.toBe(fixo);
    a.setCookie(fixo);
    expect((await a.sessao()).status).toBe(401);
  });

  it.each([
    ['assinatura inválida', { corromper: true }],
    ['origem errada', { origem: 'https://evil.example' }],
    ['RP ID errado', { rpId: 'evil.example' }],
    ['sem verificação do usuário (UV)', { verificado: false }],
    ['contador regredindo (clone)', { contador: 0 }],
  ])('recusa a entrada: %s', async (_n, o) => {
    const { a, aut } = await comAparelho();
    // o contador do cadastro foi 0; uma entrada válida sobe para 5, para a regressão ser detectável
    expect((await a.entrar(aut, { contador: 5 })).status).toBe(200);
    a.setCookie('');
    const r = await a.entrar(aut, o);
    expect(r.status).toBe(401);
    expect((await a.sessao()).status).toBe(401);
  });

  it('desafio de entrada: replay, expirado e credencial desconhecida/revogada → 401 uniforme', async () => {
    const { a, aut } = await comAparelho();
    const { opcoes } = await a.json(
      await a.chamar('POST', '/api/acesso/passkey/entrada/opcoes', {}),
    );
    const resp = await aut.entrar({ challenge: opcoes.challenge });
    const envio = () =>
      a.chamar('POST', '/api/acesso/passkey/entrada/verificar', { resposta: resp });
    expect((await envio()).status).toBe(200);
    expect((await envio()).status).toBe(401); // replay
    const { opcoes: o2 } = await a.json(
      await a.chamar('POST', '/api/acesso/passkey/entrada/opcoes', {}),
    );
    a.relogio.agora += 6 * MIN;
    expect(
      (
        await a.chamar('POST', '/api/acesso/passkey/entrada/verificar', {
          resposta: await aut.entrar({ challenge: o2.challenge }),
        })
      ).status,
    ).toBe(401);
    a.relogio.agora = T0;
    const estranho = await AutenticadorSimulado.criar();
    expect((await a.entrar(estranho)).status).toBe(401);
    await a.db.prepare(`UPDATE credenciais_acesso SET revogada_em = ?`).bind(T0).run();
    expect((await a.entrar(aut)).status).toBe(401);
  });

  it('sessão: adulterada, ausente, expirada (7 dias), ociosa (12 h), revogada, usuário inativo ou aparelho revogado → 401', async () => {
    const { a } = await comAparelho();
    const bom = a.getCookie();
    expect((await a.sessao()).status).toBe(200);
    a.setCookie(bom.slice(0, -2) + 'xx');
    expect((await a.sessao()).status).toBe(401);
    a.setCookie('');
    expect((await a.sessao()).status).toBe(401);
    a.setCookie(bom);
    a.relogio.agora = T0 + 13 * 3_600_000; // ociosa
    expect((await a.sessao()).status).toBe(401);
    a.relogio.agora = T0 + 6 * 3_600_000; // dentro da ociosidade
    expect((await a.sessao()).status).toBe(200);
    a.relogio.agora = T0 + 8 * 24 * 3_600_000; // absoluta
    expect((await a.sessao()).status).toBe(401);
    a.relogio.agora = T0;
    await a.db.prepare(`UPDATE usuarios SET ativo = 0 WHERE identificador = 'dona'`).run();
    expect((await a.sessao()).status).toBe(401);
    await a.db.prepare(`UPDATE usuarios SET ativo = 1 WHERE identificador = 'dona'`).run();
    expect((await a.sessao()).status).toBe(200);
    await a.db.prepare(`UPDATE credenciais_acesso SET revogada_em = ?`).bind(T0).run();
    expect((await a.sessao()).status).toBe(401);
  });

  it('o último uso só é regravado a cada 10 minutos (poupa gravações do D1 gratuito)', async () => {
    const { a } = await comAparelho();
    const uso = async () =>
      (await a.db.prepare(`SELECT ultimo_uso_em AS u FROM sessoes_web`).first<any>()).u;
    expect(await uso()).toBe(T0);
    a.relogio.agora = T0 + 5 * MIN;
    await a.sessao();
    expect(await uso()).toBe(T0);
    a.relogio.agora = T0 + 11 * MIN;
    await a.sessao();
    expect(await uso()).toBe(T0 + 11 * MIN);
  });

  it('identidade e permissões vêm do BANCO e as regras existentes valem (RBAC, filtro de saída, isolamento)', async () => {
    const a = await ambiente();
    await a.cadastrar(await a.convite('dev-producao'));
    expect(await a.json(await a.sessao())).toMatchObject({
      usuario: 'dev-producao',
      perfil: 'producao',
    });
    expect((await a.chamar('GET', '/api/financeiro/contas')).status).toBe(403);
    expect((await a.chamar('GET', '/api/pedidos')).status).toBe(200);
    const b = await a.cadastrar(await a.convite('dona-b'));
    expect(b.ver!.status).toBe(200);
    const s = await a.json(await a.sessao());
    expect(s.empresa).toBe('emp-b');
    // cabeçalhos de desenvolvimento NÃO valem neste modo
    a.setCookie('');
    expect(
      (
        await a.chamar('GET', '/api/sessao', undefined, {
          'x-dev-usuario': 'dona',
          'x-dev-perfil': 'proprietaria',
        })
      ).status,
    ).toBe(401);
  });
});

describe('CSRF, abuso e cabeçalhos', () => {
  it('escrita exige Origin igual à origem; cross-site é recusado até em GET; leitura sem Origin passa', async () => {
    const a = await ambiente();
    await a.cadastrar(await a.convite('dona'));
    expect((await a.chamar('POST', '/api/acesso/sair-todos', {}, { origin: null })).status).toBe(
      403,
    );
    expect(
      (await a.chamar('POST', '/api/acesso/sair-todos', {}, { origin: 'https://evil.example' }))
        .status,
    ).toBe(403);
    expect(
      (await a.chamar('GET', '/api/sessao', undefined, { 'sec-fetch-site': 'cross-site' })).status,
    ).toBe(403);
    expect((await a.chamar('GET', '/api/sessao')).status).toBe(200);
    const r = await a.chamar(
      'POST',
      '/api/acesso/passkey/entrada/opcoes',
      {},
      { origin: 'https://evil.example' },
    );
    expect(r.status).toBe(403);
    expect(await a.json(r)).toEqual({ erro: 'ORIGEM_INVALIDA' });
  });

  it('limitador de tentativas: 429 depois do limite (convites, entrada)', async () => {
    const a = await ambiente();
    let ultimo = 0;
    for (let i = 0; i < 16; i++)
      ultimo = (
        await a.chamar('POST', '/api/acesso/passkey/registro/opcoes', {
          convite: 'A'.repeat(43),
          aparelho: 'x',
        })
      ).status;
    expect(ultimo).toBe(429);
    for (let i = 0; i < 16; i++)
      ultimo = (
        await a.chamar('POST', '/api/acesso/passkey/entrada/verificar', {
          resposta: { id: 'abc', response: {} },
        })
      ).status;
    expect(ultimo).toBe(429);
    a.relogio.agora += 11 * MIN; // nova janela
    expect((await a.chamar('POST', '/api/acesso/passkey/entrada/opcoes', {})).status).toBe(200);
  });

  it('respostas da API trazem os cabeçalhos de segurança; /api/saude diz o modo', async () => {
    const a = await ambiente();
    const r = await a.chamar('GET', '/api/saude');
    expect(await a.json(r)).toMatchObject({ autenticacao: 'SESSAO (TESTES)' });
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('x-frame-options')).toBe('DENY');
    expect(r.headers.get('referrer-policy')).toBe('no-referrer');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('permissions-policy')).toMatch(/camera=\(\)/);
    expect(r.headers.get('strict-transport-security')).toBeNull(); // origem http (local)
  });

  it('sem sessão, NENHUMA rota de dados responde (negação por padrão); as rotas de acesso inexistem fora do modo sessao', async () => {
    const a = await ambiente();
    for (const rota of [
      '/api/sessao',
      '/api/pedidos',
      '/api/financeiro/contas',
      '/api/conversas',
      '/api/agentes',
      '/api/acesso/aparelhos',
    ])
      expect((await a.chamar('GET', rota)).status, rota).toBe(401);
    const dev = await ambiente({ AUTH_MODE: 'dev' });
    expect(
      (
        await dev.chamar(
          'POST',
          '/api/acesso/passkey/entrada/opcoes',
          {},
          { 'x-dev-usuario': 'dona' },
        )
      ).status,
    ).toBe(404);
  });
});

describe('gerenciamento: aparelhos, sessões, convites e revogações', () => {
  async function logada(ident = 'dona') {
    const a = await ambiente();
    const aut = (await a.cadastrar(await a.convite(ident), undefined, 'Tablet')).aut;
    return { a, aut };
  }

  it('lista só os aparelhos e sessões da PRÓPRIA pessoa e marca o aparelho atual', async () => {
    const { a } = await logada('dona');
    const l = await a.json(await a.chamar('GET', '/api/acesso/aparelhos'));
    expect(l.aparelhos).toHaveLength(1);
    expect(l.aparelhos[0]).toMatchObject({ nome: 'Tablet', este_aparelho: true });
    expect(l.sessoes[0]).toMatchObject({ esta_sessao: true });
    expect(l.confirmada_recentemente).toBe(true);
    expect(JSON.stringify(l)).not.toMatch(/chave_publica|token|hash|credential_id/);
  });

  it('sair e sair-todos encerram a sessão e limpam o cookie; revogar sessão alheia → 404', async () => {
    const { a } = await logada('dona');
    const r = await a.chamar('POST', '/api/acesso/sair', {});
    expect(r.headers.get('set-cookie')).toMatch(/Max-Age=0/);
    expect((await a.sessao()).status).toBe(401);
    const { a: b } = await logada('dona');
    const outra = await b.convite('dev-producao');
    const idAlheio = (await b.db.prepare(`SELECT COUNT(*) AS n FROM sessoes_web`).first<any>()).n;
    expect(idAlheio).toBe(1);
    await b.cadastrar(outra); // logada como dev-producao agora; sessão da dona existe no banco
    const sd = (
      await b.db
        .prepare(
          `SELECT s.id FROM sessoes_web s JOIN usuarios u ON u.id = s.usuario_id WHERE u.identificador = 'dona'`,
        )
        .first<any>()
    ).id;
    expect((await b.chamar('POST', `/api/acesso/sessoes/${sd}/revogar`, {})).status).toBe(404);
    expect((await b.chamar('POST', '/api/acesso/sair-todos', {})).status).toBe(200);
    expect((await b.sessao()).status).toBe(401);
    expect(
      (await b.db.prepare(`SELECT revogada_em FROM sessoes_web WHERE id = ?`).bind(sd).first<any>())
        .revogada_em,
    ).toBeNull(); // a da dona intacta
  });

  it('remover aparelho: exige confirmação recente, nunca o último, e derruba as sessões dele', async () => {
    const { a, aut } = await logada('dona');
    const cels = await a.cadastrar(
      await a
        .json(await a.chamar('POST', '/api/acesso/convites', {}))
        .then((x: any) => x.link.split('#')[1]),
      undefined,
      'Celular',
    );
    const lista = await a.json(await a.chamar('GET', '/api/acesso/aparelhos'));
    const idTablet = lista.aparelhos.find((x: any) => x.nome === 'Tablet').id;
    const idCel = lista.aparelhos.find((x: any) => x.nome === 'Celular').id;
    a.relogio.agora += 11 * MIN; // confirmação (passkey) vencida
    expect((await a.chamar('POST', `/api/acesso/credenciais/${idTablet}/revogar`, {})).status).toBe(
      403,
    );
    expect(
      await a.json(await a.chamar('POST', `/api/acesso/credenciais/${idTablet}/revogar`, {})),
    ).toEqual({ erro: 'CONFIRMAR_DE_NOVO' });
    expect((await a.entrar(cels.aut)).status).toBe(200); // confirma de novo com o celular
    expect((await a.chamar('POST', `/api/acesso/credenciais/${idTablet}/revogar`, {})).status).toBe(
      200,
    );
    expect((await a.entrar(aut)).status).toBe(401); // aparelho removido não entra mais
    expect((await a.chamar('POST', `/api/acesso/credenciais/${idCel}/revogar`, {})).status).toBe(
      409,
    ); // último
    expect((await a.chamar('POST', `/api/acesso/credenciais/inexistente/revogar`, {})).status).toBe(
      404,
    );
  });

  it('convite para OUTRA pessoa: só a proprietária, na própria empresa, usuário existente; Produção só convida a si mesma', async () => {
    const { a } = await logada('dona');
    const ok = await a.chamar('POST', '/api/acesso/convites', { identificador: 'dev-producao' });
    expect(ok.status).toBe(200);
    expect((await a.json(ok)).para).toBe('dev-producao');
    expect(
      (await a.chamar('POST', '/api/acesso/convites', { identificador: 'dona-b' })).status,
    ).toBe(404); // outra empresa
    expect(
      (await a.chamar('POST', '/api/acesso/convites', { identificador: 'nao-existe' })).status,
    ).toBe(404);
    expect(
      (await a.chamar('POST', '/api/acesso/convites', { identificador: 'inativa' })).status,
    ).toBe(404);
    const { a: p } = await logada('dev-producao');
    expect((await p.chamar('POST', '/api/acesso/convites', { identificador: 'dona' })).status).toBe(
      403,
    );
    expect((await p.chamar('POST', '/api/acesso/convites', {})).status).toBe(200); // a si mesma
    expect(
      (await p.chamar('POST', '/api/acesso/convites', { identificador: 'dona', extra: 1 } as any))
        .status,
    ).toBe(400);
  });

  it('no máximo 3 convites abertos por pessoa; emitir exige passkey confirmada nos últimos 10 min', async () => {
    const { a, aut } = await logada('dona');
    for (let i = 0; i < 3; i++)
      expect((await a.chamar('POST', '/api/acesso/convites', {})).status).toBe(200);
    expect((await a.chamar('POST', '/api/acesso/convites', {})).status).toBe(409);
    a.relogio.agora += 16 * MIN; // convites expiram; confirmação vence
    expect((await a.chamar('POST', '/api/acesso/convites', {})).status).toBe(403);
    expect((await a.entrar(aut)).status).toBe(200);
    expect((await a.chamar('POST', '/api/acesso/convites', {})).status).toBe(200);
  });

  it('a proprietária revoga TUDO de outra pessoa (sessões, aparelhos, convites); não a si mesma; Produção não pode', async () => {
    const a = await ambiente();
    const dona = (await a.cadastrar(await a.convite('dona'))).aut;
    const cookieDona = a.getCookie();
    await a.cadastrar(await a.convite('dev-producao'));
    const cookieProd = a.getCookie();
    expect((await a.chamar('POST', '/api/acesso/usuarios/dona/revogar-tudo', {})).status).toBe(403); // Produção
    a.setCookie(cookieDona);
    await a.convite('dev-producao');
    expect((await a.chamar('POST', '/api/acesso/usuarios/dona/revogar-tudo', {})).status).toBe(400);
    expect((await a.chamar('POST', '/api/acesso/usuarios/dona-b/revogar-tudo', {})).status).toBe(
      404,
    );
    expect(
      (await a.chamar('POST', '/api/acesso/usuarios/dev-producao/revogar-tudo', {})).status,
    ).toBe(200);
    a.setCookie(cookieProd);
    expect((await a.sessao()).status).toBe(401);
    expect(
      (
        await a.db
          .prepare(
            `SELECT COUNT(*) AS n FROM credenciais_acesso c JOIN usuarios u ON u.id = c.usuario_id WHERE u.identificador = 'dev-producao' AND c.revogada_em IS NULL`,
          )
          .first<any>()
      ).n,
    ).toBe(0);
    expect(
      (
        await a.db
          .prepare(
            `SELECT COUNT(*) AS n FROM convites_acesso c JOIN usuarios u ON u.id = c.usuario_id WHERE u.identificador = 'dev-producao' AND c.revogado_em IS NULL AND c.usado_em IS NULL`,
          )
          .first<any>()
      ).n,
    ).toBe(0);
    expect(dona).toBeTruthy();
  });
});

describe('segredos: só hash no banco, nada em logs, auditoria sem segredo', () => {
  it('nenhuma tabela guarda o token da sessão, o convite ou o desafio em claro; logs não os contêm', async () => {
    const espioes = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'error'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'info'),
    ];
    const a = await ambiente();
    const t = await a.convite('dona');
    const { aut, opcoes } = await a.cadastrar(t);
    const tokenSessao = a.getCookie().split('=')[1]!;
    await a.entrar(aut);
    const tokenSessao2 = a.getCookie().split('=')[1]!;
    await a.chamar('POST', '/api/acesso/convites', {});
    const tabelas = [
      'sessoes_web',
      'convites_acesso',
      'desafios_acesso',
      'credenciais_acesso',
      'acesso_usuarios',
      'auditoria',
      'tentativas_acesso',
    ];
    let tudo = '';
    for (const t2 of tabelas)
      tudo += JSON.stringify((await a.db.prepare(`SELECT * FROM ${t2}`).all()).results);
    for (const segredo of [t, tokenSessao, tokenSessao2]) expect(tudo).not.toContain(segredo);
    expect(tudo).toContain('token_hash');
    // o desafio é público por natureza (vai ao cliente), mas o token/convite/cookie jamais aparece em log
    const logs = JSON.stringify(espioes.flatMap((e) => e.mock.calls));
    for (const segredo of [t, tokenSessao, tokenSessao2]) expect(logs).not.toContain(segredo);
    expect(opcoes.challenge).toBeTruthy();
    const aud = (
      await a.db.prepare(`SELECT acao FROM auditoria WHERE fonte = 'acesso'`).all<any>()
    ).results.map((x) => x.acao);
    expect(aud).toEqual(
      expect.arrayContaining([
        'acesso.aparelho.cadastrado',
        'acesso.entrada',
        'acesso.convite.emitido',
      ]),
    );
  });

  it('o banco guarda SÓ a chave pública (SPKI/COSE) da passkey e o hash dos segredos', async () => {
    const a = await ambiente();
    await a.cadastrar(await a.convite('dona'));
    const c = await a.db.prepare(`SELECT * FROM credenciais_acesso`).first<any>();
    expect(Object.keys(c).sort()).toEqual(
      [
        'chave_publica',
        'contador',
        'credential_id',
        'criada_em',
        'id',
        'multi_dispositivo',
        'nome',
        'revogada_em',
        'transportes',
        'ultimo_uso_em',
        'usuario_id',
      ].sort(),
    );
    const h = await a.db.prepare(`SELECT token_hash FROM sessoes_web`).first<any>();
    expect(h.token_hash).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe('modo sessao: configuração fail-closed e Cloudflare Access desativado', () => {
  const base = {
    DB: {} as D1Database,
    APP_ENV: 'staging',
    AUTH_MODE: 'sessao',
    AMBIENTE_TESTE_REMOTO: '1',
    ACESSO_ORIGEM: 'https://encanta-doces-teste.exemplo.workers.dev',
    AI_PROVIDER: 'nenhum',
  } as Partial<Env>;
  it('aceita staging de testes com origem https exata; cookie __Host- seguro; RP ID = host', () => {
    const r = validarConfiguracao(base);
    expect(r.ok).toBe(true);
    if (r.ok)
      expect(r.config.acessoWeb).toEqual({
        origem: 'https://encanta-doces-teste.exemplo.workers.dev',
        rpId: 'encanta-doces-teste.exemplo.workers.dev',
        rpNome: 'Encanta Doces — TESTES',
        cookieSeguro: true,
      });
  });
  it.each([
    ['produção', { APP_ENV: 'production' }],
    ['staging sem declarar ambiente de testes', { AMBIENTE_TESTE_REMOTO: undefined }],
    ['origem ausente', { ACESSO_ORIGEM: undefined }],
    ['origem http fora do local', { ACESSO_ORIGEM: 'http://exemplo.workers.dev' }],
    ['origem com caminho', { ACESSO_ORIGEM: 'https://exemplo.workers.dev/app' }],
    ['origem com porta', { ACESSO_ORIGEM: 'https://exemplo.workers.dev:8443' }],
    ['origem localhost em staging', { ACESSO_ORIGEM: 'http://localhost:5173' }],
    ['origem por IP', { ACESSO_ORIGEM: 'https://10.0.0.1' }],
    ['RP ID de outro host', { ACESSO_RP_ID: 'evil.example' }],
    ['rede local de testes junto', { TESTE_REDE_LOCAL: '1', CODIGO_ACESSO_TESTE: '12345678' }],
  ])('recusa: %s', (_n, extra) => {
    expect(validarConfiguracao({ ...base, ...(extra as Partial<Env>) }).ok).toBe(false);
  });
  it('em execução local (development/test) a origem http://localhost é aceita e o cookie não exige Secure', () => {
    const r = validarConfiguracao({
      DB: {} as D1Database,
      APP_ENV: 'development',
      AUTH_MODE: 'sessao',
      ACESSO_ORIGEM: 'http://localhost:5173',
      AI_PROVIDER: 'nenhum',
    });
    expect(r.ok && r.config.acessoWeb?.cookieSeguro).toBe(false);
  });
  it('o Cloudflare Access fica DESATIVADO: AUTH_MODE=access é recusado sem a habilitação explícita (decisão D1)', () => {
    const acesso = {
      DB: {} as D1Database,
      APP_ENV: 'staging',
      AUTH_MODE: 'access',
      AMBIENTE_TESTE_REMOTO: '1',
      ACCESS_TEAM_DOMAIN: 'encanta.cloudflareaccess.com',
      ACCESS_AUD: 'a'.repeat(64),
      ACESSO_USUARIOS: 'a@x.com=dona',
      AI_PROVIDER: 'nenhum',
    } as Partial<Env>;
    const r = validarConfiguracao(acesso);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erros.join(' ')).toMatch(/DESATIVADO.*D1/);
    expect(validarConfiguracao({ ...acesso, ACCESS_LEGADO_HABILITADO: '1' }).ok).toBe(true);
  });
  it('o wrangler do ambiente remoto usa AUTH_MODE=sessao (não access) e não traz origem nem segredos', async () => {
    const { readFileSync } = await import('node:fs');
    const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
    const bloco = toml.slice(toml.indexOf('[env.remoto-teste]'));
    expect(bloco).toMatch(/AUTH_MODE = "sessao"/);
    expect(bloco).not.toMatch(/AUTH_MODE = "access"|ACCESS_LEGADO_HABILITADO/);
  });
});

describe('ferramenta do operador (recuperação sem contornar a autenticação)', () => {
  const script = fileURLToPath(new URL('../../../scripts/acesso/operador.mjs', import.meta.url));
  const rodar = (...args: string[]) =>
    JSON.parse(execFileSync('node', [script, ...args], { encoding: 'utf8' }));

  it('convite do operador: só o HASH vai ao SQL; o link funciona uma vez; o usuário/perfil vêm do banco', async () => {
    const a = await ambiente();
    const r = rodar('convite', '--usuario', 'dona', '--origem', ORIGEM);
    const token = r.link.split('#')[1];
    expect(r.sql).not.toContain(token);
    expect(r.link).toMatch(/^http:\/\/localhost:5173\/convite#[A-Za-z0-9_-]{43}$/);
    // a emissão usa o relógio real: ajusta o relógio do teste para dentro da validade
    a.relogio.agora = Date.now();
    await a.db.prepare(r.sql).run();
    const { ver } = await a.cadastrar(token);
    expect(ver!.status).toBe(200);
    expect(await a.json(await a.sessao())).toMatchObject({
      usuario: 'dona',
      perfil: 'proprietaria',
    });
    expect((await a.cadastrar(token)).op.status).toBe(404); // uso único
  });

  it('usuário inexistente/inativo não gera convite; entradas maliciosas são recusadas pelo script', async () => {
    const a = await ambiente();
    const r = rodar('convite', '--usuario', 'inativa', '--origem', ORIGEM);
    await a.db.prepare(r.sql).run();
    expect((await a.db.prepare(`SELECT COUNT(*) AS n FROM convites_acesso`).first<any>()).n).toBe(
      0,
    );
    for (const ruim of ["x'; DROP TABLE usuarios;--", 'a b', '']) {
      expect(() =>
        execFileSync('node', [script, 'convite', '--usuario', ruim, '--origem', ORIGEM], {
          stdio: 'pipe',
        }),
      ).toThrow();
    }
    expect(() =>
      execFileSync(
        'node',
        [script, 'convite', '--usuario', 'dona', '--origem', 'http://exemplo.com'],
        { stdio: 'pipe' },
      ),
    ).toThrow();
    expect(() =>
      execFileSync(
        'node',
        [script, 'convite', '--usuario', 'dona', '--origem', ORIGEM, '--minutos', '999'],
        { stdio: 'pipe' },
      ),
    ).toThrow();
  });

  it('RECUPERAÇÃO com os dois aparelhos perdidos: revoga tudo, aparelhos antigos não entram mais, só o NOVO convite do operador recadastra', async () => {
    const a = await ambiente();
    const tablet = (await a.cadastrar(await a.convite('dona'), undefined, 'Tablet')).aut;
    const cookieAntigo = a.getCookie();
    const celular = (
      await a.cadastrar(
        await a
          .json(await a.chamar('POST', '/api/acesso/convites', {}))
          .then((x: any) => x.link.split('#')[1]),
        undefined,
        'Celular',
      )
    ).aut;
    // (os dois aparelhos foram perdidos) → operador revoga tudo
    await a.db.exec(rodar('revogar-tudo', '--usuario', 'dona').sql.replace(/\n/g, ' '));
    for (const aut of [tablet, celular]) expect((await a.entrar(aut)).status).toBe(401);
    a.setCookie(cookieAntigo);
    expect((await a.sessao()).status).toBe(401);
    // não existe caminho sem convite: cadastrar sem convite válido é impossível
    expect(
      (
        await a.chamar('POST', '/api/acesso/passkey/registro/opcoes', {
          convite: 'B'.repeat(43),
          aparelho: 'x',
        })
      ).status,
    ).toBe(404);
    // novo convite do operador → novo aparelho
    a.relogio.agora = Date.now();
    const novo = rodar('convite', '--usuario', 'dona', '--origem', ORIGEM);
    await a.db.prepare(novo.sql).run();
    expect((await a.cadastrar(novo.link.split('#')[1], undefined, 'Tablet novo')).ver!.status).toBe(
      200,
    );
    expect((await a.sessao()).status).toBe(200);
    const aud = (
      await a.db.prepare(`SELECT acao FROM auditoria WHERE acao = 'acesso.revogar_tudo'`).all<any>()
    ).results;
    expect(aud).toHaveLength(1);
  });
});

describe('plano gratuito: consultas ao D1 por requisição (50 por invocação)', () => {
  it('cada operação de acesso gasta poucas consultas (autenticar uma requisição = 1)', async () => {
    const { contarD1 } = await import('../src/db/contador');
    const a = await ambiente();
    const aut = (await a.cadastrar(await a.convite('dona'))).aut;
    const cookie = a.getCookie();
    const medir = async (acao: () => Promise<unknown>): Promise<number> => {
      const c = contarD1(a.env.DB);
      const original = a.env.DB;
      (a.env as { DB: D1Database }).DB = c.db;
      try {
        await acao();
      } finally {
        (a.env as { DB: D1Database }).DB = original;
      }
      return c.total();
    };
    // /api/sessao = 1 (autenticação) + 1 (fuso da empresa) + 1 (nome de exibição, migração 0049);
    // sem regravar o último uso (< 10 min). Orçamento do plano gratuito: 50 por invocação.
    expect(await medir(() => a.sessao())).toBeLessThanOrEqual(3);
    // entrada: limitador, desafio, credencial, claim, contador, revogação, nome, sessão, auditoria
    const op = await a.json(await a.chamar('POST', '/api/acesso/passkey/entrada/opcoes', {}));
    const resp = await aut.entrar({ challenge: op.opcoes.challenge });
    const entrada = await medir(() =>
      a.chamar('POST', '/api/acesso/passkey/entrada/verificar', { resposta: resp }),
    );
    expect(entrada).toBeLessThanOrEqual(12);
    a.setCookie(cookie);
    expect(await medir(() => a.chamar('GET', '/api/acesso/aparelhos'))).toBeLessThanOrEqual(4);
  });
});
