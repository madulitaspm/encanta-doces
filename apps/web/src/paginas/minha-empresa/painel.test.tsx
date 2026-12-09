import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  criarApiFalsa,
  irPara,
  linkDaConta,
  renderizarApp,
  SENTINELA,
  violacoesAxe,
} from '../../testes/apoio';
import { chaveChecklist } from '../../preferencias';

const entrar = (usuario: string) =>
  userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);

async function abrir(usuario: string, api = criarApiFalsa(), props = {}) {
  irPara('/');
  const r = renderizarApp(api, props);
  await entrar(usuario);
  await screen.findByRole('heading', { name: 'Visão geral' });
  return { api, ...r };
}
const menu = () => within(screen.getByRole('navigation', { name: 'Principal' }));
const secao = (nome: string | RegExp) => screen.getByRole('region', { name: nome });

beforeEach(() => {
  window.localStorage.clear();
});

describe('painel principal — estrutura de software com menu lateral', () => {
  it('menu da proprietária: os itens combinados, na ordem, com "em breve" desabilitado (nunca link)', async () => {
    await abrir('dev-proprietaria');
    const itens = [...menu().getAllByRole('listitem')]
      .filter((li) => !li.closest('.menu-sub') && !li.closest('.menu-mais-areas ul'))
      .map((li) => (li.textContent ?? '').replace(/\s+/g, ' ').trim());
    const nomes = itens.map((t) =>
      t
        .replace(/em breve$/, '')
        .replace(/\d+, .*$/, '')
        .replace(/[▸▾].*$/, '')
        .trim(),
    );
    expect(nomes).toEqual([
      'Visão geral',
      'Planner',
      'Pedidos e vendas',
      'Produção',
      'Estoque',
      'Compras',
      'Receitas',
      'Precificação',
      'Financeiro',
      'Metas',
      'Conteúdo',
      'Atendimento',
      'Materiais',
      'Central de aprovações',
      'Conselho',
      // Telas reais fora da lista principal do protótipo ficam em "Mais áreas" (recolhido).
      'Mais áreasVendasCadernetaInteligência comercialEstúdio de copyAteliê dos EncantosFechamentosInformarConfiguraçõesUsuários e acessos',
    ]);
    // Todas as áreas do menu já têm tela: nenhuma fica "em breve".
    expect(menu().queryByText('em breve')).toBeNull();
  });

  it('o menu de cada perfil só lista o que o perfil pode abrir (áreas "em breve" só com a permissão relacionada)', async () => {
    await abrir('dev-producao');
    expect(menu().queryByRole('link', { name: /Financeiro/ })).toBeNull();
    expect(menu().queryByRole('link', { name: /^Central de aprovações/ })).toBeNull();
    expect(menu().getByRole('link', { name: /Estoque/ })).toBeInTheDocument();
    expect(menu().queryByText('Atendimento')).toBeNull(); // sem clientes:ler
  });

  it('saudação por horário (fuso da empresa), data por extenso e perfil, sem nome inventado', async () => {
    await abrir('dev-proprietaria', criarApiFalsa(), {
      agora: () => new Date('2026-12-02T18:00:00Z'), // 15h em São Paulo
    });
    expect(screen.getByText('Boa tarde!')).toBeInTheDocument();
    expect(screen.getByText('quarta-feira, 2 de dezembro de 2026')).toBeInTheDocument();
    expect(screen.getByText(/Perfil: Proprietária/)).toBeInTheDocument();
  });

  it('notificações: contador e link vêm das aprovações pendentes (mesma fonte do menu)', async () => {
    await abrir('dev-proprietaria');
    const sino = await screen.findByRole('button', {
      name: /Notificações, 2 aprovações pendentes/,
    });
    await userEvent.click(sino);
    expect(
      screen.getByRole('link', { name: 'Ver todas as notificações e aprovações' }),
    ).toHaveAttribute('href', '/central');
    expect(await screen.findByText('2 aprovações pendentes')).toBeInTheDocument();
  });

  it('menu da conta leva a Minha sessão e Preferências', async () => {
    await abrir('dev-proprietaria');
    await userEvent.click(await linkDaConta(/Minha sessão/));
    expect(window.location.pathname).toBe('/sessao');
  });
});

