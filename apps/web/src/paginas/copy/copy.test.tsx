import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { lerRascunho } from './rascunho';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';

beforeEach(() => window.localStorage.clear());

describe('Estúdio de copy', () => {
  it('monta o texto pelo servidor, permite editar e levar como rascunho à Central', async () => {
    document.documentElement.lang = 'pt-BR';
    irPara('/copy');
    const api = criarApiFalsa();
    renderizarApp(api);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-marketing',
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Montar texto' }));
    expect(await screen.findByRole('list', { name: 'Partes do texto' })).toHaveTextContent(
      'Atenção',
    );
    const caixa = await screen.findByLabelText(/Edite à vontade/);
    await userEvent.type(caixa, ' Ajuste meu.');
    expect((caixa as HTMLTextAreaElement).value).toContain('Ajuste meu.');
    const link = screen.getByRole('link', { name: /Salvar como rascunho/ });
    await userEvent.click(link);
    expect(lerRascunho()!.legenda).toContain('Ajuste meu.');
    expect(await violacoesAxe(document.body)).toEqual([]);
  });
});
