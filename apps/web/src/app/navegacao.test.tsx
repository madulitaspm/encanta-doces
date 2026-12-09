import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  criarApiFalsa,
  FIXTURE_PERFIS,
  irPara,
  renderizarApp,
  SENTINELA,
  USUARIOS_DEV,
  linkDaConta,
  violacoesAxe,
} from '../testes/apoio';
import { dividirBarra, MAX_BARRA, Navegacao, type ItemMenu } from './Navegacao';
import { decidirAcesso, itensDoMenu, ROTAS } from './rotas';
import { podeTodas } from '../sessao/permissoes';
import { montarMenuLateral } from './menuLateral';

const entrar = async (usuario: string) =>
  userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);

const sessaoDe = (perfil: keyof typeof FIXTURE_PERFIS) => ({
  usuario: 'x',
  perfil,
  empresa: 'e',
  permissoes: FIXTURE_PERFIS[perfil],
  fuso: 'America/Sao_Paulo',
});

describe('menu e rotas derivados das permissões (03A-6)', () => {
  const MENU_ESPERADO = {
    proprietaria: [
      'minha-empresa',
      'central',
      'pedidos',
      'financeiro',
      'receitas',
      'producao',
      'planner',
      'precificacao',
      'atendimento',
      'conteudo',
      'materiais',
      'copy',
      'atelie',
      'comercial',
      'caderneta',
      'metas',
      'memoria',
      'usuarios',
      'vendas',
      'compras',
      'fechamentos',
      'estoque',
      'conselho',
      'informar',
      'sessao',
      'preferencias',
    ],
    producao: [
      'minha-empresa',
      'pedidos',
      'receitas',
      'producao',
      'planner',
      'memoria',
      'vendas',
      'compras',
      'estoque',
      'conselho',
      'informar',
      'sessao',
      'preferencias',
    ],
    atendimento: [
      'minha-empresa',
      'pedidos',
      'atendimento',
      'memoria',
      'vendas',
      'sessao',
      'preferencias',
    ],
    marketing: [
      'minha-empresa',
      'conteudo',
      'materiais',
      'copy',
      'atelie',
      'memoria',
      'sessao',
      'preferencias',
    ],
  } as const;

  it.each(Object.keys(MENU_ESPERADO) as (keyof typeof MENU_ESPERADO)[])(
    'o menu de %s deriva só das permissões reais (Política A) e na ordem do protótipo',
    (perfil) => {
      expect(itensDoMenu(sessaoDe(perfil)).map((r) => r.id)).toEqual(MENU_ESPERADO[perfil]);
    },
  );

  it('o menu nunca lista rota de fase futura', () => {
    expect(ROTAS.filter((r) => r.status === 'fase-futura').every((r) => !r.noMenu)).toBe(true);
  });

  describe.each(['proprietaria', 'producao', 'atendimento', 'marketing'] as const)(
    'perfil %s',
    (perfil) => {
      it.each(ROTAS.filter((r) => r.status === 'ativa' && r.id === 'informar'))(
        'acesso direto a $caminho segue a permissão real',
        (rota) => {
          const esperado = podeTodas(sessaoDe(perfil), rota.exige) ? 'permitido' : 'negado';
          expect(decidirAcesso(rota.caminho, sessaoDe(perfil))).toBe(esperado);
        },
      );
    },
  );

  it('endereço desconhecido é "inexistente", inclusive com variações de caminho', () => {
    const s = sessaoDe('proprietaria');
    for (const c of [
      '/nao-existe',
      '/central/../financeiro',
      '/Central',
      '//central',
      '/central.html',
    ])
      expect(decidirAcesso(c, s), c).toBe('inexistente');
    expect(decidirAcesso('/central/', s)).toBe('permitido');
    expect(decidirAcesso('/central?x=1#y', s)).toBe('permitido');
  });
});