describe('busca de telas e áreas (cabeçalho)', () => {
  it('digitar filtra o menu por permissão e Enter abre a primeira tela encontrada', async () => {
    await abrir('dev-proprietaria');
    const campo = screen.getByRole('searchbox', { name: 'Buscar telas e áreas do menu' });
    await userEvent.type(campo, 'estoq');
    const lista = await screen.findByRole('list', { name: 'Telas e áreas encontradas' });
    expect(within(lista).getByRole('link', { name: /Estoque/ })).toHaveAttribute(
      'href',
      '/estoque',
    );
    await userEvent.keyboard('{Enter}');
    expect(window.location.pathname).toBe('/estoque');
    expect(campo).toHaveValue('');
  });

  it('não promete pesquisar dados: nome de cliente ou pedido não acha nada e avisa', async () => {
    await abrir('dev-proprietaria');
    await userEvent.type(screen.getByRole('searchbox'), 'maria da silva');
    expect(await screen.findByText(/Nenhuma tela ou área do menu encontrada/)).toBeInTheDocument();
    expect(
      screen.getByText(/não pesquisa pedidos, clientes nem outros dados/i),
    ).toBeInTheDocument();
  });

  it('resultado respeita permissões: Produção não encontra Financeiro; área "em breve" não é link', async () => {
    await abrir('dev-producao');
    const campo = screen.getByRole('searchbox');
    await userEvent.type(campo, 'financeiro');
    expect(await screen.findByText(/Nenhuma tela ou área do menu encontrada/)).toBeInTheDocument();
    await userEvent.clear(campo);
    await userEvent.type(campo, 'planner');
    const lista = await screen.findByRole('list', { name: 'Telas e áreas encontradas' });
    expect(within(lista).queryByRole('link')).toBeNull();
    expect(lista).toHaveTextContent('em breve');
  });

  it('teclado: seta para baixo vai aos resultados; Escape limpa e devolve o foco ao campo', async () => {
    await abrir('dev-proprietaria');
    const campo = screen.getByRole('searchbox');
    await userEvent.type(campo, 'p');
    await screen.findByRole('list', { name: 'Telas e áreas encontradas' });
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement?.tagName).toBe('A');
    await userEvent.keyboard('{Escape}');
    expect(campo).toHaveValue('');
    expect(campo).toHaveFocus();
  });
});

