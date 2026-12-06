import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';

const entrar = (usuario: string) =>
  userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);
beforeEach(() => window.localStorage.clear());

describe('Caixa unificada (M04 + busca FTS5)', () => {
  it('mostra mensagens das redes, busca pelo servidor e não envia nada', async () => {
    document.documentElement.lang = 'pt-BR';
    irPara('/atendimento');
    const api = criarApiFalsa();
    renderizarApp(api);
    await entrar('dev-proprietaria');
    expect(await screen.findByText(/Quero encomendar brigadeiros/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Buscar nas conversas'), 'brigadeiro');
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    await screen.findByText(/Quero encomendar/);
    expect(api.chamadas.some((c) => c.caminho === '/api/atendimento/central?q=brigadeiro')).toBe(
      true,
    );
    expect(api.chamadas.every((c) => c.metodo === 'GET')).toBe(true);
    expect(await violacoesAxe()).toEqual([]);
  });
});
