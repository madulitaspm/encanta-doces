import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp } from '../../testes/apoio';

beforeEach(() => window.localStorage.clear());

async function abrir(caminho: string, usuario: string) {
  document.documentElement.lang = 'pt-BR';
  irPara(caminho);
  renderizarApp(criarApiFalsa());
  await userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);
}

describe('Atalhos de registro em Estoque e Produção', () => {
  it('Estoque oferece o inventário inicial à proprietária', async () => {
    await abrir('/estoque', 'dev-proprietaria');
    const l = await screen.findByRole('link', { name: 'Inventário inicial de estoque' });
    expect(l).toHaveAttribute('href', '/informar?form=estoque_inicial');
  });
  it('Produção oferece o planejamento de produção', async () => {
    await abrir('/producao', 'dev-proprietaria');
    const l = await screen.findByRole('link', { name: 'Planejar produção' });
    expect(l).toHaveAttribute('href', '/informar?form=producao_planejada');
  });
  it('Atendimento não vê atalhos de estoque (sem permissão)', async () => {
    await abrir('/estoque', 'dev-atendimento');
    await screen.findAllByText(/Sem permissão/i);
    expect(screen.queryByRole('link', { name: 'Inventário inicial de estoque' })).toBeNull();
  });
});

describe('Alertas de validade no Estoque', () => {
  it('a proprietária vê os alertas do servidor, com link ao lote, sem o texto livre `detalhes`', async () => {
    await abrir('/estoque', 'dev-proprietaria');
    await userEvent.click(await screen.findByRole('button', { name: 'Alertas de validade' }));
    const lista = await screen.findByRole('list', { name: 'Alertas de validade' });
    expect(lista.querySelector('a')).toHaveAttribute('href', '/estoque/lote/lote-1');
    expect(lista).toHaveTextContent('vence em até 7 dias');
    expect(document.body).not.toHaveTextContent('detalhes');
  });
});