describe('Resumo do dia e checklist (somente neste aparelho)', () => {
  it('o checklist avisa "Salvo neste aparelho", guarda no aparelho e não escreve no servidor', async () => {
    const { api } = await abrir('dev-proprietaria');
    const bloco = secao('Checklist do dia');
    expect(bloco).toHaveTextContent('Salvo neste aparelho');
    await userEvent.type(within(bloco).getByLabelText('Novo item'), 'Comprar embalagens');
    await userEvent.click(within(bloco).getByRole('button', { name: 'Adicionar' }));
    await userEvent.click(within(bloco).getByRole('checkbox', { name: 'Comprar embalagens' }));
    const chave = chaveChecklist('emp-a', 'dev-proprietaria');
    await waitFor(() =>
      expect(JSON.parse(window.localStorage.getItem(chave) ?? '[]')).toHaveLength(1),
    );
    expect(JSON.parse(window.localStorage.getItem(chave) ?? '[]')[0]).toMatchObject({
      texto: 'Comprar embalagens',
      feito: true,
    });
    expect(api.chamadas.every((c) => c.metodo === 'GET')).toBe(true);
  });

  it('a lista volta quando a página é aberta de novo e não aparece para outro usuário do mesmo aparelho', async () => {
    window.localStorage.setItem(
      chaveChecklist('emp-a', 'dev-proprietaria'),
      JSON.stringify([{ id: 'a1', texto: 'Ligar para o fornecedor', feito: false }]),
    );
    const { unmount } = await abrir('dev-proprietaria');
    expect(await screen.findByText('Ligar para o fornecedor')).toBeInTheDocument();
    unmount();
    await abrir('dev-producao');
    expect(screen.queryByText('Ligar para o fornecedor')).toBeNull();
  });

  it('dado gravado malformado vira lista vazia (nunca quebra a tela)', async () => {
    window.localStorage.setItem(chaveChecklist('emp-a', 'dev-proprietaria'), '{não é json');
    await abrir('dev-proprietaria');
    expect(within(secao('Checklist do dia')).getByText(/Nada na lista ainda/)).toBeInTheDocument();
  });

  it('indicadores do dia: pedidos de hoje, produção planejada e faturamento do mês, cada um com a sua fonte', async () => {
    await abrir('dev-proprietaria');
    const resumo = secao('Resumo do dia');
    const pedidos = await within(resumo).findByRole('region', { name: 'Pedidos hoje' });
    await waitFor(() => expect(pedidos).toHaveTextContent(/^Pedidos hoje1/));
    expect(pedidos).toHaveTextContent('Fonte: Pedidos (/api/pedidos)');
    await waitFor(() =>
      expect(
        within(resumo).getByRole('region', { name: 'Produção em andamento' }),
      ).toHaveTextContent(/em andamento1/),
    );
    await waitFor(() =>
      expect(within(resumo).getByRole('region', { name: 'Faturamento do mês' })).toHaveTextContent(
        'R$ 1.450,00',
      ),
    );
  });
});

