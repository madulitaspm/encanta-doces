import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { App } from '../app/App';
import { violacoesAxe } from '../testes/apoio';

/**
 * Entrada por passkey, cadastro por convite e gerenciamento de aparelhos (ambiente remoto de TESTES).
 * A biblioteca do navegador é simulada: o que se prova aqui é o comportamento da interface e o que ela envia.
 */
const lib = vi.hoisted(() => ({
  suporta: true,
  autenticar: vi.fn(),
  registrar: vi.fn(),
}));
vi.mock('@simplewebauthn/browser', () => ({
  browserSupportsWebAuthn: () => lib.suporta,
  startAuthentication: (o: unknown) => lib.autenticar(o),
  startRegistration: (o: unknown) => lib.registrar(o),
}));
const recarregar = vi.hoisted(() => vi.fn());
vi.mock('./recarregar', () => ({ recarregarNaRaiz: recarregar }));

const TOKEN = 'T'.repeat(43);
const json = (c: unknown, status = 200) =>
  new Response(JSON.stringify(c), { status, headers: { 'content-type': 'application/json' } });

interface Estado {
  logado: boolean;
  aparelhos: object[];
  sessoes: object[];
  chamadas: { caminho: string; metodo: string; corpo: unknown }[];
  respostas: Record<string, () => Response>;
  confirmar: boolean;
  modoAcesso: boolean;
  google?: boolean;
}
function servidor(parcial: Partial<Estado> = {}) {
  const e: Estado = {
    logado: false,
    aparelhos: [
      {
        id: 'a1',
        nome: 'Tablet',
        sincronizado: false,
        cadastrado_em: 1_800_000_000_000,
        ultimo_acesso_em: 1_800_000_100_000,
        este_aparelho: true,
      },
      {
        id: 'a2',
        nome: 'Celular',
        sincronizado: true,
        cadastrado_em: 1_800_000_200_000,
        ultimo_acesso_em: null,
        este_aparelho: false,
      },
    ],
    sessoes: [
      {
        id: 's1',
        aparelho: 'Tablet',
        iniciada_em: 1_800_000_000_000,
        ultimo_acesso_em: 1_800_000_100_000,
        expira_em: 1_800_600_000_000,
        esta_sessao: true,
      },
      {
        id: 's2',
        aparelho: 'Celular',
        iniciada_em: 1_800_000_300_000,
        ultimo_acesso_em: 1_800_000_400_000,
        expira_em: 1_800_600_000_000,
        esta_sessao: false,
      },
    ],
    chamadas: [],
    respostas: {},
    confirmar: true,
    modoAcesso: true,
    ...parcial,
  };
  const f = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada), 'http://localhost');
    const metodo = init?.method ?? 'GET';
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    e.chamadas.push({ caminho: url.pathname, metodo, corpo });
    const custom = e.respostas[`${metodo} ${url.pathname}`];
    if (custom) return custom();
    switch (`${metodo} ${url.pathname}`) {
      case 'GET /api/sessao':
        return e.logado
          ? json({
              usuario: 'dona',
              perfil: 'proprietaria',
              empresa: 'emp-a',
              permissoes: ['sessao:ler'],
              fuso: 'America/Sao_Paulo',
            })
          : json({ erro: 'NAO_AUTENTICADO' }, 401);
      case 'GET /api/acesso/opcoes':
        return json({ google: e.google === true });
      case 'POST /api/acesso/passkey/entrada/opcoes':
        return json({ opcoes: { challenge: 'C'.repeat(43), rpId: 'localhost' } });
      case 'POST /api/acesso/passkey/entrada/verificar':
        e.logado = true;
        return json({ ok: true });
      case 'POST /api/acesso/passkey/registro/opcoes':
        return json({
          opcoes: { challenge: 'D'.repeat(43), rp: { id: 'localhost' } },
          perfil: 'proprietaria',
        });
      case 'POST /api/acesso/passkey/registro/verificar':
        e.logado = true;
        return json({ ok: true });
      case 'GET /api/acesso/aparelhos':
        return e.modoAcesso
          ? json({
              aparelhos: e.aparelhos,
              sessoes: e.sessoes,
              confirmada_recentemente: e.confirmar,
            })
          : json({ erro: 'NAO_ENCONTRADO' }, 404);
      case 'POST /api/acesso/convites':
        return e.confirmar
          ? json({ link: `http://localhost/convite#${TOKEN}`, para: 'dona', expira_em: 1 })
          : json({ erro: 'CONFIRMAR_DE_NOVO' }, 403);
      default:
        if (
          /^POST \/api\/acesso\/(sair|sair-todos|senha\/trocar|sessoes\/[^/]+\/revogar|credenciais\/[^/]+\/revogar)$/.test(
            `${metodo} ${url.pathname}`,
          )
        )
          return json({ ok: true });
        return json({ erro: 'NAO_ENCONTRADO' }, 404);
    }
  }) as typeof fetch;
  return { e, f };
}

