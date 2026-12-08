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
    const v = await violacoesAxe();
    expect(v).toEqual([]);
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
    await abrir('dev-proprietaria', COMPROMISSOS_PADRAO, calendario('publicado', '2026-12-03'));
    expect(await screen.findByText(/Nenhuma publicação prevista/)).toBeInTheDocument();
  });

  it('calendário editorial: visões mensal, semanal e diária; publicação aprovada com estado no texto', async () => {
    await abrir('dev-proprietaria');
    const regiao = await screen.findByRole('region', { name: 'Calendário editorial' });
    for (const nome of [/^mês$/i, /^semana$/i, /^dia$/i])
      expect(within(regiao).getByRole('button', { name: nome })).toBeInTheDocument();
    const lista = await screen.findByRole('list', { name: 'Eventos do calendário' });
    expect(lista).toHaveTextContent('Agendada ·');
    expect(lista).toHaveTextContent('Post fictício de Páscoa');
    expect(screen.getByText(/Modo simulado/)).toBeInTheDocument();
    await userEvent.click(within(regiao).getByRole('button', { name: /^semana$/i }));
    expect(regiao.querySelector('.fc-timeGridWeek-view')).not.toBeNull();
  });

  it('quadro de publicações: botão acessível só prepara a proposta (nada muda sozinho)', async () => {
    const api = await abrir('dev-proprietaria');
    const quadro = await screen.findByRole('heading', { name: 'Quadro de publicações' });
    expect(quadro).toBeInTheDocument();
    const agendadas = screen.getByRole('region', { name: 'Agendadas' });
    expect(agendadas).toHaveTextContent('Post fictício de Páscoa');
    await userEvent.click(
      within(agendadas).getByRole('button', { name: /Propor mudança: Cancelar publicação/ }),
    );
    expect(await screen.findByText(/Proposta pronta/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cancelar publicação' })).toHaveAttribute(
      'href',
      expect.stringContaining('social_cancelar'),
    );
    expect(api.contar('/api/social/publicacoes')).toBeGreaterThan(0);
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('produção não vê o calendário (sem conteudo:ler) e não consulta a fila', async () => {
    const api = await abrir('dev-producao');
    await screen.findByRole('heading', { name: 'Planner' });
    expect(screen.queryByRole('region', { name: 'Calendário editorial' })).toBeNull();
    expect(api.contar('/api/social/publicacoes')).toBe(0);
  });
});

describe('Planner × rotinas recorrentes (F06)', () => {
  it('mostra rotinas e ocorrências calculadas pelo servidor, com atalhos para a Central', async () => {
    await abrir('dev-proprietaria');
    const lista = await screen.findByRole('list', { name: 'Rotinas' });
    expect(lista).toHaveTextContent('Conferir validade dos lotes (fictício)');
    expect(lista).toHaveTextContent('Semanal');
    expect(lista).toHaveTextContent('sem data de encerramento');
    const ocorrencias = within(lista).getByRole('list', {
      name: 'Ocorrências de Conferir validade dos lotes (fictício)',
    });
    expect(ocorrencias).toHaveTextContent('Hoje');
    expect(ocorrencias).toHaveTextContent('avisar em');
    expect(
      within(ocorrencias).getAllByRole('link', { name: 'Concluir ou dispensar' })[0],
    ).toHaveAttribute('href', '/informar?form=rotina_acao&alvo=rot-1&versao=2&data=2027-01-04');
    expect(await violacoesAxe(document.body)).toEqual([]);
  });
});

describe('Planner × redes e sugestões automáticas (F07)', () => {
  it('mostra o painel das redes, as sugestões e deixa claro que integrações estão desativadas', async () => {
    await abrir('dev-proprietaria');
    expect(await screen.findByText(/Integrações externas desativadas/)).toBeInTheDocument();
    const sugestoes = await screen.findByRole('list', { name: 'Sugestões automáticas' });
    expect(sugestoes).toHaveTextContent('Mensagem de cliente sem resposta');
    expect(within(sugestoes).getByRole('link', { name: 'Ver clientes' })).toHaveAttribute(
      'href',
      '/atendimento',
    );
    expect(screen.getByRole('list', { name: 'Publicações por situação' })).toHaveTextContent(
      'Resultado incerto: 1',
    );
    expect(screen.getByText(/Alcance real registrado: sem dado real/)).toBeInTheDocument();
    expect(screen.getByText(/nenhuma tendência é inventada/)).toBeInTheDocument();
  });
});

describe('Planner × histórico de atividades (auditoria:ler)', () => {
  it('mostra só campos estruturais e nunca identificadores', async () => {
    await abrir('dev-proprietaria');
    const lista = await screen.findByRole('list', { name: 'Histórico de atividades' });
    expect(lista).toHaveTextContent('entrada_aprovada');
    expect(lista).toHaveTextContent('Pessoa');
    expect(document.body.textContent).not.toContain('SEGREDO-ATOR-ID');
    expect(document.body.textContent).not.toContain('SEGREDO-ENTIDADE-ID');
  });
  it('quem não tem auditoria:ler não vê a seção nem consulta a rota', async () => {
    const api = await abrir('dev-producao');
    await screen.findByRole('heading', { name: 'Planner' });
    expect(screen.queryByRole('list', { name: 'Histórico de atividades' })).toBeNull();
    expect(api.contar('/api/auditoria')).toBe(0);
  });
});
