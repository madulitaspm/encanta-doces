import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';
const entrar = (usuario: string) =>
  userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);

async function abrir(usuario: string) {
  document.documentElement.lang = 'pt-BR';
  irPara('/compras');
  const api = criarApiFalsa();
  renderizarApp(api);
  await entrar(usuario);
  return api;
}
beforeEach(() => window.localStorage.clear());

describe('Compras e fornecedores', () => {
  it('lista compras com o nome do fornecedor e total formatado', async () => {
    await abrir('dev-proprietaria');
    const tabela = await screen.findByRole('table', { name: 'Compras registradas' });
    const linha = within(tabela).getByText('Atacado Doce').closest('tr') as HTMLElement;
    expect(linha).toHaveTextContent('1234');
    expect(linha).toHaveTextContent(/R\$.250,50/);
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('abre o detalhe da compra pelo número da nota, com itens e lote (somente leitura)', async () => {
    const api = await abrir('dev-proprietaria');
    await userEvent.click(await screen.findByRole('link', { name: '1234' }));
    const itens = await screen.findByRole('table', { name: 'Itens da compra' });
    expect(itens).toHaveTextContent(/R\$.250,50/);
    expect(within(itens).getByRole('link', { name: /#/ })).toHaveAttribute(
      'href',
      expect.stringContaining('/estoque/lote/lote-9999'),
    );
    expect(screen.getByText('Atacado Doce')).toBeInTheDocument();
    expect(api.chamadas.every((c) => c.metodo === 'GET')).toBe(true);
  });

  it('oferece atalhos reais para registrar compra e fornecedor (vão ao Informar, nada é gravado aqui)', async () => {
    const api = await abrir('dev-proprietaria');
    const nav = await screen.findByRole('navigation', { name: 'Registrar em compras' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((l) => l.getAttribute('href')),
    ).toEqual(expect.arrayContaining(['/informar?form=compra', '/informar?form=fornecedor']));
    expect(api.chamadas.every((c) => c.metodo === 'GET')).toBe(true);
  });

  it('aba Fornecedores mostra contato e condições à proprietária', async () => {
    await abrir('dev-proprietaria');
    await userEvent.click(await screen.findByRole('button', { name: 'Fornecedores' }));
    const tabela = await screen.findByRole('table', { name: 'Fornecedores' });
    expect(tabela).toHaveTextContent('30 dias');
  });

  it('perfil sem texto livre não vê contato nem condições', async () => {
    await abrir('dev-producao');
    await userEvent.click(await screen.findByRole('button', { name: 'Fornecedores' }));
    const tabela = await screen.findByRole('table', { name: 'Fornecedores' });
    expect(tabela).toHaveTextContent('Atacado Doce');
    expect(tabela).not.toHaveTextContent('30 dias');
    expect(tabela).not.toHaveTextContent('vendas@exemplo.test');
  });

  it('Atendimento (sem compras:ler) não vê a tela nem consulta', async () => {
    const api = await abrir('dev-atendimento');
    expect((await screen.findAllByText(/Sem permissão/i)).length).toBeGreaterThan(0);
    expect(api.contar('/api/compras')).toBe(0);
  });
});
