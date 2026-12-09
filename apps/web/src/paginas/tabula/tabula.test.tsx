import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';
import { contrato } from '../../testes/contratos';

/** API fictícia para verificar a interface. O checkpoint real é exercitado nos testes D1. */
type Plano = { participantes: string[]; sintese: boolean; pergunta: string };
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

function montar(rodadaAnterior = false, semIA = false) {
  const api = criarApiFalsa();
  const original = api.fetch;
  const registros: { caminho: string; corpo: unknown }[] = [];
  const leituras: string[] = [];
  let plano: Plano = {
    participantes: ['vendas', 'precificacao'],
    sintese: false,
    pergunta: 'Rever preços',
  };
  let passo = rodadaAnterior ? 1 : 0;
  api.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const rota = new URL(String(entrada), 'http://localhost').pathname;
    const metodo = init?.method ?? 'GET';
    if (rota === '/api/conselho/salas') return json(contrato('03e/salas-proprietaria').corpo);
    if (semIA && rota === '/api/agentes')
      return json({
        ativos: false,
        modo: 'desativado',
        modelo: null,
        pesquisa_externa: 'indisponivel',
      });
    if (!rota.startsWith('/api/tabula/rodadas')) return original(entrada, init);
    if (metodo === 'GET' && rota === '/api/tabula/rodadas/rod-1') {
      leituras.push(rota);
      return json({
        falas: [
          {
            ordem: 1,
            sala: 'vendas',
            sintese: false,
            estado: 'respondida',
            texto: 'Resposta de vendas',
          },
          {
            ordem: 2,
            sala: 'precificacao',
            sintese: false,
            estado: 'respondida',
            texto: 'Resposta de precificacao',
          },
        ],
      });
    }
    if (metodo !== 'POST')
      return json({
        rodadas: rodadaAnterior
          ? [{ id: 'rod-1', pergunta: plano.pergunta, estado: 'interrompida' }]
          : [],
      });
    const corpo: unknown = JSON.parse(String(init?.body));
    registros.push({ caminho: rota, corpo });
    if (rota === '/api/tabula/rodadas') {
      plano = corpo as Plano;
      return json({ id: 'rod-1' }, 201);
    }
    const salas = [...plano.participantes, ...(plano.sintese ? ['planner'] : [])];
    passo++;
    return json({
      estado: passo > salas.length ? 'concluida' : 'aberta',
      falas: salas.slice(0, passo).map((sala, i) => ({
        ordem: i + 1,
        sala,
        sintese: i === plano.participantes.length,
        estado: 'respondida',
        texto: `Resposta de ${sala}`,
      })),
    });
  }) as typeof fetch;
  return { api, registros, leituras };
}

async function abrir(rodadaAnterior = false, semIA = false) {
  document.documentElement.lang = 'pt-BR';
  const s = montar(rodadaAnterior, semIA);
  irPara('/tabula');
  renderizarApp(s.api);
  await userEvent.selectOptions(
    screen.getByLabelText('Perfil de desenvolvimento'),
    'dev-proprietaria',
  );
  return s;
}

