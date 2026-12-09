import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  criarApiFalsa,
  irPara,
  renderizarApp,
  violacoesAxe,
  type ApiFalsa,
} from '../../testes/apoio';
import { criarCentralFalsa, type CentralFalsa } from '../../testes/central-falsa';

interface Cenario {
  api: ApiFalsa;
  central: CentralFalsa;
}

async function abrir(
  caminho = '/central',
  usuario = 'dev-proprietaria',
  preparar?: (c: CentralFalsa) => void,
): Promise<Cenario> {
  const api = criarApiFalsa();
  const central = criarCentralFalsa(api);
  irPara(caminho);
  preparar?.(central); // pode trocar o endereço (ex.: abrirDetalhe)
  renderizarApp({ ...api, fetch: central.fetch } as ApiFalsa);
  await userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);
  return { api, central };
}

const pendentesDe = (c: CentralFalsa) =>
  c.propostas.filter((p) => p.estado_decisao === 'pendente').length;
const menu = () => screen.getByRole('navigation');

async function abrirDetalhe(
  acao: string,
  grupo: 'a' | 'b' = 'b',
  preparar?: (c: CentralFalsa, id: string) => void,
) {
  let id = '';
  const cen = await abrir('/central', 'dev-proprietaria', (c) => {
    id = c.idPorAcao(acao, grupo);
    preparar?.(c, id);
    irPara(`/central/proposta/${id}`);
  });
  await screen.findByRole('article', { name: 'Detalhe da proposta' });
  await screen.findByRole('heading', { name: 'Decidir' });
  return { ...cen, id };
}

