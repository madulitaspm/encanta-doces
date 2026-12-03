import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';

async function abrir(usuario: string) {
  document.documentElement.lang = 'pt-BR';
  irPara('/usuarios');
  const api = criarApiFalsa();
  renderizarApp(api);
  await userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);
  return api;
}
beforeEach(() => window.localStorage.clear());

describe('Usuários e acessos', () => {
  it('a proprietária vê usuários e perfis; o convite e a revogação só aparecem para os outros', async () => {
    await abrir('dev-proprietaria');
    const lista = await screen.findByRole('list', { name: 'Usuários' });
    expect(lista).toHaveTextContent('dev-producao');
    expect(lista).toHaveTextContent('Produção');
    expect(
      screen.getByRole('button', { name: 'Gerar convite para dev-producao' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Gerar convite para dev-proprietaria' }),
    ).toBeNull();
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('revogar pede confirmação antes de agir', async () => {
    await abrir('dev-proprietaria');
    await screen.findByRole('list', { name: 'Usuários' });
    await userEvent.click(screen.getByRole('button', { name: 'Revogar acessos de dev-producao' }));
    expect(screen.getByText(/Revogar todos os acessos de dev-producao/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByText(/Revogar todos os acessos/)).toBeNull();
  });

  it('os demais perfis não acessam a área e não consultam a lista', async () => {
    for (const u of ['dev-producao', 'dev-atendimento', 'dev-marketing']) {
      const api = await abrir(u);
      expect((await screen.findAllByText(/Sem permissão/i)).length).toBeGreaterThan(0);
      expect(api.contar('/api/acesso/usuarios')).toBe(0);
      document.body.innerHTML = '';
    }
  });
});
