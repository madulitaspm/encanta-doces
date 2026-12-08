import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp } from '../../testes/apoio';

beforeEach(() => window.localStorage.clear());

async function abrir(caminho: string) {
  irPara(caminho);
  renderizarApp(criarApiFalsa());
  await userEvent.selectOptions(
    screen.getByLabelText('Perfil de desenvolvimento'),
    'dev-proprietaria',
  );
}

describe('D16 — dois universos', () => {
  it('Conselho e Tábula usam o universo medieval, com o emblema e o brasão aprovados', async () => {
    await abrir('/conselho');
    const c = await screen.findByLabelText('Universo do Conselho: Conselho dos Guardiões');
    expect(c.getAttribute('data-universo')).toBe('conselho');
    expect(
      screen.getAllByRole('img', { name: /(Emblema do Conselho|Brasão do Conselho)/ }).length,
    ).toBeGreaterThanOrEqual(2);
  });
  it('Tábula mostra a Tábula Redonda aprovada; Planner não usa o universo do Conselho', async () => {
    await abrir('/tabula');
    expect(await screen.findByRole('img', { name: /Tábula Redonda/ })).toHaveAttribute(
      'src',
      '/assets/cenarios/tabula-redonda.webp',
    );
    document.body.innerHTML = '';
    await abrir('/planner');
    await screen.findByRole('heading', { name: 'Planner' });
    expect(document.querySelector('.universo-conselho')).toBeNull();
    expect(screen.getByRole('img', { name: /Emblema do Planner/ })).toBeTruthy(); // ainda sem arte: espaço reservado
  });
});
