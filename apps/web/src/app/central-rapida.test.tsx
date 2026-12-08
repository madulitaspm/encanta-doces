import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe, type ApiFalsa } from '../testes/apoio';
import { criarCentralFalsa, type CentralFalsa } from '../testes/central-falsa';

async function abrir(usuario = 'dev-proprietaria') {
  const api = criarApiFalsa();
  const central = criarCentralFalsa(api);
  irPara('/');
  renderizarApp({ ...api, fetch: central.fetch } as ApiFalsa);
  await userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);
  await screen.findByRole('heading', { name: 'Minha empresa' });
  return { api, central };
}
const pendentesDe = (c: CentralFalsa) =>
  c.propostas.filter((p) => p.estado_decisao === 'pendente').length;
const sino = () => screen.findByRole('button', { name: /^Notificações/ });
async function abrirSino() {
  await userEvent.click(await sino());
  return screen.getByRole('region', { name: 'Central rápida de notificações' });
}

describe('sininho — central rápida de notificações e aprovações (D16)', () => {
  it('abre sem sair da página, com abas, contador de não lidas e o botão da Central completa', async () => {
    const { central } = await abrir();
    const n = pendentesDe(central);
    const janela = await abrirSino();
    expect(window.location.pathname).toBe('/');
    expect(within(janela).getByRole('status')).toHaveTextContent(`${n} não lidas`);
    for (const aba of ['Todas', 'Aprovações', 'Alertas'])
      expect(within(janela).getByRole('tab', { name: aba })).toBeInTheDocument();
    expect(
      within(janela).getByRole('link', { name: 'Ver todas as notificações e aprovações' }),
    ).toHaveAttribute('href', '/central');
    expect(within(janela).getAllByRole('button', { name: 'Ver detalhes' })).toHaveLength(n);
    expect(await violacoesAxe(janela)).toEqual([]);
  });

  it('mostra antes/depois e as ações Aprovar, Pedir ajustes e Recusar; aprovar atualiza contadores', async () => {
    const { central } = await abrir();
    const antes = pendentesDe(central);
    const janela = await abrirSino();
    await userEvent.click(within(janela).getAllByRole('button', { name: 'Ver detalhes' })[0]!);
    expect(await within(janela).findByText('Antes e depois')).toBeInTheDocument();
    expect(within(janela).getByRole('button', { name: 'Pedir ajustes' })).toBeInTheDocument();
    expect(within(janela).getByRole('button', { name: 'Recusar' })).toBeInTheDocument();
    await waitFor(() =>
      expect(within(janela).getByRole('button', { name: 'Aprovar' })).toBeEnabled(),
    );
    await userEvent.click(within(janela).getByRole('button', { name: 'Aprovar' }));
    await userEvent.click(within(janela).getByRole('button', { name: 'Confirmar' }));
    await within(janela).findByText(/Decisão registrada: Aprovada\./);
    expect(central.propostas.filter((p) => p.estado_decisao === 'aprovada')).not.toHaveLength(0);
    await waitFor(() => expect(pendentesDe(central)).toBe(antes - 1));
    await waitFor(() =>
      expect(within(janela).getAllByRole('button', { name: 'Ver detalhes' })).toHaveLength(
        antes - 1,
      ),
    );
    expect(await sino()).toHaveAccessibleName(
      new RegExp(`${antes - 1} (aprovação pendente|aprovações pendentes)`),
    );
  });

  it('Recusar exige motivo e nada é enviado antes da confirmação', async () => {
    const { central } = await abrir();
    const antes = pendentesDe(central);
    const janela = await abrirSino();
    await userEvent.click(within(janela).getAllByRole('button', { name: 'Ver detalhes' })[0]!);
    await waitFor(() =>
      expect(within(janela).getByRole('button', { name: 'Recusar' })).toBeEnabled(),
    );
    await userEvent.click(within(janela).getByRole('button', { name: 'Recusar' }));
    expect(within(janela).getByRole('button', { name: 'Confirmar' })).toBeDisabled();
    expect(pendentesDe(central)).toBe(antes);
  });

  it('"Marcar como lida" reduz só as não lidas; as aprovações continuam pendentes', async () => {
    const { central } = await abrir();
    const n = pendentesDe(central);
    const janela = await abrirSino();
    await userEvent.click(within(janela).getAllByRole('button', { name: 'Marcar como lida' })[0]!);
    expect(within(janela).getByRole('status')).toHaveTextContent(`${n - 1} não lida`);
    expect(pendentesDe(central)).toBe(n);
  });

  it('Escape fecha a janela e devolve o foco ao sino', async () => {
    await abrir();
    await abrirSino();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Central rápida de notificações' })).toBeNull();
    expect(await sino()).toHaveFocus();
  });
});
