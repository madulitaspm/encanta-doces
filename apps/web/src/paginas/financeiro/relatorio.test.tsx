import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';

beforeEach(() => window.localStorage.clear());

describe('Financeiro: relatório e atalhos', () => {
  it('mostra os totais do servidor sem recalcular e oferece os lançamentos', async () => {
    document.documentElement.lang = 'pt-BR';
    irPara('/financeiro');
    const api = criarApiFalsa();
    renderizarApp(api);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    await screen.findByRole('heading', { name: 'Financeiro' });
    expect(screen.getByRole('link', { name: 'Conta a pagar ou a receber' })).toHaveAttribute(
      'href',
      '/informar?form=titulo',
    );
    expect(screen.getByRole('link', { name: 'Saldo inicial de uma conta' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Relatório' }));
    const t = await screen.findByRole('table', { name: 'Resultado de caixa do período' });
    expect(t).toHaveTextContent('1.100,00');
    expect(await violacoesAxe(document.body)).toEqual([]);
  });
});