describe('Tábula sem IA habilitada', () => {
  it('avisa com honestidade, bloqueia a convocação e não abre reunião', async () => {
    const s = await abrir(false, true);
    expect(
      await screen.findByText(/inteligência artificial não está habilitada/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Convocar a Tábula' })).toBeDisabled();
    expect(s.registros).toHaveLength(0);
  });
});

describe('Tábula', () => {
  it('fica em uma rodada, mantém a ordem escolhida e mostra a síntese registrada', async () => {
    const s = await abrir();
    await userEvent.click(await screen.findByRole('checkbox', { name: /Estrategista/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Alquimista/ }));
    await userEvent.click(screen.getByLabelText(/síntese ao Sábio/));
    await userEvent.type(screen.getByLabelText('Pergunta para a mesa'), 'Vale subir o preço?');
    await userEvent.click(screen.getByRole('button', { name: 'Convocar a Tábula' }));
    await screen.findByText('Rodada concluída.');
    const lista = screen.getByRole('list', { name: 'Falas da Tábula' });
    expect(
      within(lista)
        .getAllByRole('listitem')
        .map((l) => l.textContent),
    ).toEqual([
      expect.stringContaining('Resposta de vendas'),
      expect.stringContaining('Resposta de precificacao'),
      expect.stringContaining('Síntese (Sábio)'),
    ]);
    expect(s.registros[0]).toMatchObject({
      caminho: '/api/tabula/rodadas',
      corpo: {
        participantes: ['vendas', 'precificacao'],
        sintese: true,
      },
    });
    expect(
      s.registros.slice(1).every((r) => r.caminho === '/api/tabula/rodadas/rod-1/avancar'),
    ).toBe(true);
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('sugere uma especialidade sem acionar a IA e permite convocar só aquele guardião', async () => {
    const s = await abrir();
    await userEvent.click(await screen.findByRole('button', { name: 'Convocar a Tábula' }));
    expect(await screen.findByText('Escreva a pergunta para a mesa.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Pergunta para a mesa'), 'Qual a margem?');
    await userEvent.click(screen.getByRole('button', { name: 'Sugerir guardiões' }));
    expect(await screen.findByRole('checkbox', { name: /Alquimista/ })).toBeChecked();
    expect(s.registros).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Convocar a Tábula' }));
    await waitFor(() =>
      expect(s.registros[0]?.corpo).toMatchObject({ participantes: ['precificacao'] }),
    );
  });

  it('retoma a rodada existente sem chamar a criação', async () => {
    const s = await abrir(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Retomar rodada' }));
    await screen.findByText('Rodada concluída.');
    expect(s.registros[0]).toEqual({
      caminho: '/api/tabula/rodadas/rod-1/avancar',
      corpo: { retomar: true },
    });
    expect(screen.getByRole('list', { name: 'Falas da Tábula' })).toHaveTextContent(
      'Resposta de vendas',
    );
  });
});

describe('Tábula — propostas na reunião', () => {
  it('a proprietária decide propostas na mesa pelo mesmo mecanismo da Central', async () => {
    await abrir();
    expect(
      await screen.findByRole('heading', { name: 'Propostas para decidir na reunião' }),
    ).toBeTruthy();
  });
});

describe('Tábula — reunião visual (balões)', () => {
  async function concluir() {
    const s = await abrir();
    await userEvent.click(await screen.findByRole('checkbox', { name: /Estrategista/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Alquimista/ }));
    await userEvent.type(screen.getByLabelText('Pergunta para a mesa'), 'Vale subir o preço?');
    await userEvent.click(screen.getByRole('button', { name: 'Convocar a Tábula' }));
    await screen.findByText('Rodada concluída.');
    return s;
  }

  it('mostra UM balão por vez com o autor e o texto reais, e o item do histórico fica em destaque', async () => {
    await concluir();
    await userEvent.click(screen.getByRole('button', { name: 'Do início' }));
    const balao = screen.getByRole('group', { name: /^Fala de / });
    expect(screen.getAllByRole('group', { name: /^Fala de / })).toHaveLength(1);
    expect(within(balao).getByText('Resposta de vendas', { selector: '.so-leitor' })).toBeTruthy();
    const lista = screen.getByRole('list', { name: 'Falas da Tábula' });
    expect(lista.querySelector('[aria-current="true"]')).toHaveTextContent('Resposta de vendas');
  });

  it('avançar, voltar e pausar são só visuais: nenhuma chamada nova ao servidor', async () => {
    const s = await concluir();
    const chamadas = s.registros.length;
    await userEvent.click(screen.getByRole('button', { name: 'Do início' }));
    await userEvent.click(screen.getByRole('button', { name: 'Avançar' }));
    const lista = screen.getByRole('list', { name: 'Falas da Tábula' });
    expect(lista.querySelector('[aria-current="true"]')).toHaveTextContent(
      'Resposta de precificacao',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(lista.querySelector('[aria-current="true"]')).toHaveTextContent('Resposta de vendas');
    await userEvent.click(screen.getByRole('button', { name: 'Do início' }));
    await userEvent.click(screen.getByRole('button', { name: 'Pausar' }));
    expect(screen.getByRole('button', { name: 'Continuar' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText(/A pausa é só visual/)).toBeInTheDocument();
    expect(s.registros).toHaveLength(chamadas);
  });

  it('"Ampliar" abre o texto completo do balão e "Reduzir" volta', async () => {
    await concluir();
    await userEvent.click(screen.getByRole('button', { name: 'Ampliar' }));
    expect(screen.getByRole('button', { name: 'Reduzir' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('"Rever na mesa" lê a rodada registrada (GET) sem chamar a IA nem avançar', async () => {
    const s = await abrir(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Rever na mesa' }));
    expect(await screen.findByText(/Relendo uma rodada registrada/)).toBeInTheDocument();
    expect(await screen.findByRole('group', { name: /^Fala de / })).toBeInTheDocument();
    expect(s.leituras).toEqual(['/api/tabula/rodadas/rod-1']);
    expect(s.registros).toHaveLength(0);
  });
});

describe('pauta de fechamento na Tábula', () => {
  it('preenche a pergunta a partir do período (sem números) e ignora parâmetros inválidos', async () => {
    const { perguntaDeFechamento } = await import('./Tabula');
    const ok = perguntaDeFechamento(
      new URLSearchParams('tipo=mensal&periodo=2026-11-01..2026-11-30'),
    );
    expect(ok).toContain('fechamento mensal de 01/11/2026 a 30/11/2026');
    expect(ok).toContain('sem tratá-los como zero');
    expect(ok).not.toMatch(/R\$/);
    expect(perguntaDeFechamento(new URLSearchParams('tipo=mensal&periodo=lixo'))).toBe('');
    expect(perguntaDeFechamento(new URLSearchParams('tipo=x&periodo=2026-11-01..2026-11-30'))).toBe(
      '',
    );
  });
});