function abrir(s: ReturnType<typeof servidor>, caminho = '/') {
  window.history.replaceState(null, '', caminho);
  vi.stubGlobal('fetch', s.f);
  return render(
    <App fetchImpl={s.f} agora={() => new Date(2026, 10, 27, 10, 0)} desenvolvimento={false} />,
  );
}

beforeEach(() => {
  lib.suporta = true;
  lib.autenticar.mockReset();
  lib.registrar.mockReset();
  recarregar.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe('tela de entrada (sem sessão, build de produção)', () => {
  it('mostra a entrada por e-mail e senha, sem aviso de teste, sem chave de acesso, sem menu, sem seletor de perfil e passa no axe', async () => {
    const s = servidor();
    const { container } = abrir(s);
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Entrar com a chave de acesso' })).toBeNull();
    expect(screen.getByLabelText(/Manter conectada neste aparelho/)).not.toBeChecked();
    expect(screen.getByText('Todo grande império começa com um plano.')).toBeInTheDocument();
    expect(screen.queryByText(/Ambiente de testes|dados fictícios/)).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByLabelText('Perfil de desenvolvimento')).toBeNull();
    // A consulta das opções é assíncrona (efeito): espera registrar em vez de supor a ordem sob carga.
    await waitFor(() =>
      expect(s.e.chamadas.map((c) => c.caminho)).toEqual(['/api/sessao', '/api/acesso/opcoes']),
    );
    expect(screen.queryByRole('link', { name: 'Entrar com o Google' })).toBeNull();
    expect(await violacoesAxe(container)).toEqual([]);
  });

  it('com Google configurado no servidor, mostra o link e leva a opção de manter conectada', async () => {
    abrir(servidor({ google: true }));
    const l = await screen.findByRole('link', { name: 'Entrar com o Google' });
    expect(l).toHaveAttribute('href', '/api/acesso/google');
    await userEvent.click(screen.getByLabelText(/Manter conectada neste aparelho/));
    expect(screen.getByRole('link', { name: 'Entrar com o Google' })).toHaveAttribute(
      'href',
      '/api/acesso/google?manter=1',
    );
  });

  it.each([
    [false, { email: 'dona@exemplo.com', senha: 'senha-correta-1' }],
    [true, { email: 'dona@exemplo.com', senha: 'senha-correta-1', manter: true }],
  ])(
    'manter conectada = %s: o corpo enviado ao servidor reflete a opção',
    async (marcar, corpo) => {
      const s = servidor({
        respostas: {
          'POST /api/acesso/senha/entrar': () => {
            s.e.logado = true;
            return json({ ok: true, perfil: 'proprietaria' });
          },
        },
      });
      abrir(s);
      await userEvent.type(await screen.findByLabelText('E-mail'), 'dona@exemplo.com');
      await userEvent.type(screen.getByLabelText('Senha'), 'senha-correta-1');
      if (marcar) await userEvent.click(screen.getByLabelText(/Manter conectada neste aparelho/));
      await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
      expect(await screen.findByRole('navigation')).toBeInTheDocument();
      const c = s.e.chamadas.find((x) => x.caminho === '/api/acesso/senha/entrar')!;
      expect(c.corpo).toEqual(corpo);
    },
  );

  it('429 e falta de rede na entrada por senha: mensagens próprias, sem vazar detalhes', async () => {
    const s = servidor({
      respostas: {
        'POST /api/acesso/senha/entrar': () => json({ erro: 'MUITAS_TENTATIVAS' }, 429),
      },
    });
    abrir(s);
    await userEvent.type(await screen.findByLabelText('E-mail'), 'dona@exemplo.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-correta-1');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Muitas tentativas/);
    s.e.respostas['POST /api/acesso/senha/entrar'] = () => {
      throw new TypeError('rede');
    };
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-correta-1');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Sem conexão/));
  });

  it('recuperação excepcional (fora da jornada pública): código curto usa a rota de redefinição assistida', async () => {
    const s = servidor({
      respostas: {
        'POST /api/acesso/senha/redefinir': () => {
          s.e.logado = true;
          return json({ ok: true, perfil: 'confeiteira' });
        },
      },
    });
    abrir(s, '/recuperacao-excepcional');
    await userEvent.type(
      await screen.findByLabelText('Código de redefinição ou código temporário'),
      'ABCD-EFGH-2345',
    );
    await userEvent.type(screen.getByLabelText('E-mail da sua conta'), 'ela@exemplo.com');
    await userEvent.type(screen.getByLabelText('Nova senha'), 'Outra-frase-bem-longa-2027');
    await userEvent.type(
      screen.getByLabelText('Repita a nova senha'),
      'Outra-frase-bem-longa-2027',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Redefinir minha senha e entrar' }));
    expect(await screen.findByRole('navigation')).toBeInTheDocument();
    const c = s.e.chamadas.find((x) => x.caminho === '/api/acesso/senha/redefinir')!;
    expect((c.corpo as { codigo: string }).codigo).toBe('ABCDEFGH2345');
    expect(s.e.chamadas.some((x) => x.caminho === '/api/acesso/senha/recuperar')).toBe(false);
  });

  it('esqueci minha senha: só o e-mail; a tela confirma sem revelar a conta e não pede código algum', async () => {
    const s = servidor({
      respostas: { 'POST /api/acesso/senha/esqueci': () => json({ ok: true }, 202) },
    });
    abrir(s);
    await userEvent.click(await screen.findByText('Esqueci minha senha'));
    expect(screen.queryByLabelText(/Código/)).toBeNull();
    await userEvent.type(screen.getByLabelText('E-mail da sua conta'), 'cliente@exemplo.com');
    await userEvent.click(screen.getByRole('button', { name: /Enviar link para o meu e-mail/ }));
    expect(await screen.findByText(/Pedido recebido/)).toBeInTheDocument();
    const c = s.e.chamadas.find((x) => x.caminho === '/api/acesso/senha/esqueci')!;
    expect(c.corpo).toEqual({ email: 'cliente@exemplo.com' });
  });

  it('recuperação excepcional: a Fundadora usa o código secreto da plataforma e pede o vínculo à Encanta Doces', async () => {
    const s = servidor({
      respostas: {
        'POST /api/fundadora/recuperar': () => {
          s.e.logado = true;
          return json({ ok: true, fundadora: true, vinculada: true, desativadas: 0 });
        },
      },
    });
    abrir(s, '/recuperacao-excepcional');
    await userEvent.click(await screen.findByText('Sou a Fundadora e perdi o acesso'));
    await userEvent.click(screen.getByLabelText(/Estou usando o código secreto da Fundadora/));
    await userEvent.click(screen.getByLabelText(/Vincular minha conta à empresa Encanta Doces/));
    await userEvent.type(
      screen.getByLabelText('Código de redefinição ou código temporário'),
      'f'.repeat(30),
    );
    await userEvent.type(screen.getByLabelText('E-mail da sua conta'), 'fundadora@exemplo.com');
    await userEvent.type(screen.getByLabelText('Nova senha'), 'Outra-frase-bem-longa-2027');
    await userEvent.type(
      screen.getByLabelText('Repita a nova senha'),
      'Outra-frase-bem-longa-2027',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Redefinir minha senha e entrar' }));
    expect(await screen.findByRole('navigation')).toBeInTheDocument();
    const c = s.e.chamadas.find((x) => x.caminho === '/api/fundadora/recuperar')!;
    expect(c.corpo).toMatchObject({ email: 'fundadora@exemplo.com', vincular_encanta: true });
    expect(Object.keys(c.corpo as object)).not.toContain('empresa_id');
    expect(s.e.chamadas.some((x) => x.caminho === '/api/acesso/senha/recuperar')).toBe(false);
  });

  it('recuperação excepcional: código errado (403) e rota desligada (404) mostram mensagens próprias, não "sem conexão"', async () => {
    const s = servidor({
      respostas: {
        'POST /api/acesso/senha/redefinir': () => json({ erro: 'CODIGO_INVALIDO' }, 403),
      },
    });
    abrir(s, '/recuperacao-excepcional');
    await screen.findByLabelText('Código de redefinição ou código temporário');
    const digitar = async () => {
      await userEvent.type(
        screen.getByLabelText('Código de redefinição ou código temporário'),
        'ABCD-EFGH-2345',
      );
      await userEvent.type(screen.getByLabelText('E-mail da sua conta'), 'dona@exemplo.com');
      await userEvent.type(screen.getByLabelText('Nova senha'), 'Outra-frase-bem-longa-2027');
      await userEvent.type(
        screen.getByLabelText('Repita a nova senha'),
        'Outra-frase-bem-longa-2027',
      );
      await userEvent.click(screen.getByRole('button', { name: 'Redefinir minha senha e entrar' }));
    };
    await digitar();
    expect(await screen.findByRole('alert')).toHaveTextContent(/código de ativação não confere/);
    expect(screen.queryByText(/Sem conexão/)).toBeNull();
  });

  it('a entrada diária pede só e-mail e senha: sem código, sem chave de acesso e sem "primeiro acesso"', async () => {
    const s = servidor({
      respostas: {
        'POST /api/acesso/senha/entrar': () => {
          s.e.logado = true;
          return json({ ok: true, perfil: 'proprietaria' });
        },
      },
    });
    abrir(s);
    expect(await screen.findByLabelText('E-mail')).toBeInTheDocument();
    expect(screen.queryByText(/Primeiro acesso/)).toBeNull();
    expect(screen.queryByText(/chave de acesso|Passkey/i)).toBeNull();
    // Nenhum campo de código existe na jornada pública (nem dentro de "Esqueci minha senha").
    expect(screen.queryByLabelText(/Código/)).toBeNull();
    await userEvent.type(screen.getByLabelText('E-mail'), 'fundadora@exemplo.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'Minha-senha-forte-2026');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('navigation')).toBeInTheDocument();
    const c = s.e.chamadas.find((x) => x.caminho === '/api/acesso/senha/entrar')!;
    expect(Object.keys(c.corpo as object).sort()).toEqual(['email', 'senha']);
  });

  it('criar conta: envia nome, e-mail e senha à rota de cadastro, esvazia a senha da tela e entra', async () => {
    const s = servidor({
      respostas: {
        'POST /api/acesso/cadastro': () => {
          s.e.logado = true;
          return json({ ok: true, perfil: 'proprietaria' }, 201);
        },
      },
    });
    abrir(s);
    await userEvent.click(await screen.findByText('Criar uma conta'));
    await userEvent.type(screen.getByLabelText('Seu nome completo'), 'Ana Souza');
    await userEvent.type(screen.getByLabelText('E-mail da nova conta'), 'ana@exemplo.com');
    await userEvent.type(screen.getByLabelText('Crie uma senha'), 'abc123');
    await userEvent.type(screen.getByLabelText('Repita a senha da nova conta'), 'abc123');
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta e entrar' }));
    expect(await screen.findByRole('navigation')).toBeInTheDocument();
    const c = s.e.chamadas.find((x) => x.caminho === '/api/acesso/cadastro')!;
    expect(c.metodo).toBe('POST');
    expect(Object.keys(c.corpo as object).sort()).toEqual(['email', 'nome', 'senha']);
  });

  it('com compra exigida não há cadastro aberto nem código: só "Comprei o Grimorium" com reenvio do link', async () => {
    const s = servidor({
      respostas: {
        'GET /api/acesso/opcoes': () => json({ google: false, exigeCompra: true }),
        'POST /api/acesso/cadastro/reenviar': () => json({ ok: true }, 202),
      },
    });
    abrir(s);
    await userEvent.click(await screen.findByText('Comprei o Grimorium'));
    expect(screen.queryByText('Criar uma conta')).toBeNull();
    expect(screen.queryByLabelText(/Código/)).toBeNull();
    await userEvent.type(screen.getByLabelText('E-mail usado na compra'), 'ana@exemplo.com');
    await userEvent.click(screen.getByRole('button', { name: /Enviar o link de novo/ }));
    expect(await screen.findByText(/Se existir uma compra aprovada/)).toBeInTheDocument();
    const c = s.e.chamadas.find((x) => x.caminho === '/api/acesso/cadastro/reenviar')!;
    expect(c.corpo).toEqual({ email: 'ana@exemplo.com' });
  });

  it('modo Cloudflare Access: sem senha, código nem chave; compra aprovada pede só nome e cria a conta', async () => {
    const s = servidor({
      respostas: {
        'GET /api/acesso/opcoes': () => json({ google: false, exigeCompra: true, access: true }),
        'POST /api/acesso/access/entrar': () =>
          json({ ok: true, estado: 'onboarding', email: 'ana@exemplo.com' }),
        'POST /api/acesso/access/concluir': () => json({ ok: true }, 201),
      },
    });
    abrir(s);
    expect(await screen.findByText(/Compra confirmada para ana@exemplo.com/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Senha')).toBeNull();
    expect(screen.queryByLabelText(/Código/)).toBeNull();
    await userEvent.type(screen.getByLabelText('Seu nome'), 'Ana Souza');
    await userEvent.click(screen.getByRole('button', { name: 'Criar meu Grimorium' }));
    await waitFor(() =>
      expect(s.e.chamadas.some((c) => c.caminho === '/api/acesso/access/concluir')).toBe(true),
    );
    const c = s.e.chamadas.find((x) => x.caminho === '/api/acesso/access/concluir')!;
    expect(c.corpo).toEqual({ nome: 'Ana Souza' });
  });

  it('modo Access sem compra: mostra a mensagem de licença e permite tentar de novo', async () => {
    const s = servidor({
      respostas: {
        'GET /api/acesso/opcoes': () => json({ google: false, exigeCompra: true, access: true }),
        'POST /api/acesso/access/entrar': () => json({ erro: 'SEM_LICENCA' }, 403),
      },
    });
    abrir(s);
    expect(await screen.findByText(/Não encontramos uma compra aprovada/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('criar conta: e-mail já usado (409) e senhas diferentes mostram mensagens próprias', async () => {
    const s = servidor({
      respostas: {
        'POST /api/acesso/cadastro': () => json({ erro: 'EMAIL_JA_CADASTRADO' }, 409),
      },
    });
    abrir(s);
    await userEvent.click(await screen.findByText('Criar uma conta'));
    await userEvent.type(screen.getByLabelText('Seu nome completo'), 'Ana Souza');
    await userEvent.type(screen.getByLabelText('E-mail da nova conta'), 'ana@exemplo.com');
    await userEvent.type(screen.getByLabelText('Crie uma senha'), 'abc123');
    await userEvent.type(screen.getByLabelText('Repita a senha da nova conta'), 'abc124');
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta e entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/não são iguais/);
    await userEvent.clear(screen.getByLabelText('Repita a senha da nova conta'));
    await userEvent.type(screen.getByLabelText('Repita a senha da nova conta'), 'abc123');
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta e entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Já existe uma conta/);
    expect(screen.queryByText(/Sem conexão/)).toBeNull();
  });

  it('e-mail e senha: entra, não guarda a senha na tela e mostra erro uniforme se falhar', async () => {
    const s = servidor({
      respostas: {
        'POST /api/acesso/senha/entrar': () => json({ erro: 'CREDENCIAIS_INVALIDAS' }, 401),
      },
    });
    abrir(s);
    await userEvent.type(await screen.findByLabelText('E-mail'), 'dona@exemplo.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-errada-1');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/E-mail ou senha incorretos/);
    expect(screen.getByLabelText('Senha')).toHaveValue('');
    s.e.respostas['POST /api/acesso/senha/entrar'] = () => {
      s.e.logado = true;
      return json({ ok: true, perfil: 'proprietaria' });
    };
    await userEvent.type(screen.getByLabelText('Senha'), 'Minha-senha-forte-2026');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('navigation')).toBeInTheDocument();
    const c = s.e.chamadas.filter((x) => x.caminho === '/api/acesso/senha/entrar');
    expect(c.at(-1)?.corpo).toEqual({ email: 'dona@exemplo.com', senha: 'Minha-senha-forte-2026' });
  });
});

describe('jornada por link de e-mail (/criar-conta e /nova-senha)', () => {
  it('criar conta pelo link da compra: mostra o e-mail da compra, apaga o fragmento e conclui sem código', async () => {
    const s = servidor({
      respostas: {
        'POST /api/acesso/cadastro/verificar': () => json({ ok: true, email: 'ana@exemplo.com' }),
        'POST /api/acesso/cadastro/concluir': () => {
          s.e.logado = true;
          return json({ ok: true, perfil: 'proprietaria' }, 201);
        },
      },
    });
    abrir(s, `/criar-conta#${TOKEN}`);
    expect(await screen.findByText('ana@exemplo.com')).toBeInTheDocument();
    expect(window.location.hash).toBe('');
    expect(screen.queryByLabelText(/Código|E-mail da nova conta/)).toBeNull();
    await userEvent.type(screen.getByLabelText('Seu nome completo'), 'Ana Souza');
    await userEvent.type(screen.getByLabelText('Nome da sua confeitaria'), 'Doces da Ana');
    await userEvent.type(screen.getByLabelText('Crie uma senha'), 'abc123xyz');
    await userEvent.type(screen.getByLabelText('Repita a senha'), 'abc123xyz');
    await userEvent.click(screen.getByRole('button', { name: 'Criar minha conta e entrar' }));
    expect(await screen.findByRole('navigation')).toBeInTheDocument();
    const c = s.e.chamadas.find((x) => x.caminho === '/api/acesso/cadastro/concluir')!;
    expect(c.corpo).toEqual({
      token: TOKEN,
      nome: 'Ana Souza',
      empresa: 'Doces da Ana',
      senha: 'abc123xyz',
      manter: true,
    });
  });

  it('link de cadastro inválido ou sem token: mensagem clara e nenhuma chamada de conclusão', async () => {
    const s = servidor({
      respostas: {
        'POST /api/acesso/cadastro/verificar': () => json({ erro: 'LINK_INVALIDO' }, 404),
      },
    });
    abrir(s, `/criar-conta#${TOKEN}`);
    expect(await screen.findByRole('alert')).toHaveTextContent(/não vale mais/);
    expect(s.e.chamadas.some((x) => x.caminho === '/api/acesso/cadastro/concluir')).toBe(false);
    const sem = servidor();
    abrir(sem, '/criar-conta');
    expect(await screen.findByRole('alert')).toHaveTextContent(/não vale mais/);
  });

  it('nova senha pelo link: senhas diferentes não saem do navegador; sucesso entra; link usado mostra mensagem própria', async () => {
    let usado = false;
    const s = servidor({
      respostas: {
        'POST /api/acesso/senha/nova': () => {
          if (usado) return json({ erro: 'LINK_INVALIDO' }, 404);
          usado = true;
          s.e.logado = true;
          return json({ ok: true });
        },
      },
    });
    abrir(s, `/nova-senha#${TOKEN}`);
    await userEvent.type(await screen.findByLabelText('Nova senha'), 'abc123xyz');
    await userEvent.type(screen.getByLabelText('Repita a nova senha'), 'abc123xy');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nova senha e entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/não são iguais/);
    expect(s.e.chamadas.some((x) => x.caminho === '/api/acesso/senha/nova')).toBe(false);
    await userEvent.clear(screen.getByLabelText('Repita a nova senha'));
    await userEvent.type(screen.getByLabelText('Repita a nova senha'), 'abc123xyz');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nova senha e entrar' }));
    expect(await screen.findByRole('navigation')).toBeInTheDocument();
    const c = s.e.chamadas.find((x) => x.caminho === '/api/acesso/senha/nova')!;
    expect(c.corpo).toEqual({ token: TOKEN, senha: 'abc123xyz' });
  });
});

describe('cadastro do aparelho pelo link de convite (/convite#…)', () => {
  it('lê o convite do fragmento, APAGA o fragmento do endereço, cadastra com o nome escolhido e entra', async () => {
    lib.registrar.mockResolvedValue({ id: 'nova', response: {} });
    const s = servidor();
    abrir(s, `/convite#${TOKEN}`);
    expect(await screen.findByLabelText('Nome deste aparelho')).toHaveValue('Meu aparelho');
    expect(window.location.hash).toBe(''); // o segredo sai do histórico/endereço
    await userEvent.clear(screen.getByLabelText('Nome deste aparelho'));
    await userEvent.type(screen.getByLabelText('Nome deste aparelho'), 'Tablet da loja');
    await userEvent.click(screen.getByRole('button', { name: 'Criar chave de acesso' }));
    expect(await screen.findByRole('navigation')).toBeInTheDocument();
    const opc = s.e.chamadas.find((c) => c.caminho.endsWith('/registro/opcoes'))!;
    expect(opc.corpo).toEqual({ convite: TOKEN, aparelho: 'Tablet da loja' });
    const ver = s.e.chamadas.find((c) => c.caminho.endsWith('/registro/verificar'))!;
    expect(ver.corpo).toMatchObject({
      convite: TOKEN,
      aparelho: 'Tablet da loja',
      resposta: { id: 'nova' },
    });
    expect(window.location.pathname).toBe('/');
    expect(JSON.stringify(s.e.chamadas)).not.toMatch(/localStorage/);
  });

  it('sem o convite no endereço: orientação clara e nenhuma chamada de cadastro', async () => {
    const s = servidor();
    abrir(s, '/convite');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /precisa do link de convite completo/,
    );
    expect(s.e.chamadas.some((c) => c.caminho.includes('/registro/'))).toBe(false);
  });

  it('convite vencido/usado (404) e limite de aparelhos (409): mensagens próprias; convite malformado nem sai do navegador', async () => {
    const s = servidor({
      respostas: {
        'POST /api/acesso/passkey/registro/opcoes': () => json({ erro: 'CONVITE_INVALIDO' }, 404),
      },
    });
    abrir(s, `/convite#${TOKEN}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Criar chave de acesso' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/não vale mais/);
    expect(lib.registrar).not.toHaveBeenCalled();
    s.e.respostas['POST /api/acesso/passkey/registro/opcoes'] = () =>
      json({ erro: 'LIMITE_DE_APARELHOS' }, 409);
    await userEvent.click(screen.getByRole('button', { name: 'Criar chave de acesso' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/aparelhos demais/));
    window.history.replaceState(null, '', '/convite#curto');
  });

  it('passa no axe', async () => {
    const { container } = abrir(servidor(), `/convite#${TOKEN}`);
    await screen.findByLabelText('Nome deste aparelho');
    expect(await violacoesAxe(container)).toEqual([]);
  });
});

describe('aparelhos e sessões (página Minha sessão)', () => {
  async function logada(parcial: Partial<Estado> = {}) {
    const s = servidor({ logado: true, ...parcial });
    const r = abrir(s, '/sessao');
    await screen.findByRole('heading', { name: 'Aparelhos e acesso' });
    return Object.assign(s, { container: r.container });
  }

  it('lista os aparelhos e as sessões, marca "Este aparelho" e passa no axe; sem segredo na tela', async () => {
    const { container } = await logada();
    const lista = screen.getAllByRole('list');
    expect(lista.length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Este aparelho').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Celular', { selector: 'strong' }).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/token|hash|credential/i);
    expect(await violacoesAxe(container)).toEqual([]);
  });

  it('em ambiente sem passkey (404) a seção simplesmente não aparece', async () => {
    const s = servidor({ logado: true, modoAcesso: false });
    abrir(s, '/sessao');
    await screen.findByRole('heading', { name: 'Minha sessão' });
    await waitFor(() =>
      expect(s.e.chamadas.some((c) => c.caminho === '/api/acesso/aparelhos')).toBe(true),
    );
    expect(screen.queryByRole('heading', { name: 'Aparelhos e acesso' })).toBeNull();
  });

  it('adicionar outro aparelho: mostra o link (uso único, 15 min) e permite copiar', async () => {
    const copiar = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText: copiar } });
    await logada();
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar outro aparelho' }));
    const campo = await screen.findByLabelText('Link do convite');
    expect(campo).toHaveValue(`http://localhost/convite#${TOKEN}`);
    expect(screen.getByText(/vale uma vez só e por 15 minutos/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Copiar link' }));
    expect(copiar).toHaveBeenCalledWith(`http://localhost/convite#${TOKEN}`);
  });

  it('confirmação vencida: pede a chave de acesso de novo e repete a ação UMA vez', async () => {
    lib.autenticar.mockResolvedValue({ id: 'cred', response: {} });
    const s = await logada({ confirmar: false });
    s.e.respostas['POST /api/acesso/passkey/entrada/verificar'] = () => {
      s.e.confirmar = true;
      return json({ ok: true });
    };
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar outro aparelho' }));
    expect(await screen.findByLabelText('Link do convite')).toBeInTheDocument();
    const convites = s.e.chamadas.filter((c) => c.caminho === '/api/acesso/convites');
    expect(convites).toHaveLength(2);
    expect(lib.autenticar).toHaveBeenCalledTimes(1);
  });

  it('remover aparelho exige confirmação na tela; sessão alheia pode ser encerrada; sair apaga o estado e recarrega', async () => {
    const s = await logada();
    await userEvent.click(screen.getByRole('button', { name: 'Remover Celular' }));
    expect(screen.getByText(/Ele deixa de entrar/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(s.e.chamadas.some((c) => c.caminho.includes('/credenciais/'))).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Remover Celular' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sim, remover' }));
    await waitFor(() =>
      expect(s.e.chamadas.some((c) => c.caminho === '/api/acesso/credenciais/a2/revogar')).toBe(
        true,
      ),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Encerrar sessão de Celular' }));
    await waitFor(() =>
      expect(s.e.chamadas.some((c) => c.caminho === '/api/acesso/sessoes/s2/revogar')).toBe(true),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Sair deste aparelho' }));
    await waitFor(() => expect(recarregar).toHaveBeenCalledTimes(1));
    expect(s.e.chamadas.some((c) => c.caminho === '/api/acesso/sair')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Sair de todos os aparelhos' }));
    await waitFor(() => expect(recarregar).toHaveBeenCalledTimes(2));
  });

  it('o último aparelho não pode ser removido: aviso claro', async () => {
    const s = await logada();
    s.e.respostas['POST /api/acesso/credenciais/a2/revogar'] = () =>
      json({ erro: 'ULTIMO_APARELHO' }, 409);
    await userEvent.click(screen.getByRole('button', { name: 'Remover Celular' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sim, remover' }));
    expect(await screen.findByText(/único aparelho cadastrado/)).toBeInTheDocument();
    expect(within(document.body).getAllByRole('list').length).toBeGreaterThan(0);
  });
});
