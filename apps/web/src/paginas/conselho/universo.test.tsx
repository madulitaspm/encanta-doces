import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';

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

describe('menu e faixa próprios do Conselho (protótipo aprovado)', () => {
  it('troca o menu pelo do Conselho, mantém as salas e a volta à Encanta Doces', async () => {
    irPara('/conselho');
    renderizarApp(criarApiFalsa());
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    const menu = await screen.findByRole('navigation', { name: 'Conselho' });
    expect(within(menu).getByRole('link', { name: 'Salão do Conselho' })).toBeTruthy();
    expect(within(menu).getByRole('link', { name: 'Tábula dos Sete' })).toBeTruthy();
    expect(within(menu).getByRole('link', { name: 'Memória dos Guardiões' })).toBeTruthy();
    expect(within(menu).getByRole('link', { name: 'Voltar à Encanta Doces' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Principal' })).toBeNull();
    expect(await violacoesAxe(document.body)).toEqual([]);
  });
});