describe('rota restrita digitada na barra de endereço (03A-6)', () => {
  it.each([
    ['dev-atendimento', '/financeiro'],
    ['dev-atendimento', '/central'],
    ['dev-marketing', '/pedidos'],
    ['dev-producao', '/financeiro'],
    ['dev-producao', '/central'],
  ])(
    '%s em %s: "Sem permissão", sem requisição de dados e sem nome da área',
    async (usuario, caminho) => {
      irPara(caminho);
      const api = criarApiFalsa();
      renderizarApp(api);
      await entrar(usuario);
      expect(await screen.findByRole('heading', { name: 'Sem permissão' })).toBeInTheDocument();
      expect(api.chamadas.map((c) => c.caminho)).toEqual(['/api/sessao']);
      expect(screen.queryByRole('heading', { name: /Financeiro|Central/ })).toBeNull();
    },
  );

  it.each([
    ['dev-atendimento', '/informar'],
    ['dev-marketing', '/informar'],
  ])('%s em %s: "Sem permissão" e nenhuma requisição de dados', async (usuario, caminho) => {
    irPara(caminho);
    const api = criarApiFalsa();
    renderizarApp(api);
    await entrar(usuario);
    expect(await screen.findByRole('heading', { name: 'Sem permissão' })).toBeInTheDocument();
    expect(api.chamadas.map((c) => c.caminho)).toEqual(['/api/sessao']);
  });

  it('endereço inexistente mostra "Página não encontrada"', async () => {
    irPara('/qualquer-coisa');
    renderizarApp(criarApiFalsa());
    await entrar('dev-proprietaria');
    expect(
      await screen.findByRole('heading', { name: 'Página não encontrada' }),
    ).toBeInTheDocument();
  });

  it('o botão Voltar do navegador reavalia a permissão', async () => {
    const api = criarApiFalsa();
    renderizarApp(api);
    await entrar('dev-atendimento');
    await screen.findByRole('heading', { name: 'Minha empresa' });
    window.history.pushState(null, '', '/financeiro');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(await screen.findByRole('heading', { name: 'Sem permissão' })).toBeInTheDocument();
    window.history.back();
    await new Promise((r) => setTimeout(r, 20));
  });
});

