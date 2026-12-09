import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../testes/apoio';

const entrar = (u: string) =>
  userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), u);

describe('abas de rota e resumo no topo (protótipo aprovado)', () => {
  it('Pedidos tem abas Pedidos/Vendas e cartões-resumo vindos do servidor', async () => {
    irPara('/pedidos');
    renderizarApp(criarApiFalsa());
    await entrar('dev-proprietaria');
    const abas = await screen.findByRole('navigation', { name: 'Áreas de pedidos e vendas' });
    expect(within(abas).getByRole('link', { name: 'Pedidos' }).getAttribute('aria-current')).toBe(
      'page',
    );
    const resumo = await screen.findByRole('region', { name: 'Resumo dos pedidos' });
    expect(within(resumo).getByRole('region', { name: 'Pedidos em andamento' })).toBeTruthy();
    expect(within(resumo).getByRole('region', { name: 'Pedidos hoje' })).toBeTruthy();
    await userEvent.click(within(abas).getByRole('link', { name: 'Vendas' }));
    expect(await screen.findByRole('heading', { name: 'Vendas' })).toBeTruthy();
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('Financeiro mostra o resumo de contas e títulos', async () => {
    irPara('/financeiro');
    renderizarApp(criarApiFalsa());
    await entrar('dev-proprietaria');
    const resumo = await screen.findByRole('region', { name: 'Resumo do financeiro' });
    expect(within(resumo).getByRole('region', { name: 'Contas ativas' })).toBeTruthy();
    expect(within(resumo).getByRole('region', { name: 'Títulos em aberto' })).toBeTruthy();
  });
});
