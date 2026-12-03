import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  COMPROMISSOS_PADRAO,
  criarApiFalsa,
  irPara,
  renderizarApp,
  SENTINELA,
  violacoesAxe,
} from '../../testes/apoio';

const entrar = (usuario: string) =>
  userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);

async function abrir(
  usuario: string,
  compromissos: unknown = COMPROMISSOS_PADRAO,
  conteudos?: unknown,
) {
  document.documentElement.lang = 'pt-BR';
  irPara('/planner');
  const api = criarApiFalsa();
  api.definir('/api/compromissos', compromissos);
  if (conteudos) api.definir('/api/conteudos', conteudos);
  renderizarApp(api, { agora: () => new Date('2026-12-02T18:00:00Z') });
  await entrar(usuario);
  return api;
}
beforeEach(() => window.localStorage.clear());

describe('Planner', () => {
  it('separa atrasados, próximos dias e sem data; só pendentes; sem inventar prazo', async () => {
    await abrir('dev-proprietaria', {
      compromissos: [
        ...COMPROMISSOS_PADRAO.compromissos,
        {
          id: 'cm9',
          tipo: 'tarefa',
          origem_tipo: 'x',
          origem_id: 'y',
          responsavel: 'planner',
          descricao: 'Sem data definida',
          prazo: null,
          estado: 'pendente',
          evidencia_conclusao: null,
          motivo_cancelamento: null,
        },
        {
          id: 'cm8',
          tipo: 'fornecedor',
          origem_tipo: 'x',
          origem_id: 'y',
          responsavel: 'producao',
          descricao: 'Ligar para o atacado',
          prazo: '2026-12-04',
          estado: 'pendente',
          evidencia_conclusao: null,
          motivo_cancelamento: null,
        },
      ],
    });
    expect(await screen.findByRole('heading', { name: 'Planner' })).toBeInTheDocument();
    const atrasados = screen.getByRole('region', { name: /Atrasados \(1\)/ });
    expect(atrasados).toHaveTextContent('entrega');
    const proximos = screen.getByRole('region', { name: /Próximos 14 dias/ });
    expect(within(proximos).getByText(/Ligar para o atacado/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /Sem data \(1\)/ })).toHaveTextContent(
      'Nada foi presumido',
    );
    // concluído e cancelado nunca aparecem; textos livres de encerramento nunca são lidos
    expect(document.body.textContent).not.toContain(SENTINELA.evidencia);
    expect(document.body.textContent).not.toContain(SENTINELA.motivo);
  });

  it('acessibilidade: sem violações do axe', async () => {
    await abrir('dev-proprietaria');
    await screen.findByRole('heading', { name: 'Planner' });
    expect(await violacoesAxe()).toEqual([]);
  });

  it('Marketing não abre o Planner (sem alertas:ler) e não faz a requisição', async () => {
    const api = await abrir('dev-marketing');
    expect((await screen.findAllByText(/Sem permissão/i)).length).toBeGreaterThan(0);
    expect(api.contar('/api/compromissos')).toBe(0);
  });

  it('cada compromisso pendente oferece Concluir/Cancelar (abre o Informar já preenchido) e há lembretes', async () => {
    await abrir('dev-proprietaria');
    await screen.findByRole('heading', { name: /Lembretes/ });
    const concluir = (await screen.findAllByRole('link', { name: 'Concluir' }))[0]!;
    expect(concluir.getAttribute('href')).toMatch(
      /^\/informar\?form=compromisso_conclusao&alvo=[A-Za-z0-9-]+$/,
    );
    expect(screen.getAllByRole('link', { name: 'Cancelar' }).length).toBeGreaterThan(0);
  });
});

describe('Planner × calendário editorial', () => {
  const calendario = (status: string, data: string) => ({
    conteudos: [
      {
        id: 'cont-9',
        categoria: 'publicacao',
        titulo: 'Post fictício de dezembro',
        plataforma: 'instagram',
        formato: 'foto',
        data_prevista: data,
        legenda: null,
        objetivo: null,
        status,
        campanha_id: null,
        versao: 1,
      },
    ],
  });

  it('mostra publicações previstas (e as que passaram sem publicar), só leitura; publicadas não aparecem', async () => {
    const api = await abrir(
      'dev-proprietaria',
      COMPROMISSOS_PADRAO,
      calendario('aprovado', '2026-12-01'),
    );
    const lista = await screen.findByRole('list', { name: 'Publicações previstas' });
    expect(lista).toHaveTextContent('Post fictício de dezembro');
    expect(lista).toHaveTextContent('data já passou');
    expect(api.chamadas.every((c) => c.metodo === 'GET')).toBe(true);
  });

  it('publicação já registrada como publicada não entra', async () => {
    await abrir(
      'dev-proprietaria',
      COMPROMISSOS_PADRAO,
      calendario('publicado_manualmente', '2026-12-03'),
    );
    expect(await screen.findByText(/Nenhuma publicação prevista/)).toBeInTheDocument();
  });
});
