import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, PRODUCAO_DE_HOJE, renderizarApp } from '../../testes/apoio';

describe('Produção: agenda da semana', () => {
  it('mostra o planejado por dia e avisa das planejadas atrasadas', async () => {
    document.documentElement.lang = 'pt-BR';
    const api = criarApiFalsa();
    api.definir('/api/producoes', {
      producoes: [
        PRODUCAO_DE_HOJE,
        { ...PRODUCAO_DE_HOJE, id: 'prod-atras', data_planejada: '2026-11-20' },
      ],
    });
    irPara('/producao');
    renderizarApp(api);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    const agenda = await screen.findByRole('list', {
      name: 'Produções planejadas nos próximos 7 dias',
    });
    expect(within(agenda).getAllByRole('listitem', { name: '' }).length).toBeGreaterThan(0);
    expect(agenda).toHaveTextContent('12 un');
    expect(agenda).toHaveTextContent('nada planejado');
    expect(screen.getByText(/1 produção\(ões\) planejada\(s\)/)).toBeInTheDocument();
  });
});
