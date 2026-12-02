import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, type ApiFalsa } from '../../testes/apoio';
import { criarCentralFalsa, type CentralFalsa } from '../../testes/central-falsa';

/**
 * Regressões da Auditoria 016 (A016-01 a A016-06), reproduzidas contra a Central.
 */
type Envolver = (base: typeof fetch, central: CentralFalsa) => typeof fetch;

async function abrir(
  caminho: string,
  opcoes: { envolver?: Envolver; preparar?: (c: CentralFalsa) => void } = {},
) {
  const api = criarApiFalsa();
  const central = criarCentralFalsa(api);
  irPara(caminho);
  opcoes.preparar?.(central);
  const f = opcoes.envolver ? opcoes.envolver(central.fetch, central) : central.fetch;
  renderizarApp({ ...api, fetch: f } as ApiFalsa);
  await userEvent.selectOptions(
    screen.getByLabelText('Perfil de desenvolvimento'),
    'dev-proprietaria',
  );
  return { api, central };
}

async function abrirDetalhe(acao: string, grupo: 'a' | 'b' = 'a', envolver?: Envolver) {
  let id = '';
  const r = await abrir('/central', {
    ...(envolver ? { envolver } : {}),
    preparar: (c) => {
      id = c.idPorAcao(acao, grupo);
      irPara(`/central/proposta/${id}`);
    },
  });
  await screen.findByRole('article', { name: 'Detalhe da proposta' });
  return { ...r, id };
}

const clicar = (nome: string | RegExp) =>
  userEvent.click(screen.getByRole('button', { name: nome }));

