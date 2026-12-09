import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, linkDaConta, renderizarApp, violacoesAxe } from '../testes/apoio';

describe('nome de exibição', () => {
  it('salva o nome, mostra na saudação pelo horário e permite limpar', async () => {
    irPara('/');
    const api = criarApiFalsa();
    renderizarApp(api);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    expect(await screen.findByText('Bom dia!')).toBeTruthy();
    await userEvent.click(await linkDaConta(/Minha sessão/));
    const campo = await screen.findByLabelText('Seu nome na saudação');
    await userEvent.type(campo, 'Maduh');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nome' }));
    expect(await screen.findByText('Nome salvo.')).toBeTruthy();
    expect(api.chamadas.some((c) => c.caminho === '/api/sessao/nome' && c.metodo === 'POST')).toBe(
      true,
    );
    expect(await violacoesAxe(document.body)).toEqual([]);
    await userEvent.click(screen.getByRole('link', { name: /Visão geral/ }));
    expect(await screen.findByText('Bom dia, Maduh!')).toBeTruthy();
    await userEvent.click(await linkDaConta(/Minha sessão/));
    await userEvent.clear(await screen.findByLabelText('Seu nome na saudação'));
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nome' }));
    await waitFor(() => expect(screen.getByText('Nome salvo.')).toBeTruthy());
  });

  it('mostra erro claro para nome inválido', async () => {
    irPara('/sessao');
    renderizarApp(criarApiFalsa());
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-marketing',
    );
    await userEvent.type(await screen.findByLabelText('Seu nome na saudação'), '<b>');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nome' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Use só letras/);
  });
});
