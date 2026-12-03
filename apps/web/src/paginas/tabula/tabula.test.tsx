import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';
import { contrato } from '../../testes/contratos';

/** Servidor de teste: cada conversa/mensagem recebe um id e a resposta do guardião é roteirizada (SÓ regressão; não é IA real). */
type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

function montar() {
  const api = criarApiFalsa();
  const original = api.fetch;
  const envios: { sala: string; texto: string }[] = [];
  const registros: { caminho: string; corpo: Obj }[] = [];
  const salaDaConversa = new Map<string, string>();
  const textoDaConversa = new Map<string, string>();
  api.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada), 'http://localhost');
    const metodo = init?.method ?? 'GET';
    if (metodo === 'POST' && url.pathname.startsWith('/api/tabula/rodadas')) {
      const corpo = JSON.parse(String(init?.body)) as Obj;
      registros.push({ caminho: url.pathname, corpo });
      return url.pathname === '/api/tabula/rodadas'
        ? json({ id: 'rod-1' }, 201)
        : json({ ok: true }, 201);
    }
    if (url.pathname === '/api/conselho/salas')
      return json(contrato<Obj>('03e/salas-proprietaria').corpo);
    if (metodo === 'POST' && url.pathname === '/api/conversas') {
      const sala = JSON.parse(String(init?.body)).sala as string;
      const id = `c-${salaDaConversa.size + 1}`;
      salaDaConversa.set(id, sala);
      return json({ id, sala }, 201);
    }
    const msg = /^\/api\/conversas\/([^/]+)\/mensagens$/.exec(url.pathname);
    if (metodo === 'POST' && msg) {
      const texto = JSON.parse(String(init?.body)).texto as string;
      textoDaConversa.set(msg[1]!, texto);
      envios.push({ sala: salaDaConversa.get(msg[1]!)!, texto });
      return json({ mensagem_id: `m-${msg[1]}`, entrada_id: null }, 202);
    }
    const det = /^\/api\/conversas\/([^/]+)$/.exec(url.pathname);
    if (det) {
      const id = det[1]!;
      const sala = salaDaConversa.get(id)!;
      return json({
        conversa: { id, sala, criado_em: 1800000000000, oculta: false },
        mensagens: [
          {
            id: `m-${id}`,
            criado_em: 1800000000000,
            conteudo: textoDaConversa.get(id),
            conteudo_oculto: false,
            entrada: null,
            resposta: {
              id: `r-${id}`,
              guardiao: sala,
              estado: 'respondida',
              texto: `Resposta de ${sala}`,
              fontes: [],
              numeros: [],
              erro: null,
              modelo: 'roteirizado',
              acoes: [],
            },
          },
        ],
        total_mensagens: 1,
        proximo_cursor: null,
      });
    }
    return original(entrada, init);
  }) as typeof fetch;
  return { api, envios, registros };
}

describe('Tábula', () => {
  it('rodada em ordem: cada guardião vê o que os anteriores disseram e o Sábio faz a síntese', async () => {
    document.documentElement.lang = 'pt-BR';
    const s = montar();
    irPara('/tabula');
    renderizarApp(s.api);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    await userEvent.click(await screen.findByLabelText(/Estrategista/));
    await userEvent.click(screen.getByLabelText(/Alquimista/));
    await userEvent.click(screen.getByLabelText(/síntese ao Sábio/));
    await userEvent.type(screen.getByLabelText('Pergunta para a mesa'), 'Vale subir o preço?');
    await userEvent.click(screen.getByRole('button', { name: 'Convocar a Tábula' }));
    const lista = await screen.findByRole('list', { name: 'Falas da Tábula' }, { timeout: 5000 });
    await waitFor(() => expect(within(lista).getAllByRole('listitem')).toHaveLength(3));
    expect(s.envios.map((e) => e.sala)).toEqual(['vendas', 'precificacao', 'planner']);
    expect(s.envios[0]!.texto).not.toContain('Já disseram');
    expect(s.envios[1]!.texto).toContain('Já disseram');
    expect(s.envios[1]!.texto).toContain('Resposta de vendas');
    expect(s.envios[2]!.texto).toContain('síntese');
    // registro persistente: rodada aberta, 3 falas (2 + síntese) e conclusão
    expect(s.registros.map((r) => r.caminho)).toEqual([
      '/api/tabula/rodadas',
      '/api/tabula/rodadas/rod-1/falas',
      '/api/tabula/rodadas/rod-1/falas',
      '/api/tabula/rodadas/rod-1/falas',
      '/api/tabula/rodadas/rod-1/concluir',
    ]);
    expect(s.registros[3]!.corpo.sintese).toBe(true);
    expect(s.registros[4]!.corpo.estado).toBe('concluida');
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('exige pergunta e ao menos dois guardiões antes de gastar qualquer resposta', async () => {
    document.documentElement.lang = 'pt-BR';
    const s = montar();
    irPara('/tabula');
    renderizarApp(s.api);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Convocar a Tábula' }));
    expect(await screen.findByText('Escreva a pergunta para a mesa.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Pergunta para a mesa'), 'Oi');
    await userEvent.click(screen.getByRole('button', { name: 'Convocar a Tábula' }));
    expect(await screen.findByText('Escolha pelo menos dois guardiões.')).toBeInTheDocument();
    expect(s.envios).toHaveLength(0);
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
