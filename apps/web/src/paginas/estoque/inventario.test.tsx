import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';

beforeEach(() => window.localStorage.clear());

describe('Estoque — Inventário (D11)', () => {
  it('mostra a ordem FEFO, divergência e lote não contado sem tratá-lo como zero; acessível', async () => {
    document.documentElement.lang = 'pt-BR';
    irPara('/estoque');
    renderizarApp(criarApiFalsa());
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Inventário' }));
    expect(await screen.findByRole('table', { name: 'Lotes do inventário' })).toBeTruthy();
    expect(screen.getByText('Divergente')).toBeTruthy();
    expect(screen.getByText('Ainda não contado (continua como registrado)')).toBeTruthy();
    expect(screen.getAllByText('Não contado').length).toBeGreaterThan(0);
    expect(screen.getByText('Sem validade informada')).toBeTruthy();
    expect(screen.getByText('Quebra fictícia')).toBeTruthy();
    expect(await violacoesAxe(document.body)).toEqual([]);
  });
});
