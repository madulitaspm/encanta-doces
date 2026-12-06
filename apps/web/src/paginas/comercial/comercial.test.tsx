import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';

async function abrir(usuario: string) {
  document.documentElement.lang = 'pt-BR';
  irPara('/comercial');
  const api = criarApiFalsa();
  renderizarApp(api);
  await userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);
  return api;
}
beforeEach(() => window.localStorage.clear());

describe('Inteligência comercial', () => {
  it('mostra os números do servidor, rotula estimativa e correlação, com gráfico e tabela', async () => {
    await abrir('dev-proprietaria');
    expect(await screen.findByRole('list', { name: 'Combos sugeridos' })).toHaveTextContent(
      'Brigadeiro + Beijinho: juntos em 2 pedidos',
    );
    expect(screen.getByText(/Poucos pedidos/)).toBeInTheDocument();
    expect(screen.getByText('Estimativa')).toBeInTheDocument();
    expect(screen.getByText(/Coincidência de datas/)).toBeInTheDocument();
    expect(
      screen.getAllByRole('img', { name: /A tabela abaixo traz os mesmos números/ }),
    ).toHaveLength(2);
    expect(screen.getByText('Abaixo do ritmo')).toBeInTheDocument();
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('Marketing não acessa a inteligência comercial (valores financeiros)', async () => {
    const api = await abrir('dev-marketing');
    expect((await screen.findAllByText(/Sem permissão/i)).length).toBeGreaterThan(0);
    expect(api.contar('/api/comercial/inteligencia')).toBe(0);
  });
});