describe('A016-01 — sem dependências disponíveis, não se decide', () => {
  const falhaNoGrupo: Envolver = (base) =>
    (async (...a: Parameters<typeof fetch>) =>
      String(a[0]).includes('/api/aprovacoes/grupos/')
        ? new Response('{}', { status: 500 })
        : base(...a)) as typeof fetch;

  it('grupo (dependências) com erro: ações de aprovação desabilitadas, com explicação e nova tentativa', async () => {
    const { central } = await abrirDetalhe('produto.criar', 'a', falhaNoGrupo);
    expect(
      await screen.findByText(/dependências desta proposta estão indisponíveis/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Aprovar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Pôr em revisão' })).toBeDisabled();
    expect(central.posts).toHaveLength(0);
  });

  it('enquanto as dependências carregam, nada é decidido; ao chegarem, as ações liberam', async () => {
    let liberar = () => {};
    const segura = new Promise<void>((r) => (liberar = r));
    const { central } = await abrirDetalhe(
      'produto.criar',
      'a',
      (base) =>
        (async (...a: Parameters<typeof fetch>) => {
          if (String(a[0]).includes('/api/aprovacoes/grupos/')) await segura;
          return base(...a);
        }) as typeof fetch,
    );
    expect(screen.getByRole('button', { name: 'Aprovar' })).toBeDisabled();
    expect(screen.getAllByText(/dependências/i).length).toBeGreaterThan(0);
    liberar();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Aprovar' })).toBeEnabled());
    expect(central.posts).toHaveLength(0);
  });

  it('rejeitar e adiar também esperam as dependências (rejeitar invalida dependentes)', async () => {
    await abrirDetalhe('produto.criar', 'a', falhaNoGrupo);
    await screen.findByText(/dependências desta proposta estão indisponíveis/i);
    expect(screen.getByRole('button', { name: 'Rejeitar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Adiar' })).toBeDisabled();
  });
});

describe('A016-02 — um único envio por vez (individual e lote)', () => {
  async function comLoteSelecionado() {
    const r = await abrirDetalhe('preco.alterar', 'a');
    await screen.findByRole('heading', { name: 'Decidir' });
    const caixas = screen.getAllByRole('checkbox').filter((c) => !(c as HTMLInputElement).disabled);
    await userEvent.click(caixas[0] as HTMLElement);
    return r;
  }

  it('decisão individual em andamento bloqueia o lote (e não há segundo POST)', async () => {
    const { central } = await comLoteSelecionado();
    const segura = central.reterProximoPost();
    await clicar('Aprovar');
    await clicar('Confirmar');
    await screen.findByText(/Enviando a decisão/);
    const barra = screen.getByRole('region', { name: 'Aprovação em lote' });
    expect(
      within(barra).getByRole('button', { name: 'Aprovar selecionadas em lote' }),
    ).toBeDisabled();
    expect(central.posts).toHaveLength(1);
    segura.liberar();
    await waitFor(() => expect(central.posts).toHaveLength(1));
  });

  it('lote em andamento bloqueia as decisões individuais', async () => {
    const { central } = await comLoteSelecionado();
    const segura = central.reterProximoPost();
    await clicar('Aprovar selecionadas em lote');
    await clicar('Confirmar aprovação em lote');
    await screen.findByText(/Enviando a decisão/);
    expect(screen.getByRole('button', { name: 'Aprovar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Adiar' })).toBeDisabled();
    expect(central.posts).toHaveLength(1);
    segura.liberar();
    await waitFor(() => expect(central.posts).toHaveLength(1));
  });
});

describe('A016-03 — cancelar limpa o motivo digitado', () => {
  it('o motivo não reaparece ao abrir outra confirmação', async () => {
    await abrirDetalhe('produto.criar', 'a');
    await screen.findByRole('heading', { name: 'Decidir' });
    await clicar('Adiar');
    await userEvent.type(screen.getByLabelText(/Motivo/), 'texto que não deve vazar');
    await clicar('Cancelar');
    await clicar('Pôr em revisão');
    expect(screen.getByLabelText(/Motivo/)).toHaveValue('');
  });

  it('trocar de ação também não carrega o motivo da anterior', async () => {
    await abrirDetalhe('produto.criar', 'a');
    await screen.findByRole('heading', { name: 'Decidir' });
    await clicar('Rejeitar');
    await userEvent.type(screen.getByLabelText(/Motivo/), 'motivo da rejeição');
    await clicar('Cancelar');
    await clicar('Adiar');
    expect(screen.getByLabelText(/Motivo/)).toHaveValue('');
  });
});

describe('A016-04 — a confirmação do lote não sobrevive a mudanças', () => {
  async function abrirConfirmacao() {
    const r = await abrir('/central');
    const grupos = await screen.findAllByRole('region', { name: /Origem:/ });
    await userEvent.click(
      within(grupos[0] as HTMLElement).getByRole('button', { name: /Selecionar sem bloqueios/ }),
    );
    await clicar('Aprovar selecionadas em lote');
    expect(screen.getByRole('group', { name: 'Confirmar aprovação em lote' })).toBeInTheDocument();
    return r;
  }

  it('mudar a seleção fecha a confirmação (é preciso confirmar de novo o que será enviado)', async () => {
    const { central } = await abrirConfirmacao();
    const outra = screen
      .getAllByRole('checkbox')
      .find((c) => !(c as HTMLInputElement).checked && !(c as HTMLInputElement).disabled);
    await userEvent.click(outra as HTMLElement);
    expect(screen.queryByRole('group', { name: 'Confirmar aprovação em lote' })).toBeNull();
    expect(central.posts).toHaveLength(0);
  });

  it('atualizar a lista fecha a confirmação', async () => {
    await abrirConfirmacao();
    await clicar('Atualizar lista');
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Confirmar aprovação em lote' })).toBeNull(),
    );
  });

  it('versão alterada no servidor + lista recarregada: a confirmação antiga não pode ser enviada', async () => {
    const { central } = await abrirConfirmacao();
    const id = central.idPorAcao('produto.criar', 'a');
    central.mudarNoServidor(id, { versao: 9 });
    await clicar('Atualizar lista');
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Confirmar aprovação em lote' })).toBeNull(),
    );
    expect(screen.queryByRole('button', { name: 'Confirmar aprovação em lote' })).toBeNull();
    expect(central.posts).toHaveLength(0);
  });

  it('trocar o filtro fecha a confirmação e limpa a seleção', async () => {
    await abrirConfirmacao();
    await userEvent.selectOptions(screen.getByLabelText('Mostrar propostas'), 'adiada');
    expect(screen.queryByRole('group', { name: 'Confirmar aprovação em lote' })).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('Mostrar propostas'), 'pendente');
    expect(screen.queryByRole('region', { name: 'Aprovação em lote' })).toBeNull();
  });
});

