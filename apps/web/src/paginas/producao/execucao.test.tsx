import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, PRODUCAO_DE_HOJE, renderizarApp } from '../../testes/apoio';

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

interface ItemFalso {
  tipo: string;
  ordem: number;
  rotulo: string;
  dimensao: string | null;
  quantidade_prevista_milesimos: number | null;
  confirmado: number;
  quantidade_usada_milesimos: number | null;
}

/** Servidor falso com estado: o que a tela mostra vem sempre da resposta, nunca é calculado nela. */
function montar() {
  const api = criarApiFalsa();
  const original = api.fetch;
  const chamadas: { caminho: string; corpo: unknown }[] = [];
  const base = {
    id: 'exec-1',
    producao_id: PRODUCAO_DE_HOJE.id,
    estado: 'em_andamento',
    iniciada_em: 1,
    fim_em: null as number | null,
    unidades_reais: null as number | null,
    tempo_ativo_ms: 65_000,
    tempo_pausado_ms: 0,
    unidades_previstas: 12,
    perdas_unidades: null,
    observacoes: null,
    itens: [
      {
        tipo: 'ingrediente',
        ordem: 1,
        rotulo: 'Ovos',
        dimensao: 'unidade',
        quantidade_prevista_milesimos: 4000,
        confirmado: 0,
        quantidade_usada_milesimos: null,
      },
      {
        tipo: 'preparo',
        ordem: 1,
        rotulo: 'Levar ao forno',
        dimensao: null,
        quantidade_prevista_milesimos: null,
        confirmado: 0,
        quantidade_usada_milesimos: null,
      },
    ],
  };
  let atual: (Omit<typeof base, 'itens'> & { itens: ItemFalso[] }) | null = null;
  api.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const rota = new URL(String(entrada), 'http://localhost').pathname;
    if (!rota.startsWith('/api/producao/execucoes')) return original(entrada, init);
    const metodo = init?.method ?? 'GET';
    if (metodo === 'GET') {
      if (rota === '/api/producao/execucoes') return json({ execucoes: atual ? [atual] : [] });
      return json(atual);
    }
    const corpo: unknown = JSON.parse(String(init?.body ?? '{}'));
    chamadas.push({ caminho: rota, corpo });
    if (rota === '/api/producao/execucoes') {
      atual = { ...base, itens: [...base.itens] };
      return json(atual, 201);
    }
    if (!atual) return json({ erro: 'NAO_ENCONTRADO' }, 404);
    if (rota.endsWith('/pausar')) atual = { ...atual, estado: 'pausada' };
    else if (rota.endsWith('/retomar')) atual = { ...atual, estado: 'em_andamento' };
    else if (rota.includes('/itens/ingrediente/1')) {
      const m = (corpo as { marcado: boolean }).marcado;
      atual = {
        ...atual,
        itens: atual.itens.map((i) =>
          i.tipo === 'ingrediente'
            ? { ...i, confirmado: m ? 1 : 0, quantidade_usada_milesimos: m ? 4000 : null }
            : i,
        ),
      };
    } else if (rota.endsWith('/finalizar')) {
      const c = corpo as { unidades_reais: number };
      atual = { ...atual, estado: 'finalizada', fim_em: 9, unidades_reais: c.unidades_reais };
    }
    return json(atual);
  }) as typeof fetch;
  return { api, chamadas };
}

async function abrir() {
  document.documentElement.lang = 'pt-BR';
  const s = montar();
  irPara('/producao');
  renderizarApp(s.api);
  await userEvent.selectOptions(
    screen.getByLabelText('Perfil de desenvolvimento'),
    'dev-proprietaria',
  );
  await userEvent.click(await screen.findByRole('tab', { name: 'Produção' }));
  return s;
}

describe('Operação — execução da produção', () => {
  it('inicia, pausa, confirma ingrediente e finaliza; tudo vem do servidor e nada mexe no estoque', async () => {
    const s = await abrir();
    await userEvent.click(await screen.findByRole('button', { name: 'Iniciar execução' }));
    expect(await screen.findByRole('timer', { name: 'Tempo da produção' })).toHaveTextContent(
      '01:05',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Pausar' }));
    expect(await screen.findByRole('button', { name: 'Retomar' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retomar' }));
    const lista = await screen.findByRole('list', { name: 'Checklist de ingredientes' });
    await userEvent.click(within(lista).getByRole('checkbox', { name: /Ovos/ }));
    await waitFor(() =>
      expect(within(lista).getByRole('checkbox', { name: /Ovos/ })).toBeChecked(),
    );
    expect(screen.getByLabelText('Quantidade realmente usada de Ovos')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Rendimento real (unidades)'), '11');
    await userEvent.click(screen.getByRole('button', { name: 'Finalizar produção' }));
    expect(await screen.findByText(/Esta conferência não mexe no estoque/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Registrar a produção realizada' })).toHaveAttribute(
      'href',
      expect.stringContaining('form=producao_realizada'),
    );
    // Só rotas de execução foram chamadas (nenhuma de estoque, reserva ou proposta).
    expect(s.chamadas.every((c) => c.caminho.startsWith('/api/producao/execucoes'))).toBe(true);
  });

  it('rendimento inválido não chama o servidor', async () => {
    const s = await abrir();
    await userEvent.click(await screen.findByRole('button', { name: 'Iniciar execução' }));
    await userEvent.type(await screen.findByLabelText('Rendimento real (unidades)'), '1,5');
    await userEvent.click(screen.getByRole('button', { name: 'Finalizar produção' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/unidades inteiras/);
    expect(s.chamadas.some((c) => c.caminho.endsWith('/finalizar'))).toBe(false);
  });
});

describe('Operação — abas', () => {
  it('tem Visão geral, Produção e Livro de Encantamentos', async () => {
    document.documentElement.lang = 'pt-BR';
    irPara('/producao');
    renderizarApp(criarApiFalsa());
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    const abas = await screen.findByRole('tablist', { name: 'Áreas da operação' });
    expect(
      within(abas)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['Visão geral', 'Produção', 'Livro de Encantamentos']);
  });
});