describe('Pedidos do dia, Produção e Financeiro (só dados que a pessoa pode ver)', () => {
  it('Pedidos do dia lista só número, estado e modalidade: nunca nome de cliente nem observações', async () => {
    await abrir('dev-proprietaria');
    const bloco = secao('Pedidos do dia');
    expect(await within(bloco).findByRole('link', { name: 'Pedido #ped-aaaa' })).toHaveAttribute(
      'href',
      '/pedidos/ped-aaaa1111',
    );
    expect(bloco).toHaveTextContent('Confirmado');
    expect(document.body.textContent).not.toContain(SENTINELA.cliente);
    expect(document.body.textContent).not.toContain(SENTINELA.observacoes);
    expect(document.body.textContent).not.toContain(SENTINELA.evidencia);
  });

  it('Financeiro do mês: receitas e despesas registradas vêm do servidor; só o resultado depende dos parâmetros financeiros', async () => {
    await abrir('dev-proprietaria');
    const bloco = await screen.findByRole('region', { name: 'Financeiro do mês' });
    const receitas = await within(bloco).findByRole('region', { name: 'Receitas' });
    await waitFor(() => expect(receitas).toHaveTextContent('R$ 1.450,00'));
    expect(within(bloco).getByRole('region', { name: 'Resultado' })).toHaveTextContent(
      /Sem informação.*Parâmetros financeiros não configurados/,
    );
    expect(within(bloco).getByRole('link', { name: 'Configurar parâmetros' })).toHaveAttribute(
      'href',
      '/informar?form=parametros',
    );
    const despesas = within(bloco).getByRole('region', { name: 'Despesas' });
    expect(despesas).toHaveTextContent('R$ 234,50');
    expect(despesas).not.toHaveTextContent('Q7');
    expect(despesas).not.toHaveTextContent('Parâmetros financeiros');
  });

  it('Produção só vê produção e pedidos; sem Financeiro, sem indicadores e sem requisição a eles', async () => {
    const { api } = await abrir('dev-producao');
    await screen.findByRole('region', { name: 'Pedidos do dia' });
    expect(screen.queryByRole('region', { name: 'Financeiro do mês' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Faturamento do mês' })).toBeNull();
    expect(api.contar('/api/indicadores')).toBe(0);
    expect(api.contar('/api/producoes')).toBeGreaterThan(0);
  });

  it('erro de pedidos aparece só no bloco de pedidos, com "Tentar de novo"; o resto segue', async () => {
    const api = criarApiFalsa();
    api.definir('/api/pedidos', 'falha-500');
    await abrir('dev-proprietaria', api);
    const bloco = await screen.findByRole('region', { name: 'Pedidos do dia' });
    expect(await within(bloco).findByRole('alert')).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Financeiro do mês' })).toBeInTheDocument();
  });

  it('Metas e Conquistas vêm do servidor (só leitura); sem Financeiro, nem aparecem nem consultam', async () => {
    const { api } = await abrir('dev-proprietaria');
    const metas = secao('Metas do mês');
    expect(await within(metas).findByText('Meta fictícia de faturamento')).toBeInTheDocument();
    expect(metas).not.toHaveTextContent(/Em breve|Demonstrativo/);
    const conq = secao('Conquistas');
    expect(await within(conq).findByRole('list', { name: 'Metas atingidas' })).toBeInTheDocument();
    expect(api.chamadas.every((c) => c.metodo === 'GET')).toBe(true);
  });

  it('Fechamentos vêm do servidor (só leitura) e não aparecem para Produção', async () => {
    const { api } = await abrir('dev-proprietaria');
    const f = secao('Fechamentos do período');
    expect(await within(f).findByText(/Incompleto · 1 pendência/)).toBeInTheDocument();
    expect(api.chamadas.every((c) => c.metodo === 'GET')).toBe(true);
    const prod = await abrir('dev-producao');
    expect(prod.api.contar('/api/fechamentos')).toBe(0);
  });

  it('Produção não vê Metas nem Conquistas e não consulta /api/metas', async () => {
    const { api } = await abrir('dev-producao');
    await screen.findByRole('region', { name: 'Pedidos do dia' });
    expect(screen.queryByRole('region', { name: 'Metas do mês' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Conquistas' })).toBeNull();
    expect(api.contar('/api/metas')).toBe(0);
  });
});

describe('Conselho dos Guardiões (cartão do painel e página)', () => {
  const NOMES = [
    'Alquimista',
    'Confeiteiro',
    'Guardião do Tesouro',
    'Mensageiro',
    'Criativo',
    'Estrategista',
    'Sábio',
  ];

  it('lista os sete nomes exatos, na ordem, e cada um dá acesso à própria sala', async () => {
    await abrir('dev-proprietaria');
    const lista = await screen.findByRole('list', { name: 'Os sete Guardiões' });
    const nomes = within(lista)
      .getAllByRole('listitem')
      .map((li) => li.querySelector('strong')?.textContent);
    expect(nomes).toEqual(NOMES);
    const salas = [
      'precificacao',
      'producao',
      'financeiro',
      'atendimento',
      'conteudo',
      'vendas',
      'planner',
    ];
    await waitFor(() =>
      expect(
        within(lista)
          .getAllByRole('link')
          .map((a) => a.getAttribute('href')),
      ).toEqual(salas.map((s) => `/conselho/${s}`)),
    );
  });

  it('a seta recolhe e expande a lista (aria-expanded) sem perder o acesso por teclado', async () => {
    await abrir('dev-proprietaria');
    const seta = await screen.findByRole('button', { name: /Recolher a lista dos Guardiões/ });
    expect(seta).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(seta);
    expect(seta).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Os sete Guardiões' })).toBeNull();
    await userEvent.click(seta);
    expect(screen.getByRole('list', { name: 'Os sete Guardiões' })).toBeInTheDocument();
  });

  it('perfil com uma só sala: os sete nomes aparecem, só a sala liberada pelo servidor tem acesso', async () => {
    await abrir('dev-producao');
    const lista = await screen.findByRole('list', { name: 'Os sete Guardiões' });
    await waitFor(() => expect(within(lista).getAllByRole('link')).toHaveLength(1));
    expect(within(lista).getByRole('link')).toHaveAttribute('href', '/conselho/producao');
    expect(within(lista).getAllByText('sem acesso neste perfil')).toHaveLength(6);
  });

  it('"Acessar a Tábula" abre a mesa coletiva (/tabula)', async () => {
    await abrir('dev-proprietaria');
    await userEvent.click(await screen.findByRole('link', { name: /Acessar a Tábula/ }));
    expect(window.location.pathname).toBe('/tabula');
    expect(await screen.findByRole('heading', { name: 'Tábula' })).toBeInTheDocument();
  });

  it('o link de um Guardião abre a conversa dele em /conselho/<sala>', async () => {
    await abrir('dev-proprietaria');
    await userEvent.click(await screen.findByRole('link', { name: /Conversar com Confeiteiro/ }));
    expect(window.location.pathname).toBe('/conselho/producao');
    expect(await screen.findByRole('heading', { name: /Sala:/ })).toBeInTheDocument();
  });

  it('endereço de sala que o perfil não tem: avisa e não abre conversa', async () => {
    irPara('/conselho/financeiro');
    renderizarApp(criarApiFalsa());
    await entrar('dev-producao');
    expect(
      await screen.findByText('Esta sala não está disponível para o seu perfil.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Sala:/ })).toBeNull();
  });

  it('/conselho/<sala> segue a permissão: Atendimento recebe "Sem permissão"', async () => {
    irPara('/conselho/producao');
    renderizarApp(criarApiFalsa());
    await entrar('dev-atendimento');
    expect(await screen.findByRole('heading', { name: 'Sem permissão' })).toBeInTheDocument();
  });
});

describe('painel — acessibilidade', () => {
  it.each(['dev-proprietaria', 'dev-producao', 'dev-atendimento'])(
    '%s: sem violações do axe com o painel carregado, busca aberta e menus abertos',
    async (usuario) => {
      const { container } = await abrir(usuario);
      await screen.findByRole('region', { name: 'Pedidos do dia' });
      await new Promise((r) => setTimeout(r, 50));
      expect(await violacoesAxe(container)).toEqual([]);
      await userEvent.type(screen.getByRole('searchbox'), 'pe');
      await userEvent.click(screen.getByRole('button', { name: /Notificações/ }));
      await userEvent.click(screen.getByRole('button', { name: /Minha conta/ }));
      expect(await violacoesAxe(container)).toEqual([]);
    },
  );
});

describe('painel — quarto indicador e "Seu dia em um olhar" com dados reais', () => {
  it('Estoque e validade conta os alertas do servidor; sem a permissão não consulta', async () => {
    const api = (await abrir('dev-proprietaria')).api;
    const cartao = await waitFor(() => secao('Estoque e validade'));
    await waitFor(() => expect(within(cartao).getByText('1')).toBeTruthy());
    expect(within(cartao).getByText(/Alerta de validade aberto/)).toBeTruthy();
    const olhar = secao(/Seu dia em um olhar/);
    await waitFor(() =>
      expect(within(olhar).getByText(/1 alerta de validade aberto/)).toBeTruthy(),
    );
    expect(within(olhar).getAllByText(/compromisso/i).length).toBeGreaterThan(0);
    expect(api.contar('/api/alertas')).toBeGreaterThan(0);
  });

  it('Marketing não vê o cartão de estoque nem faz a consulta de alertas', async () => {
    const api = (await abrir('dev-marketing')).api;
    expect(screen.queryByRole('region', { name: 'Estoque e validade' })).toBeNull();
    expect(api.contar('/api/alertas')).toBe(0);
  });
});