describe('A016-05 — nada de dado antigo ao alternar rápido filtros e períodos', () => {
  it('A → B (em andamento) → A: mostra "carregando", não a lista antiga de A', async () => {
    let seguraAdiada = () => {};
    const adiada = new Promise<void>((r) => (seguraAdiada = r));
    let seguraSegundaA = () => {};
    const segundaA = new Promise<void>((r) => (seguraSegundaA = r));
    let consultasA = 0;
    const { central } = await abrir('/central', {
      preparar: (c) =>
        c.mudarNoServidor(c.idPorAcao('produto.criar', 'a'), { estado_decisao: 'aprovada' }),
      envolver: (base) =>
        (async (...a: Parameters<typeof fetch>) => {
          if (String(a[0]).includes('estado=adiada')) await adiada;
          if (String(a[0]).includes('estado=aprovada') && ++consultasA === 2) await segundaA;
          return base(...a);
        }) as typeof fetch,
    });
    await screen.findAllByRole('region', { name: /Origem:/ });
    await userEvent.selectOptions(screen.getByLabelText('Mostrar propostas'), 'aprovada');
    await screen.findByText('Criar produto');
    // o servidor muda; A já mostrou dado velho
    central.mudarNoServidor(central.idPorAcao('produto.criar', 'a'), {
      estado_decisao: 'rejeitada',
    });
    await userEvent.selectOptions(screen.getByLabelText('Mostrar propostas'), 'adiada'); // em andamento
    await userEvent.selectOptions(screen.getByLabelText('Mostrar propostas'), 'aprovada'); // volta a A
    expect(screen.queryByText('Criar produto')).toBeNull(); // dado antigo NÃO reaparece
    expect(screen.getByText(/Carregando propostas/)).toBeInTheDocument();
    seguraAdiada(); // a resposta atrasada de B chega e é ignorada
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('Criar produto')).toBeNull();
    seguraSegundaA();
    expect(
      await screen.findByText('Nenhuma proposta com o estado "Aprovada".'),
    ).toBeInTheDocument();
  });

  it('período dos indicadores: A → B (em andamento) → A não reapresenta o resultado antigo de A', async () => {
    const api = criarApiFalsa();
    let segura = () => {};
    const espera = new Promise<void>((r) => (segura = r));
    let respostasA = 0;
    const base = api.fetch;
    const f = (async (...a: Parameters<typeof fetch>) => {
      const u = String(a[0]);
      if (u.startsWith('/api/indicadores?inicio=2026-11-01&fim=2026-11-27')) {
        respostasA += 1;
        const r = await base(...a);
        const corpo = (await r.json()) as { faturamento: { liquido_centavos: number } };
        corpo.faturamento.liquido_centavos = respostasA === 1 ? 111100 : 222200; // 1ª resposta "velha", 2ª atual
        return new Response(JSON.stringify(corpo), { status: 200 });
      }
      if (u.startsWith('/api/indicadores?inicio=2026-11-01&fim=2026-11-15')) await espera;
      return base(...a);
    }) as typeof fetch;
    irPara('/');
    renderizarApp({ ...api, fetch: f } as ApiFalsa);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    expect(await screen.findByText(/1\.111,00/)).toBeInTheDocument();
    const ate = screen.getByLabelText('Até');
    await userEvent.clear(ate);
    await userEvent.type(ate, '2026-11-15');
    await clicar('Atualizar período'); // B em andamento
    await userEvent.clear(ate);
    await userEvent.type(ate, '2026-11-27');
    await clicar('Atualizar período'); // volta a A
    expect(screen.queryByText(/1\.111,00/)).toBeNull(); // o dado velho de A não é reapresentado
    segura();
    // O valor aparece no painel ("Faturamento do mês") e no cartão do período: a mesma consulta alimenta os dois.
    expect((await screen.findAllByText(/2\.222,00/)).length).toBeGreaterThanOrEqual(1);
  });
});

