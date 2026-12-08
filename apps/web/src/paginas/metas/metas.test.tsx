import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';

async function abrir(usuario: string, caminho = '/metas') {
  document.documentElement.lang = 'pt-BR';
  irPara(caminho);
  const api = criarApiFalsa();
  renderizarApp(api);
  await userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);
  return api;
}
beforeEach(() => window.localStorage.clear());

describe('Metas e conquistas', () => {
  it('mostra progresso calculado pelo servidor e só marca conquista da meta atingida', async () => {
    await abrir('dev-proprietaria');
    const lista = await screen.findByRole('list', { name: 'Metas' });
    expect(lista).toHaveTextContent('Meta fictícia de faturamento');
    expect(lista).toHaveTextContent('25,0%');
    expect(screen.getAllByText('Meta atingida')).toHaveLength(1);
    const conquistas = screen.getByRole('list', { name: 'Conquistas' });
    expect(conquistas).toHaveTextContent('Meta fictícia de vendas');
    expect(conquistas).not.toHaveTextContent('faturamento');
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('Marketing e Produção não acessam metas (valores financeiros)', async () => {
    const api = await abrir('dev-marketing');
    expect((await screen.findAllByText(/Sem permissão/i)).length).toBeGreaterThan(0);
    expect(api.contar('/api/metas')).toBe(0);
  });
});

describe('Metas × histórico (F07)', () => {
  it('abre o histórico de versões da meta sob demanda', async () => {
    document.documentElement.lang = 'pt-BR';
    irPara('/metas');
    renderizarApp(criarApiFalsa());
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    await userEvent.click(
      (await screen.findAllByRole('button', { name: 'Ver histórico de versões' }))[0]!,
    );
    expect(
      await screen.findByRole('list', { name: 'Histórico de versões da meta' }),
    ).toHaveTextContent('Versão 1');
  });
});