describe('Minha empresa por perfil sem permissão alguma de leitura', () => {
  it.each(['dev-marketing'])(
    '%s: página inteira "Sem permissão" e nenhuma consulta',
    async (usuario) => {
      const api = criarApiFalsa();
      renderizarApp(api);
      await entrar(usuario);
      expect(await screen.findByText(/Sem permissão\./)).toBeInTheDocument();
      expect(api.chamadas.map((c) => c.caminho)).toEqual(['/api/sessao']);
      expect(USUARIOS_DEV[usuario]).toBeDefined();
    },
  );

  it('dev-atendimento: só o painel de pedidos (permissão pedidos:ler); sem indicadores, produção, aprovações nem nome de cliente', async () => {
    const api = criarApiFalsa();
    renderizarApp(api);
    await entrar('dev-atendimento');
    expect(await screen.findByRole('heading', { name: 'Pedidos do dia' })).toBeInTheDocument();
    await screen.findByText(/Nenhum pedido|Pedido #/);
    const caminhos = api.chamadas.map((c) => c.caminho.split('?')[0]);
    expect(new Set(caminhos)).toEqual(new Set(['/api/sessao', '/api/pedidos']));
    expect(screen.queryByRole('heading', { name: 'Financeiro do mês' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Produção' })).toBeNull();
    expect(document.body.textContent).not.toContain(SENTINELA.cliente);
  });
});

describe('navegação e foco', () => {
  it('trocar de página atualiza URL, título e leva o foco ao conteúdo', async () => {
    renderizarApp(criarApiFalsa());
    await entrar('dev-proprietaria');
    await screen.findByRole('heading', { name: 'Minha empresa' });
    expect(document.title).toBe('Minha empresa — Encanta Doces');
    await userEvent.click(screen.getByRole('link', { name: /Configurações/ }));
    expect(window.location.pathname).toBe('/preferencias');
    expect(document.title).toBe('Preferências — Encanta Doces');
    expect(document.getElementById('conteudo')).toHaveFocus();
  });

  it('item atual do menu é marcado com aria-current', async () => {
    renderizarApp(criarApiFalsa());
    await entrar('dev-proprietaria');
    await screen.findByRole('heading', { name: 'Minha empresa' });
    expect(screen.getByRole('link', { name: /Minha empresa/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(await linkDaConta(/Minha sessão/)).not.toHaveAttribute('aria-current');
  });

  it('teclado: o primeiro Tab leva ao "Pular para o conteúdo"; Enter em um link navega', async () => {
    renderizarApp(criarApiFalsa());
    await entrar('dev-proprietaria');
    await screen.findByRole('heading', { name: 'Minha empresa' });
    (document.activeElement as HTMLElement | null)?.blur();
    await userEvent.tab();
    expect(screen.getByRole('link', { name: 'Pular para o conteúdo' })).toHaveFocus();
    (await linkDaConta(/Minha sessão/)).focus();
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByRole('heading', { name: 'Minha sessão' })).toBeInTheDocument();
  });

  it('link com tecla modificadora não é interceptado (abrir em nova aba continua funcionando)', async () => {
    renderizarApp(criarApiFalsa());
    await entrar('dev-proprietaria');
    await screen.findByRole('heading', { name: 'Minha empresa' });
    const usuario = userEvent.setup();
    await usuario.keyboard('{Control>}');
    await usuario.click(screen.getByRole('link', { name: /Configurações/ }));
    await usuario.keyboard('{/Control}');
    expect(window.location.pathname).toBe('/');
  });
});

describe('menu com barra inferior e "Mais"', () => {
  const itens: ItemMenu[] = ['A', 'B', 'C', 'D', 'E', 'F'].map((t) => ({
    id: t,
    caminho: `/${t.toLowerCase()}`,
    titulo: `Tela ${t}`,
  }));

  it('telas largas listam todos os itens; estreitas mostram 3 e "Mais" com os demais', () => {
    expect(dividirBarra(itens, false).extras).toHaveLength(0);
    const e = dividirBarra(itens, true);
    expect(e.visiveis).toHaveLength(MAX_BARRA - 1);
    expect(e.extras).toHaveLength(itens.length - (MAX_BARRA - 1));
    expect(dividirBarra(itens.slice(0, MAX_BARRA), true).extras).toHaveLength(0);
  });

  it('"Mais" abre e fecha por clique e por Escape, devolvendo o foco ao botão', async () => {
    render(<Navegacao itens={itens} atual="/a" compacto />);
    const mais = screen.getByRole('button', { name: 'Mais' });
    expect(mais).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(mais);
    expect(mais).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Tela F' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    expect(mais).toHaveAttribute('aria-expanded', 'false');
    expect(mais).toHaveFocus();
  });

  it('escolher um item do "Mais" fecha o menu', async () => {
    render(<Navegacao itens={itens} atual="/a" compacto />);
    await userEvent.click(screen.getByRole('button', { name: 'Mais' }));
    await userEvent.click(screen.getByRole('link', { name: 'Tela E' }));
    expect(screen.getByRole('button', { name: 'Mais' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('sem excedente, não há botão "Mais"', () => {
    render(<Navegacao itens={itens.slice(0, 3)} atual="/a" compacto />);
    expect(screen.queryByRole('button', { name: 'Mais' })).toBeNull();
  });

  it('o menu não tem violações de acessibilidade (aberto e fechado)', async () => {
    const { container } = render(<Navegacao itens={itens} atual="/a" compacto />);
    expect(await violacoesAxe(container)).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Mais' }));
    expect(await violacoesAxe(container)).toEqual([]);
    expect(within(container).getAllByRole('navigation')).toHaveLength(1);
  });
});

describe('acessibilidade da aplicação completa (axe, por perfil e tela)', () => {
  it.each(['dev-proprietaria', 'dev-producao', 'dev-atendimento', 'dev-marketing'])(
    '%s: Minha empresa, sessão, preferências e área restrita',
    async (usuario) => {
      const api = criarApiFalsa();
      const { container } = renderizarApp(api);
      await entrar(usuario);
      await screen.findByRole('heading', { level: 1 });
      await new Promise((r) => setTimeout(r, 30));
      expect(await violacoesAxe(container)).toEqual([]);
      for (const nome of [/Minha sessão/, /Preferências/]) {
        await userEvent.click(await linkDaConta(nome));
        await screen.findByRole('heading', { level: 1 });
        expect(await violacoesAxe(container)).toEqual([]);
      }
      window.history.pushState(null, '', '/financeiro');
      window.dispatchEvent(new PopStateEvent('popstate'));
      await screen.findByRole('heading', { level: 1 });
      expect(await violacoesAxe(container)).toEqual([]);
    },
  );
});

describe('Conselho expansível no menu lateral', () => {
  it('Proprietária vê os sete Guardiões com nome curto; Produção só o dela; os demais, nenhum', () => {
    const filhos = (p: keyof typeof FIXTURE_PERFIS) =>
      montarMenuLateral(sessaoDe(p))
        .find((i) => i.id === 'conselho')
        ?.filhos?.map((f) => f.titulo);
    expect(filhos('proprietaria')).toEqual([
      'Tábula',
      'Alquimista',
      'Confeiteiro',
      'Guardião do Tesouro',
      'Mensageiro',
      'Criativo',
      'Estrategista',
      'Sábio',
    ]);
    expect(filhos('producao')).toEqual(['Confeiteiro']);
  });

  it('o botão abre e fecha a lista e os subitens levam à sala do Guardião', async () => {
    const itens: ItemMenu[] = [
      {
        id: 'conselho',
        caminho: '/conselho',
        titulo: 'Conselho',
        filhos: [{ id: 'c-p', caminho: '/conselho/planner', titulo: 'Sábio' }],
      },
    ];
    const { container } = render(<Navegacao itens={itens} atual="/x" compacto={false} />);
    const botao = screen.getByRole('button', { name: 'Expandir Conselho' });
    expect(botao).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(botao);
    expect(screen.getByRole('button', { name: 'Recolher Conselho' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByRole('link', { name: 'Sábio' })).toHaveAttribute(
      'href',
      '/conselho/planner',
    );
    expect(await violacoesAxe(container)).toEqual([]);
  });
});