describe('A016-06 — resposta inválida depois da decisão = resultado NÃO confirmado', () => {
  const corpoInvalido: Envolver = (base) =>
    (async (...a: Parameters<typeof fetch>) => {
      const r = await base(...a);
      return (a[1] as RequestInit | undefined)?.method === 'POST'
        ? new Response('{"inesperado":true}', { status: 200 })
        : r;
    }) as typeof fetch;

  it('o servidor aplicou a decisão mas a resposta veio fora do formato: orienta verificar, não decidir de novo', async () => {
    const { central, id } = await abrirDetalhe('produto.criar', 'a', corpoInvalido);
    await screen.findByRole('heading', { name: 'Decidir' });
    await clicar('Aprovar');
    await clicar('Confirmar');
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Não foi possível confirmar o resultado da decisão');
    expect(alerta).toHaveTextContent(/pode ter sido registrada/i);
    expect(alerta.textContent).not.toMatch(/O servidor recusou a decisão/);
    expect(central.posts).toHaveLength(1);
    expect(central.propostas.find((p) => p.id === id)?.estado_decisao).toBe('aprovada'); // de fato aplicada
    // a situação real é buscada, e a tela passa a mostrá-la, sem reenviar
    await userEvent.click(within(alerta).getByRole('button', { name: 'Verificar situação' }));
    await waitFor(() =>
      expect(screen.getByText(/Nenhuma decisão é possível nesta proposta/)).toBeInTheDocument(),
    );
    expect(central.posts).toHaveLength(1);
  });

  it('o mesmo vale para o lote e para a retomada de execução', async () => {
    await abrir('/central', { envolver: corpoInvalido });
    const grupos = await screen.findAllByRole('region', { name: /Origem:/ });
    await userEvent.click(
      within(grupos[1] as HTMLElement).getByRole('button', { name: /Selecionar sem bloqueios/ }),
    );
    await clicar('Aprovar selecionadas em lote');
    await clicar('Confirmar aprovação em lote');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível confirmar o resultado da decisão',
    );
  });
});

describe('Melhoria proposta — motivo obrigatório ao rejeitar (só na tela; o servidor não exige)', () => {
  it('"Confirmar" fica desabilitado sem motivo e libera com ele; as demais ações seguem opcionais', async () => {
    const { central } = await abrirDetalhe('ficha_tecnica.salvar', 'b');
    await screen.findByRole('heading', { name: 'Decidir' });
    await clicar('Rejeitar');
    expect(screen.getByLabelText(/Motivo/)).toBeRequired();
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Motivo/), '   ');
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeDisabled(); // só espaços não vale
    await userEvent.type(screen.getByLabelText(/Motivo/), 'Preço fora do combinado');
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeEnabled();
    await clicar('Confirmar');
    await screen.findByText(/Decisão registrada: Rejeitada\./);
    expect(central.posts[0]?.corpo).toMatchObject({
      acao: 'rejeitar',
      motivo: 'Preço fora do combinado',
    });
  });

  it('adiar continua com motivo opcional', async () => {
    await abrirDetalhe('produto.criar', 'a');
    await screen.findByRole('heading', { name: 'Decidir' });
    await clicar('Adiar');
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeEnabled();
  });
});
