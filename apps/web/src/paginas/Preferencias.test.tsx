import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../testes/apoio';

const entrar = (usuario: string) =>
  userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);
beforeEach(() => window.localStorage.clear());

describe('Configurações da empresa (D10)', () => {
  it('mostra roteiro, domínios, pendências sem inventar valores e é acessível', async () => {
    document.documentElement.lang = 'pt-BR';
    irPara('/preferencias');
    renderizarApp(criarApiFalsa());
    await entrar('dev-proprietaria');
    expect(await screen.findByText('Primeiros passos')).toBeTruthy();
    expect(screen.getByText('1 de 2 passos concluídos.')).toBeTruthy();
    expect(screen.getByText('Doceria Fictícia')).toBeTruthy();
    expect(screen.getAllByText('Não informado').length).toBeGreaterThan(0);
    expect(screen.getByText('Valor da hora de trabalho: a definir pela proprietária')).toBeTruthy();
    expect(screen.getByText(/Pesquisa externa: desligada/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Configurar a empresa' })).toBeTruthy();
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('quem não é proprietária não vê a configuração da empresa', async () => {
    irPara('/preferencias');
    const api = criarApiFalsa();
    renderizarApp(api);
    await entrar('dev-marketing');
    await screen.findByRole('heading', { name: 'Preferências' });
    expect(screen.queryByText('Primeiros passos')).toBeNull();
    expect(api.contar('/api/empresa/configuracao')).toBe(0);
  });
});
