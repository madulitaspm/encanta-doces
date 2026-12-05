import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';

beforeEach(() => window.localStorage.clear());

describe('Memória dos Guardiões', () => {
  it('mostra as notas da própria pessoa, com o nome do Guardião, e pede confirmação para apagar', async () => {
    document.documentElement.lang = 'pt-BR';
    irPara('/memoria');
    renderizarApp(criarApiFalsa());
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    const lista = await screen.findByRole('list', { name: 'Notas guardadas' });
    expect(lista).toHaveTextContent('Protetor do Tesouro');
    expect(lista).toHaveTextContent('prefere resumo semanal');
    await userEvent.click(screen.getByRole('button', { name: 'Apagar esta nota' }));
    expect(screen.getByRole('button', { name: 'Apagar de vez' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Manter' }));
    expect(screen.queryByRole('button', { name: 'Apagar de vez' })).toBeNull();
    expect(await violacoesAxe(document.body)).toEqual([]);
  });
  it('registra feedback para a sala autorizada pelo formulário', async () => {
    irPara('/memoria');
    const api = criarApiFalsa();
    api.definir('/api/conselho/salas', {
      salas: [{ id: 'financeiro', nome: 'Protetor do Tesouro' }],
    });
    api.definir('/api/minha-memoria', { memorias: [], guardada: true });
    renderizarApp(api);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    await userEvent.selectOptions(await screen.findByLabelText('Guardião da nota'), 'financeiro');
    await userEvent.selectOptions(screen.getByLabelText('Tipo de nota'), 'preferencia');
    await userEvent.type(screen.getByLabelText('Assunto (opcional)'), 'Relatório');
    await userEvent.type(screen.getByLabelText('Texto da nota'), 'Prefiro resumo semanal.');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar nota' }));
    expect(await screen.findByText('Nota guardada.')).toBeInTheDocument();
    expect(
      api.chamadas.some((c) => c.metodo === 'POST' && c.caminho === '/api/minha-memoria'),
    ).toBe(true);
  });
});