describe('Central de aprovações — lista (03B)', () => {
  it('o menu mostra a Central com o contador; a lista é agrupada por origem com decisão e execução separadas', async () => {
    const { central } = await abrir();
    expect(
      await screen.findByRole('heading', { name: 'Central de aprovações', level: 1 }),
    ).toBeInTheDocument();
    const grupos = await screen.findAllByRole('region', { name: /Origem:/ });
    expect(grupos).toHaveLength(2);
    expect(
      within(grupos[0] as HTMLElement).getAllByText(/Aguardando decisão/).length,
    ).toBeGreaterThan(0);
    expect(
      within(grupos[0] as HTMLElement).getAllByText(/Execução: Não iniciada/).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByRole('link', { name: /^Central de aprovações/, current: 'page' }),
    ).toHaveAccessibleName(new RegExp(`${pendentesDe(central)} aprovações pendentes`));
  });

  it('contador do menu, cartão de Minha empresa e cabeçalho da Central mostram o MESMO número', async () => {
    const { central } = await abrir('/');
    const n = pendentesDe(central);
    expect(await screen.findByText(`${n} propostas pendentes`)).toBeInTheDocument();
    expect(within(menu()).getByRole('link', { name: /^Central de aprovações/ })).toHaveTextContent(
      String(n),
    );
    await userEvent.click(screen.getByRole('link', { name: 'Abrir a Central de aprovações' }));
    expect(await screen.findByText(/Aguardando decisão:/, { selector: 'p' })).toHaveTextContent(
      String(n),
    );
    expect(within(menu()).getByRole('link', { name: /^Central de aprovações/ })).toHaveTextContent(
      String(n),
    );
  });

  it('depois de aprovar uma proposta, o contador do menu e da Central diminuem juntos', async () => {
    const { central, id } = await abrirDetalhe('produto.criar', 'a');
    const antes = pendentesDe(central);
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await screen.findByText(/Decisão registrada: Aprovada\./);
    await waitFor(() =>
      expect(
        within(menu()).getByRole('link', { name: /^Central de aprovações/ }),
      ).toHaveTextContent(String(antes - 1)),
    );
    expect(central.propostas.find((p) => p.id === id)?.estado_decisao).toBe('aprovada');
    expect(screen.getByText(/Aguardando decisão:/, { selector: 'p' })).toHaveTextContent(
      String(antes - 1),
    );
  });

  it('filtros: "Aprovadas" consulta o servidor com o estado e mostra o vazio quando não há', async () => {
    const { api } = await abrir();
    await screen.findAllByRole('region', { name: /Origem:/ });
    await userEvent.selectOptions(screen.getByLabelText('Mostrar propostas'), 'aprovada');
    expect(
      await screen.findByText('Nenhuma proposta com o estado "Aprovada".'),
    ).toBeInTheDocument();
    expect(api.chamadas.some((c) => c.caminho === '/api/aprovacoes?estado=aprovada')).toBe(true);
    await userEvent.selectOptions(screen.getByLabelText('Mostrar propostas'), 'todas');
    expect((await screen.findAllByRole('region', { name: /Origem:/ })).length).toBeGreaterThan(0);
  });

  it('sem nenhuma pendência: estado vazio e contador em 0', async () => {
    await abrir('/central', 'dev-proprietaria', (c) => {
      for (const p of c.propostas) p.estado_decisao = 'rejeitada';
    });
    expect(await screen.findByText('Nenhuma proposta aguardando decisão.')).toBeInTheDocument();
    expect(screen.getByText(/Aguardando decisão:/, { selector: 'p' })).toHaveTextContent('0');
  });

  it('erro na lista: mensagem, "Tentar de novo" e recuperação', async () => {
    const api = criarApiFalsa();
    const central = criarCentralFalsa(api);
    let falhar = true;
    const f = (async (...a: Parameters<typeof fetch>) =>
      falhar && String(a[0]).startsWith('/api/aprovacoes?estado=pendente')
        ? new Response('{}', { status: 500 })
        : central.fetch(...a)) as typeof fetch;
    irPara('/central');
    renderizarApp({ ...api, fetch: f } as ApiFalsa);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    expect(
      await screen.findByText('O servidor não conseguiu responder agora.'),
    ).toBeInTheDocument();
    falhar = false;
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Tentar de novo' })[0] as HTMLElement,
    );
    expect((await screen.findAllByRole('region', { name: /Origem:/ })).length).toBe(2);
  });

  it('carregando: mostra o estado e não afirma número algum', async () => {
    const api = criarApiFalsa();
    const central = criarCentralFalsa(api);
    let liberar = () => {};
    const segura = new Promise<void>((r) => (liberar = r));
    const f = (async (...a: Parameters<typeof fetch>) => {
      if (String(a[0]).startsWith('/api/aprovacoes?estado=pendente')) await segura;
      return central.fetch(...a);
    }) as typeof fetch;
    irPara('/central');
    renderizarApp({ ...api, fetch: f } as ApiFalsa);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    expect(await screen.findByText(/Carregando propostas/)).toBeInTheDocument();
    expect(screen.getByText(/Aguardando decisão:/, { selector: 'p' })).toHaveTextContent('…');
    liberar();
    expect((await screen.findAllByRole('region', { name: /Origem:/ })).length).toBe(2);
  });

  it('lista no limite de 200 sem nenhuma pendente entre as recebidas: "Sem informação", nunca "nenhuma"', async () => {
    const api = criarApiFalsa();
    const central = criarCentralFalsa(api);
    const base = central.propostas[0] as Record<string, unknown>;
    const cheia = {
      propostas: Array.from({ length: 200 }, (_, i) => ({
        ...base,
        id: `p${i}`,
        titulo: 'Origem fictícia',
        estado_decisao: 'aprovada',
      })),
    };
    const f = (async (...a: Parameters<typeof fetch>) =>
      String(a[0]).startsWith('/api/aprovacoes?estado=pendente')
        ? new Response(JSON.stringify(cheia), { status: 200 })
        : central.fetch(...a)) as typeof fetch;
    irPara('/central');
    renderizarApp({ ...api, fetch: f } as ApiFalsa);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    await waitFor(() =>
      expect(screen.getByText(/Aguardando decisão:/, { selector: 'p' })).toHaveTextContent(
        'Sem informação',
      ),
    );
    await waitFor(() => expect(screen.getAllByText(/limite/).length).toBeGreaterThan(0));
    expect(screen.queryByText('Nenhuma proposta aguardando decisão.')).toBeNull();
  });
});

