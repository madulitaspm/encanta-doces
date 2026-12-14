import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../app/App';
import { validarSessao } from '../api/validadores';

const base = {
  usuario: 'maria@exemplo.com',
  perfil: 'proprietaria',
  empresa: 'emp-1',
  permissoes: ['sessao:ler'],
  fuso: 'America/Sao_Paulo',
};

function falso(sessao: Record<string, unknown>): typeof fetch {
  return (async (url: RequestInfo | URL) => {
    const u = String(url);
    const corpo = u.includes('/api/sessao') ? sessao : {};
    return new Response(JSON.stringify(corpo), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
}

describe('validarSessao: tema e Fundadora', () => {
  it('padrões seguros quando o servidor não informa', () => {
    const s = validarSessao(base);
    expect(s).toMatchObject({ tema: 'grimorium', fundadora: false, fundadoraAberta: false });
  });
  it('só aceita o tema conhecido e verdadeiro estrito para fundadora', () => {
    expect(validarSessao({ ...base, tema: 'qualquer', fundadora: 'true' })).toMatchObject({
      tema: 'grimorium',
      fundadora: false,
    });
    expect(validarSessao({ ...base, tema: 'encanta', fundadora: true })).toMatchObject({
      tema: 'encanta',
      fundadora: true,
    });
  });
});

describe('seletor de ambientes', () => {
  it('a Fundadora vê as duas opções antes de qualquer planner', async () => {
    render(
      <App
        fetchImpl={falso({ ...base, fundadora: true, tema: 'encanta' })}
        desenvolvimento={false}
      />,
    );
    expect(
      await screen.findByRole('button', { name: /Abrir meu planner — Encanta Doces/ }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: /Abrir administração — Grimorium/ })).toBeTruthy();
  });

  it('escolher a administração mostra a tela administrativa e aplica o tema do Grimorium', async () => {
    render(
      <App
        fetchImpl={falso({ ...base, fundadora: true, tema: 'encanta' })}
        desenvolvimento={false}
      />,
    );
    await userEvent.click(await screen.findByRole('button', { name: /Abrir administração/ }));
    expect(await screen.findByRole('heading', { name: /Administração — Grimorium/ })).toBeTruthy();
    expect(document.documentElement.dataset['tema']).toBe('grimorium');
  });

  it('escolher o planner aplica o tema da Encanta Doces', async () => {
    render(
      <App
        fetchImpl={falso({ ...base, fundadora: true, tema: 'encanta' })}
        desenvolvimento={false}
      />,
    );
    await userEvent.click(await screen.findByRole('button', { name: /Abrir meu planner/ }));
    expect(document.documentElement.dataset['tema']).toBe('encanta');
    expect(screen.queryByRole('button', { name: /Abrir administração/ })).toBeNull();
  });

  it('pessoa comum NÃO vê o seletor e entra direto no planner', async () => {
    render(<App fetchImpl={falso({ ...base, fundadora: false })} desenvolvimento={false} />);
    await new Promise((r) => setTimeout(r, 200));
    expect(screen.queryByRole('button', { name: /Abrir administração/ })).toBeNull();
    expect(document.documentElement.dataset['tema']).toBe('grimorium');
  });
});
