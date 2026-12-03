import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';
const entrar = (usuario: string) =>
  userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);

async function abrir(usuario: string) {
  document.documentElement.lang = 'pt-BR';
  irPara('/precificacao');
  const api = criarApiFalsa();
  renderizarApp(api);
  await entrar(usuario);
  return api;
}
beforeEach(() => window.localStorage.clear());

describe('Precificação (Q7)', () => {
  it('mostra medidas separadas e “Sem informação” (nunca zero) quando falta dado', async () => {
    await abrir('dev-proprietaria');
    expect(await screen.findByRole('heading', { name: 'Precificação' })).toBeInTheDocument();
    const tabela = screen.getByRole('table', { name: /Custo, margem e lucro/ });
    const bolo = within(tabela).getByText('Bolo de pote').closest('tr') as HTMLElement;
    expect(bolo).toHaveTextContent(/R\$.11,00/);
    expect(bolo).toHaveTextContent(/R\$.7,00/);
    expect(bolo).toHaveTextContent('58,3%');
    expect(bolo).toHaveTextContent('estimado');
    const brig = within(tabela).getByText('Brigadeiro').closest('tr') as HTMLElement;
    expect(brig).toHaveTextContent('Sem informação');
    expect(brig).toHaveTextContent('falta: mão de obra');
    expect(brig).not.toHaveTextContent(/R\$.0,00/);
    expect(screen.getByText('Leite condensado').closest('li')).toHaveTextContent('12,5% acima');
  });

  it('Produção não vê a tela nem faz a requisição (dado protegido)', async () => {
    const api = await abrir('dev-producao');
    expect((await screen.findAllByText(/Sem permissão/i)).length).toBeGreaterThan(0);
    expect(api.contar('/api/precificacao/lucro')).toBe(0);
  });

  it('acessibilidade: sem violações do axe', async () => {
    await abrir('dev-proprietaria');
    await screen.findByRole('heading', { name: 'Precificação' });
    expect(await violacoesAxe()).toEqual([]);
  });

  it('simula promoção pelo servidor (nada gravado) e oferece propor novo preço pelo Informar', async () => {
    await abrir('dev-proprietaria');
    await screen.findByRole('heading', { name: 'Precificação' });
    expect(
      screen.getAllByRole('link', { name: 'Propor novo preço' })[0]!.getAttribute('href'),
    ).toMatch(/^\/informar\?form=preco_produto&alvo=/);
    await userEvent.selectOptions(screen.getByLabelText('Produto'), 'Bolo de pote');
    await userEvent.type(screen.getByLabelText('Preço promocional (R$)'), '5,00');
    await userEvent.type(screen.getByLabelText('Quantidade de unidades'), '10');
    await userEvent.click(screen.getByRole('button', { name: 'Simular' }));
    expect(await screen.findByText(/EXIGE decisão excepcional/)).toBeInTheDocument();
    expect(screen.getByText(/nada foi gravado/i)).toBeInTheDocument();
  });
});