describe('Central — acesso (Política A, negação por padrão)', () => {
  it.each(['dev-producao', 'dev-atendimento', 'dev-marketing'])(
    '%s: /central mostra "Sem permissão" e não consulta nada',
    async (usuario) => {
      const { api } = await abrir('/central', usuario);
      expect(await screen.findByRole('heading', { name: 'Sem permissão' })).toBeInTheDocument();
      expect(api.chamadas.map((c) => c.caminho)).toEqual(['/api/sessao']);
      expect(screen.queryByRole('link', { name: /Central de aprovações/ })).toBeNull();
    },
  );

  it('acesso direto a uma proposta por endereço também é bloqueado sem permissão', async () => {
    const { api } = await abrir('/central/proposta/abc-123', 'dev-producao');
    expect(await screen.findByRole('heading', { name: 'Sem permissão' })).toBeInTheDocument();
    expect(api.chamadas.map((c) => c.caminho)).toEqual(['/api/sessao']);
  });

  it('identificador inválido na URL: página não encontrada, sem requisição à Central', async () => {
    const { api } = await abrir('/central/proposta/../financeiro');
    expect(
      await screen.findByRole('heading', { name: 'Página não encontrada' }),
    ).toBeInTheDocument();
    // (A lista de pendências do menu continua a existir; o que não pode haver é consulta a uma proposta.)
    expect(api.chamadas.some((c) => c.caminho.includes('/api/aprovacoes/propostas'))).toBe(false);
  });

  it('perfil que só lê a Central (sem aprovacoes:decidir) não vê botões de decisão nem seleção em lote', async () => {
    const { id } = await abrirDetalhe('produto.criar', 'a', (c) => c.semPermissaoDeDecidir());
    expect(screen.getByText(/pode ler a Central, mas não decidir/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aprovar' })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(id).toBeTruthy();
  });

  it('guardiões só propõem: o detalhe diz quem propôs e não há ação em nome de guardião', async () => {
    await abrirDetalhe('receita.criar', 'b');
    expect(screen.getByText(/Proposta de .* \(guardiões só propõem\)/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /guardi/i })).toBeNull();
  });
});

describe('Central — detalhe, bloqueios, dependências e histórico', () => {
  it('mostra estados separados, antes/depois, faltantes, dependências inseparáveis, efeitos e histórico', async () => {
    await abrirDetalhe('receita.criar', 'a');
    expect(screen.getByText('Decisão')).toBeInTheDocument();
    expect(screen.getByText('Execução')).toBeInTheDocument();
    expect(screen.getByText(/Aprovar não é executar/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Antes e depois' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Dependências' })).toBeInTheDocument();
    expect(await screen.findAllByText(/Inseparável/)).not.toHaveLength(0);
    expect(screen.getByRole('heading', { name: /Efeitos/ })).toBeInTheDocument();
    expect(screen.getByText('Nenhuma decisão humana registrada ainda.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Perguntas do grupo' })).toBeInTheDocument();
  });

  it('proposta com faltantes lista as informações que faltam', async () => {
    await abrirDetalhe('insumo.criar', 'a');
    expect(screen.getByText('alergênicos')).toBeInTheDocument();
    expect(screen.getByText('preço de compra')).toBeInTheDocument();
  });

  it('valores monetários do antes/depois passam pelo formatador único; "sem valor anterior" é "Sem informação", nunca zero', async () => {
    await abrirDetalhe('preco.alterar', 'a');
    expect(await screen.findByText('R$ 12,90')).toBeInTheDocument();
    const antes = screen.getByRole('heading', { name: 'Antes' }).parentElement as HTMLElement;
    expect(within(antes).getByText('Sem informação')).toBeInTheDocument();
    expect(antes).not.toHaveTextContent('0,00');
  });

  it('bloqueios aparecem com o motivo e impedem aprovar (botão desabilitado com explicação)', async () => {
    await abrirDetalhe('insumo.criar', 'b', (c, id) =>
      c.mudarNoServidor(id, { bloqueios: ['Produto "Bolo" inexistente ou inativo no cardápio.'] }),
    );
    expect(
      screen.getByText('Produto "Bolo" inexistente ou inativo no cardápio.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Aprovar' })).toBeDisabled();
    expect(screen.getByText(/Há bloqueios pendentes/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rejeitar' })).toBeEnabled();
  });

  it('ação sensível: sinalizada e não aprovável', async () => {
    await abrirDetalhe('insumo.criar', 'b', (c, id) =>
      c.mudarNoServidor(id, { nivel: 'sensivel' }),
    );
    expect(screen.getAllByText(/Ação sensível/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Aprovar' })).toBeDisabled();
  });

  it('decisão individual (preço): sinalizada e com "manter o preço" disponível', async () => {
    await abrirDetalhe('preco.alterar', 'a');
    expect(screen.getByText('Decisão individual obrigatória')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Aprovar mantendo o preço atual' }),
    ).toBeInTheDocument();
  });

  it('proposta invalidada por dependência: explica o motivo com link e não oferece decisão', async () => {
    const { id } = await abrirDetalhe('insumo.criar', 'b', (c, pid) => {
      const origem = c.idPorAcao('ficha_tecnica.salvar', 'b');
      c.mudarNoServidor(pid, {
        estado_decisao: 'invalidada',
        motivo_estado: `DEPENDENCIA_INVALIDA: ${origem}`,
      });
    });
    expect(screen.getByText(/Invalidada porque a proposta/)).toBeInTheDocument();
    expect(screen.getByText(/Nada foi executado/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aprovar' })).toBeNull();
    expect(screen.getByText(/Nenhuma decisão é possível nesta proposta/)).toBeInTheDocument();
    expect(id).toBeTruthy();
  });

  it('proposta inexistente (404): erro com mensagem, sem dados', async () => {
    await abrir('/central/proposta/nao-existe');
    expect(await screen.findByText('Não encontramos esta informação.')).toBeInTheDocument();
  });

  it('"Corrigir e recalcular" fica indisponível, com a razão, nos tipos sem regra de recálculo definida (nada é simulado)', async () => {
    await abrirDetalhe('produto.criar', 'a');
    expect(
      await screen.findByRole('button', { name: /Corrigir e recalcular \(indisponível\)/ }),
    ).toBeDisabled();
    expect(screen.getByText(/regra de recálculo deste tipo não está definida/)).toBeInTheDocument();
  });
});

describe('Central — decisões (humana, confirmada, sem duplicar)', () => {
  it('toda decisão pede confirmação: cancelar não envia nada', async () => {
    const { central } = await abrirDetalhe('produto.criar', 'a');
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
    expect(screen.getByRole('group', { name: /Confirmar: Aprovar/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(central.posts).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Aprovar' })).toBeInTheDocument();
  });

  it('aprovar envia a decisão com a versão lida; decisão e execução ficam separadas', async () => {
    const { central, id } = await abrirDetalhe('produto.criar', 'a');
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText(/Decisão registrada: Aprovada\./)).toBeInTheDocument();
    expect(central.posts).toHaveLength(1);
    expect(central.posts[0]).toMatchObject({
      caminho: `/api/aprovacoes/propostas/${id}/decisao`,
      corpo: { acao: 'aprovar', versao: 1 },
    });
    expect(screen.getByText(/A execução é feita em seguida pelo servidor/)).toBeInTheDocument();
    // Depois de recarregar: decisão aprovada, execução AINDA não iniciada (estados distintos).
    const duplos = (await screen.findByText('Decisão', { selector: 'dt' })).closest(
      'dl',
    ) as HTMLElement;
    await waitFor(() => expect(duplos).toHaveTextContent('Aprovada'));
    expect(duplos).toHaveTextContent('Não iniciada');
    expect(
      await screen.findByText(/Nenhuma decisão é possível nesta proposta/),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Aprovada/, { selector: 'td' }).catch(() => null)).toBeNull();
  });

  it('o histórico passa a mostrar a decisão registrada (rastreabilidade)', async () => {
    await abrirDetalhe('produto.criar', 'a');
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    const tabela = await screen.findByRole('table');
    expect(within(tabela).getByText('aprovar')).toBeInTheDocument();
    expect(within(tabela).getByText('dev-proprietaria')).toBeInTheDocument();
  });

  it('clique duplo em "Confirmar" envia UMA decisão só', async () => {
    const { central } = await abrirDetalhe('produto.criar', 'a');
    const segura = central.reterProximoPost();
    const u = userEvent.setup();
    await u.click(screen.getByRole('button', { name: 'Aprovar' }));
    const confirmar = screen.getByRole('button', { name: 'Confirmar' });
    await u.dblClick(confirmar);
    await u.click(screen.getByRole('button', { name: /Enviando/ }));
    expect(central.posts).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Enviando/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    expect(screen.getByText(/Não repita o clique/)).toBeInTheDocument();
    segura.liberar();
    await screen.findByText(/Decisão registrada/);
    expect(central.posts).toHaveLength(1);
  });

  it('proposta desatualizada: o servidor recusa (versão), a tela recarrega e NÃO reenvia sozinha', async () => {
    const { central, id } = await abrirDetalhe('produto.criar', 'a');
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
    central.mudarNoServidor(id, { versao: 5 }); // outra pessoa/processo alterou
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('A proposta mudou antes da sua decisão.');
    expect(alerta).toHaveTextContent('VERSAO_OBSOLETA');
    await waitFor(() => expect(screen.getByText('5')).toBeInTheDocument()); // nova versão exibida
    expect(central.posts).toHaveLength(1);
    expect(central.propostas.find((p) => p.id === id)?.estado_decisao).toBe('pendente');
    // Decidir de novo exige novo clique + nova confirmação, agora com a versão atual.
    await userEvent.click(await screen.findByRole('button', { name: 'Aprovar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await screen.findByText(/Decisão registrada/);
    expect(central.posts[1]?.corpo.versao).toBe(5);
  });

  it('falha de rede: avisa que não dá para confirmar, oferece "Verificar situação" e nunca reenvia sozinha', async () => {
    const { central } = await abrirDetalhe('produto.criar', 'a');
    central.falharProximoPost('rede');
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Não foi possível confirmar se a decisão foi registrada.');
    expect(central.posts).toHaveLength(1);
    await userEvent.click(within(alerta).getByRole('button', { name: 'Verificar situação' }));
    await waitFor(() => expect(central.posts).toHaveLength(1));
  });

  it('erro 500 do servidor: mensagem clara, sem texto técnico', async () => {
    const { central } = await abrirDetalhe('produto.criar', 'a');
    central.falharProximoPost(500);
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('O servidor não conseguiu concluir a decisão.');
    expect(alerta.textContent).not.toMatch(/stack|SELECT|Error:/);
  });

  it('decisão repetida (mesma versão): o servidor responde "já decidida" e a tela diz que nada foi duplicado', async () => {
    const { central, id } = await abrirDetalhe('produto.criar', 'a');
    // Outra aba já decidiu a mesma coisa com a mesma versão, mas esta tela ainda mostra a antiga.
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
    const r = await central.fetch(`/api/aprovacoes/propostas/${id}/decisao`, {
      method: 'POST',
      headers: { 'x-dev-usuario': 'dev-proprietaria' },
      body: JSON.stringify({ acao: 'aprovar', versao: 1 }),
    });
    expect((await r.json()).status).toBe('decidida');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText(/já estava registrada: nada foi duplicado/)).toBeInTheDocument();
  });

  it('rejeitar leva o motivo e invalida as dependentes (cascata vista depois de recarregar)', async () => {
    const { central, id } = await abrirDetalhe('ficha_tecnica.salvar', 'b');
    await userEvent.click(screen.getByRole('button', { name: 'Rejeitar' }));
    await userEvent.type(screen.getByLabelText(/Motivo/), 'Não faz sentido agora');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await screen.findByText(/Decisão registrada: Rejeitada\./);
    expect(central.posts[0]?.corpo).toEqual({
      acao: 'rejeitar',
      versao: 1,
      motivo: 'Não faz sentido agora',
    });
    expect(central.propostas.some((p) => p.estado_decisao === 'invalidada')).toBe(true);
    expect(
      await screen.findByText('Não faz sentido agora', { selector: 'td' }),
    ).toBeInTheDocument();
    expect(id).toBeTruthy();
  });

  it.each([
    ['Adiar', 'adiar', 'Adiada.'],
    ['Pôr em revisão', 'revisar', 'Posta em revisão.'],
  ])('%s envia a ação %s', async (botao, acao, texto) => {
    const { central } = await abrirDetalhe('produto.criar', 'a');
    await userEvent.click(screen.getByRole('button', { name: botao }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(
      await screen.findByText(new RegExp(`Decisão registrada: ${texto.replace('.', '\\.')}`)),
    ).toBeInTheDocument();
    expect(central.posts[0]?.corpo).toMatchObject({ acao });
  });

  it('em revisão só oferece "Voltar a aguardar" e "Rejeitar" (não aprova direto), e voltar funciona', async () => {
    await abrirDetalhe('produto.criar', 'a', (c, id) =>
      c.mudarNoServidor(id, { estado_decisao: 'em_revisao' }),
    );
    expect(screen.queryByRole('button', { name: 'Aprovar' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Rejeitar' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Voltar a aguardar decisão' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await screen.findByText(/Decisão registrada: Voltou a aguardar decisão\./);
  });

  it('adiada oferece "Voltar a aguardar" e "Pôr em revisão"', async () => {
    await abrirDetalhe('produto.criar', 'a', (c, id) =>
      c.mudarNoServidor(id, { estado_decisao: 'adiada' }),
    );
    expect(screen.getByRole('button', { name: 'Voltar a aguardar decisão' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pôr em revisão' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aprovar' })).toBeNull();
  });

  it('manter preço: só com efeito excluível; envia a ação manter_preco', async () => {
    const { central } = await abrirDetalhe('preco.alterar', 'a');
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar mantendo o preço atual' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await screen.findByText(/Decisão registrada: Aprovada mantendo o preço atual\./);
    expect(central.posts[0]?.corpo).toMatchObject({ acao: 'manter_preco' });
  });

  it('proposta sem efeito excluível não oferece "manter preço"', async () => {
    await abrirDetalhe('produto.criar', 'a');
    expect(screen.queryByRole('button', { name: /mantendo o preço/ })).toBeNull();
  });

  it('retomar execução: só para aprovada com execução com falha ou parcial', async () => {
    const { central } = await abrirDetalhe('produto.criar', 'a', (c, id) =>
      c.mudarNoServidor(id, { estado_decisao: 'aprovada', estado_execucao: 'falhou' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Retomar execução' }));
    expect(screen.getByText(/nunca repete um efeito já concluído/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await screen.findByText(/Retomada da execução solicitada/);
    expect(central.posts[0]?.caminho).toMatch(/\/execucao\/retomar$/);
  });

  it('aprovada com execução concluída não oferece retomar', async () => {
    await abrirDetalhe('produto.criar', 'a', (c, id) =>
      c.mudarNoServidor(id, { estado_decisao: 'aprovada', estado_execucao: 'concluida' }),
    );
    expect(screen.queryByRole('button', { name: 'Retomar execução' })).toBeNull();
  });

  it('sem permissão no servidor (403): mensagem e nada fingido', async () => {
    const { central } = await abrirDetalhe('produto.criar', 'a');
    central.semPermissaoDeDecidir(); // o servidor passa a recusar depois de a tela carregar
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(
      await screen.findByText('Seu perfil não tem permissão para esta decisão.'),
    ).toBeInTheDocument();
  });

  it('trocar de perfil com uma decisão em andamento descarta a resposta e não vaza nada para o novo perfil', async () => {
    const { central } = await abrirDetalhe('produto.criar', 'a');
    const segura = central.reterProximoPost();
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await screen.findByText(/Enviando a decisão/);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-producao',
    );
    await screen.findByRole('heading', { name: 'Sem permissão' });
    segura.liberar();
    await new Promise((r) => setTimeout(r, 30));
    expect(document.body.textContent).not.toContain('Decisão registrada');
    expect(document.body.textContent).not.toContain('Bolo de pote fictício');
  });
});

describe('Central — aprovação em lote', () => {
  it('só propostas elegíveis são selecionáveis: decisão individual e bloqueadas ficam desabilitadas', async () => {
    await abrir('/central', 'dev-proprietaria', (c) => {
      c.mudarNoServidor(c.idPorAcao('insumo.criar', 'b'), { bloqueios: ['Falta algo'] });
    });
    await screen.findAllByRole('region', { name: /Origem:/ });
    expect(
      screen.getByRole('checkbox', { name: 'Selecionar para lote: Alterar preço' }),
    ).toBeDisabled();
    const caixas = screen.getAllByRole('checkbox');
    expect(caixas.some((c) => (c as HTMLInputElement).disabled)).toBe(true);
    expect(caixas.some((c) => !(c as HTMLInputElement).disabled)).toBe(true);
  });

  it('seleciona as elegíveis do grupo, confirma e envia as versões lidas; nada é otimista', async () => {
    const { central } = await abrir();
    const grupos = await screen.findAllByRole('region', { name: /Origem:/ });
    await userEvent.click(
      within(grupos[0] as HTMLElement).getByRole('button', { name: /Selecionar sem bloqueios/ }),
    );
    const barra = await screen.findByRole('region', { name: 'Aprovação em lote' });
    await userEvent.click(
      within(barra).getByRole('button', { name: 'Aprovar selecionadas em lote' }),
    );
    expect(central.posts).toHaveLength(0); // pede confirmação
    await userEvent.click(
      within(barra).getByRole('button', { name: 'Confirmar aprovação em lote' }),
    );
    expect(await screen.findByText(/Lote aprovado: \d+ proposta/)).toBeInTheDocument();
    const post = central.posts[0];
    expect(post?.caminho).toBe('/api/aprovacoes/lote');
    const itens = post?.corpo.propostas as { id: string; versao: number }[];
    expect(itens.length).toBeGreaterThan(1);
    expect(itens.every((i) => i.versao === 1)).toBe(true);
    expect(itens.some((i) => i.id === central.idPorAcao('preco.alterar', 'a'))).toBe(false); // individual fora
  });

  it('o servidor recusa o lote (conjunto inseparável incompleto): mostra os motivos e nada é aprovado', async () => {
    const { central } = await abrir();
    await screen.findAllByRole('region', { name: /Origem:/ });
    await userEvent.click(
      screen.getAllByRole('checkbox', {
        name: /Selecionar para lote: Criar receita/,
      })[0] as HTMLElement,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar selecionadas em lote' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar aprovação em lote' }));
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('O servidor recusou a aprovação em lote.');
    expect(alerta).toHaveTextContent('Faltam propostas que precisam ser aprovadas juntas');
    expect(alerta).toHaveTextContent('LOTE_RECUSADO');
    expect(central.propostas.every((p) => p.estado_decisao === 'pendente')).toBe(true);
  });

  it('limpar a seleção e cancelar não enviam nada', async () => {
    const { central } = await abrir();
    await screen.findAllByRole('region', { name: /Origem:/ });
    await userEvent.click(
      screen.getAllByRole('checkbox', {
        name: /Selecionar para lote: Criar receita/,
      })[0] as HTMLElement,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar selecionadas em lote' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Limpar seleção' }));
    expect(screen.queryByRole('region', { name: 'Aprovação em lote' })).toBeNull();
    expect(central.posts).toHaveLength(0);
  });

  it('lote só existe no filtro "Aguardando decisão"', async () => {
    await abrir();
    await screen.findAllByRole('region', { name: /Origem:/ });
    await userEvent.selectOptions(screen.getByLabelText('Mostrar propostas'), 'todas');
    await screen.findAllByRole('region', { name: /Origem:/ });
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});

describe('Central — acessibilidade (axe)', () => {
  it('lista', async () => {
    await abrir();
    await screen.findAllByRole('region', { name: /Origem:/ });
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('detalhe e confirmação', async () => {
    await abrirDetalhe('preco.alterar', 'a');
    expect(await violacoesAxe(document.body)).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('erro de decisão', async () => {
    const { central } = await abrirDetalhe('produto.criar', 'a');
    central.falharProximoPost(500);
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await screen.findByRole('alert');
    expect(await violacoesAxe(document.body)).toEqual([]);
  });
});

describe('atalho para o módulo da proposta executada', () => {
  it('mapeia o tipo de ação ao módulo, sem inventar destino', async () => {
    const { moduloDaAcao } = await import('./rotulos');
    expect(moduloDaAcao('receita.criar')).toEqual({ caminho: '/receitas', nome: 'Receitas' });
    expect(moduloDaAcao('compromisso.registrar')?.caminho).toBe('/planner');
    expect(moduloDaAcao('preco.alterar')?.caminho).toBe('/precificacao');
    expect(moduloDaAcao('tipo.desconhecido')).toBeNull();
  });
});
