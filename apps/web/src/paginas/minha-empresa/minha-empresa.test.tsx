import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  criarApiFalsa,
  INDICADORES_PADRAO,
  PROPOSTAS_PADRAO,
  renderizarApp,
  SENTINELA,
  SENTINELAS_DE_TEXTO_LIVRE,
  type ApiFalsa,
} from '../../testes/apoio';

const brl = (v: string) => `R$ ${v}`; // toHaveTextContent normaliza o espaço fixo

async function comoProprietaria(api = criarApiFalsa()) {
  const r = renderizarApp(api);
  await userEvent.selectOptions(
    screen.getByLabelText('Perfil de desenvolvimento'),
    'dev-proprietaria',
  );
  await screen.findByRole('heading', { name: 'Visão geral' });
  return { api, ...r };
}
async function comoProducao(api = criarApiFalsa()) {
  const r = renderizarApp(api);
  await userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), 'dev-producao');
  await screen.findByRole('heading', { name: 'Visão geral' });
  return { api, ...r };
}

const cartao = (nome: string | RegExp) => screen.getByRole('region', { name: nome });
const aguardarCartao = (nome: string | RegExp) => screen.findByRole('region', { name: nome });
const contadorDoMenu = () =>
  within(screen.getByRole('navigation')).getByRole('link', { name: /^Central de aprovações/ });

describe('Minha empresa — leitura da proprietária (03A-7)', () => {
  it('mostra os cartões com os valores EXATOS do servidor, formatados por um único formatador', async () => {
    await comoProprietaria();
    const fat = await aguardarCartao('Faturamento líquido');
    await waitFor(() => expect(fat).toHaveTextContent(brl('1.450,00')));
    expect(fat).toHaveTextContent(`Reconhecido${brl('1.500,00')}`);
    expect(fat).toHaveTextContent(`Devoluções${brl('50,00')}`);
    expect(cartao('Contas a receber')).toHaveTextContent(`Em aberto${brl('800,00')}`);
    expect(cartao('Contas a receber')).toHaveTextContent(`Vencido${brl('120,00')}`);
    expect(cartao('Contas a pagar')).toHaveTextContent(`Vencido${brl('0,00')}`);
    expect(cartao('Caixa no período')).toHaveTextContent(brl('320,50'));
  });

  it('saldo desconhecido e lucro/margem são "Sem informação", nunca zero', async () => {
    await comoProprietaria();
    const caixa = await aguardarCartao('Caixa no período');
    expect(caixa).toHaveTextContent('Saldo final · Caixa físico');
    expect(
      within(caixa)
        .getByText(/Saldo final · Caixa físico/)
        .closest('.linha'),
    ).toHaveTextContent('Sem informação');
    expect(within(caixa).getByText('Incompleto')).toBeInTheDocument();
    const lucro = cartao('Lucro e margem');
    expect(lucro).toHaveTextContent('Sem informação');
    expect(lucro).toHaveTextContent('Parâmetros financeiros não configurados');
    expect(lucro).not.toHaveTextContent('Q7');
    expect(cartao('Despesas do período')).toHaveTextContent('R$ 234,50');
    expect(lucro).not.toHaveTextContent(brl('0,00'));
  });

  it('apuração incompleta avisa e traduz as pendências conhecidas', async () => {
    await comoProprietaria();
    expect(await screen.findByText('Apuração incompleta')).toBeInTheDocument();
    expect(screen.getByText('Movimentos financeiros não conciliados: 2')).toBeInTheDocument();
  });

  it('todo cartão informa a fonte do dado', async () => {
    await comoProprietaria();
    await aguardarCartao('Faturamento líquido');
    await screen.findByText('Reajuste do brigadeiro');
    await screen.findByText(/validade_alimentar/);
    for (const r of screen.getAllByRole('region')) expect(r).toHaveTextContent(/Fonte: /);
  });

  it('alertas ficam separados por domínio (estoque/validade, compromissos, financeiro)', async () => {
    await comoProprietaria();
    const estoque = await aguardarCartao('Alertas de estoque e validade');
    expect(estoque).toHaveTextContent('1 alerta aberto');
    expect(estoque).toHaveTextContent('validade_alimentar · lote lote-1');
    expect(await aguardarCartao('Prazos de compromissos')).toHaveTextContent('entrega · producao');
    expect(await aguardarCartao('Vencimentos financeiros')).toHaveTextContent('parcela parc-1');
  });

  it('a proprietária vê a descrição dos compromissos, e só dos pendentes', async () => {
    await comoProprietaria();
    const c = await aguardarCartao('Compromissos pendentes');
    await waitFor(() => expect(c).toHaveTextContent(SENTINELA.descricao));
    expect(c).toHaveTextContent('1 pendente');
    expect(c).toHaveTextContent('prazo 30/11/2026');
    expect(c).not.toHaveTextContent('cancelado');
  });

  it('nenhum campo de texto livre protegido chega à tela (evidência, motivo, detalhes, observações, cliente)', async () => {
    await comoProprietaria();
    await aguardarCartao('Compromissos pendentes');
    await screen.findByText(/validade_alimentar/);
    for (const s of SENTINELAS_DE_TEXTO_LIVRE) expect(document.body.innerHTML, s).not.toContain(s);
  });
});

describe('Minha empresa — consistência dos indicadores (03A-7)', () => {
  it('o contador do menu e o cartão coincidem (mesma fonte)', async () => {
    await comoProprietaria();
    expect(await screen.findByText('2 propostas pendentes')).toBeInTheDocument();
    expect(contadorDoMenu()).toHaveTextContent('2');
    expect(contadorDoMenu()).toHaveAccessibleName(/2 aprovações pendentes/);
  });

  it('zero pendências: cartão vazio e contador do menu em 0 (zero conhecido, não "sem informação")', async () => {
    const api = criarApiFalsa();
    api.definir('/api/aprovacoes', { propostas: [] });
    await comoProprietaria(api);
    expect(await screen.findByText('Nenhuma proposta pendente de decisão.')).toBeInTheDocument();
    expect(contadorDoMenu()).toHaveTextContent('0');
  });

  it('proposta já decidida não conta, nem no cartão nem no menu', async () => {
    const api = criarApiFalsa();
    const [a, b] = PROPOSTAS_PADRAO.propostas as unknown as [
      Record<string, unknown>,
      Record<string, unknown>,
    ];
    api.definir('/api/aprovacoes', { propostas: [a, { ...b, estado_decisao: 'aprovada' }] });
    await comoProprietaria(api);
    expect(await screen.findByText('1 proposta pendente')).toBeInTheDocument();
    expect(contadorDoMenu()).toHaveTextContent('1');
    expect(screen.queryByText('Compra de leite condensado')).toBeNull();
  });

  it('a consulta pede só as pendentes ao servidor', async () => {
    const { api } = await comoProprietaria();
    await screen.findByText('2 propostas pendentes');
    expect(api.chamadas.some((c) => c.caminho === '/api/aprovacoes?estado=pendente')).toBe(true);
  });

  it('no limite da rota (200), o número é apresentado como "200+"', async () => {
    const api = criarApiFalsa();
    const base = PROPOSTAS_PADRAO.propostas[0] as Record<string, unknown>;
    api.definir('/api/aprovacoes', {
      propostas: Array.from({ length: 200 }, (_, i) => ({ ...base, id: `p${i}`, titulo: `T${i}` })),
    });
    await comoProprietaria(api);
    expect(await screen.findByText('200+ propostas pendentes')).toBeInTheDocument();
    expect(contadorDoMenu()).toHaveTextContent('200+');
  });

  it('a lista de alertas no limite não finge ser o total', async () => {
    const api = criarApiFalsa();
    const base = { dominio: 'estoque_minimo', item_tipo: 'insumo', item_id: 'i', janela: 'j' };
    api.definir('/api/alertas', {
      alertas: Array.from({ length: 500 }, (_, k) => ({ ...base, id: `a${k}` })),
    });
    await comoProprietaria(api);
    expect(await screen.findByText(/500 ou mais alertas abertos/)).toBeInTheDocument();
  });

  describe.each([
    ['indicadores', '/api/indicadores', /Faturamento líquido/, 'Indicadores do período'],
    ['aprovações', '/api/aprovacoes', /Aprovações pendentes/, 'Aprovações'],
    [
      'alertas operacionais',
      '/api/alertas',
      /Alertas de estoque e validade/,
      'Alertas de estoque e validade',
    ],
    [
      'alertas de compromissos',
      '/api/alertas/prazos',
      /Prazos de compromissos/,
      'Prazos de compromissos',
    ],
    ['compromissos', '/api/compromissos', /Compromissos pendentes/, 'Compromissos pendentes'],
  ])('falha da consulta de %s', (_nome, rota) => {
    it('mostra erro só no(s) cartão(ões) afetado(s), sem zero nem dado antigo, e recupera com "Tentar de novo"', async () => {
      const api: ApiFalsa = criarApiFalsa();
      api.definir(rota, 'falha-500');
      await comoProprietaria(api);
      const alertas = await screen.findAllByRole('alert');
      expect(alertas.length).toBeGreaterThanOrEqual(1);
      for (const a of alertas)
        expect(a).toHaveTextContent('O servidor não conseguiu responder agora.');
      // O cartão com erro não mostra número algum.
      for (const a of alertas)
        expect(a.closest('section')).not.toHaveTextContent(/\d+\s+(pendente|alerta|proposta)/);
      // Os demais cartões continuam normais.
      expect(screen.getAllByRole('region').length).toBeGreaterThan(alertas.length);
      if (rota !== '/api/aprovacoes')
        expect(await screen.findByText('2 propostas pendentes')).toBeInTheDocument();
      if (rota === '/api/aprovacoes')
        expect(
          within(screen.getByRole('navigation')).getByRole('link', {
            name: /^Central de aprovações/,
          }),
        ).not.toHaveTextContent(/\d/);

      // Recuperação.
      api.definir(
        rota,
        rota === '/api/aprovacoes'
          ? PROPOSTAS_PADRAO
          : rota === '/api/indicadores'
            ? INDICADORES_PADRAO
            : rota === '/api/alertas'
              ? { alertas: [] }
              : { alertas: [], compromissos: [] },
      );
      const botoes = screen.getAllByRole('button', { name: 'Tentar de novo' });
      await userEvent.click(botoes[0] as HTMLElement);
      await waitFor(() =>
        expect(screen.queryAllByRole('alert').length).toBeLessThan(alertas.length),
      );
    });
  });

  it('"Tentar de novo" volta ao estado de carregamento (nunca mostra o dado anterior enquanto busca)', async () => {
    const api = criarApiFalsa();
    api.definir('/api/compromissos', 'falha-500');
    await comoProprietaria(api);
    await screen.findByRole('alert');
    api.definir('/api/compromissos', { compromissos: [] });
    const retida = api.reter('/api/compromissos');
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText(/Carregando…/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    retida.liberar();
    expect(await screen.findByText('Nenhum compromisso pendente.')).toBeInTheDocument();
  });

  it('falha de rede também é só do cartão afetado', async () => {
    const api = criarApiFalsa();
    api.definir('/api/indicadores', 'falha-rede');
    await comoProprietaria(api);
    expect(await screen.findByText('Sem conexão com o servidor.')).toBeInTheDocument();
    expect(await screen.findByText('2 propostas pendentes')).toBeInTheDocument();
  });

  it('resposta em formato inesperado vira erro do cartão (fail-closed)', async () => {
    const api = criarApiFalsa();
    api.definir('/api/indicadores', { faturamento: { liquido_centavos: '1450' } });
    await comoProprietaria(api);
    expect(
      await screen.findByText('A resposta do servidor veio em um formato inesperado.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/1\.450/)).toBeNull();
  });

  it('período inválido não dispara requisição; válido consulta o servidor com as datas informadas', async () => {
    const { api } = await comoProprietaria();
    await aguardarCartao('Faturamento líquido');
    const antes = api.contar('/api/indicadores');
    const ate = screen.getByLabelText('Até');
    await userEvent.clear(ate);
    await userEvent.type(ate, '2026-10-01');
    await userEvent.click(screen.getByRole('button', { name: 'Atualizar período' }));
    expect(
      await screen.findByText('A data final não pode ser anterior à data inicial.'),
    ).toBeInTheDocument();
    expect(api.contar('/api/indicadores')).toBe(antes);

    await userEvent.clear(ate);
    await userEvent.type(ate, '2026-11-15');
    await userEvent.click(screen.getByRole('button', { name: 'Atualizar período' }));
    await waitFor(() =>
      expect(
        api.chamadas.some((c) => c.caminho === '/api/indicadores?inicio=2026-11-01&fim=2026-11-15'),
      ).toBe(true),
    );
  });

  it('o período inicial vem do relógio injetado (mês corrente até hoje)', async () => {
    const { api } = await comoProprietaria();
    await aguardarCartao('Faturamento líquido');
    expect(
      api.chamadas.some((c) => c.caminho === '/api/indicadores?inicio=2026-11-01&fim=2026-11-27'),
    ).toBe(true);
  });
});

describe('Minha empresa — Produção (matriz V6, N2/N5/N6)', () => {
  it('só consulta o que o perfil pode ver: nada de indicadores, aprovações nem alertas financeiros', async () => {
    const { api } = await comoProducao();
    await aguardarCartao('Compromissos pendentes');
    await aguardarCartao('Alertas de estoque e validade');
    expect(api.contar('/api/indicadores')).toBe(0);
    expect(api.contar('/api/aprovacoes')).toBe(0);
    expect(api.chamadas.some((c) => c.caminho.includes('vencimento_financeiro'))).toBe(false);
    expect(screen.queryByRole('region', { name: 'Vencimentos financeiros' })).toBeNull();
    expect(screen.queryByRole('region', { name: /Faturamento|Aprovações/ })).toBeNull();
    expect(
      screen.getByText(/Não aparecem para o seu perfil: indicadores, aprovações\./),
    ).toBeInTheDocument();
  });

  it('compromissos com tipo, responsável, prazo e estado, SEM descrição, evidência nem motivo', async () => {
    await comoProducao();
    const c = await aguardarCartao('Compromissos pendentes');
    await waitFor(() => expect(c).toHaveTextContent('entrega'));
    expect(c).toHaveTextContent('producao');
    expect(c).toHaveTextContent('prazo 30/11/2026');
    expect(c).toHaveTextContent('1 pendente');
    for (const s of [SENTINELA.descricao, ...SENTINELAS_DE_TEXTO_LIVRE])
      expect(document.body.innerHTML, s).not.toContain(s);
  });

  it('o menu não tem a Central nem contador de aprovações', async () => {
    await comoProducao();
    await aguardarCartao('Compromissos pendentes');
    expect(screen.queryByRole('link', { name: /Central de aprovações/ })).toBeNull();
    expect(within(screen.getByRole('navigation')).queryByText(/^\d+\+?$/)).toBeNull();
  });

  it('valor-sentinela em TODOS os campos livres: nenhum chega ao DOM, mesmo com respostas ricas', async () => {
    const api = criarApiFalsa();
    const rico = {
      compromissos: [
        {
          id: 'k1',
          tipo: 'entrega',
          responsavel: 'producao',
          prazo: '2026-12-01',
          estado: 'pendente',
          descricao: 'D_SENT',
          evidencia_conclusao: 'E_SENT',
          motivo_cancelamento: 'M_SENT',
          observacoes: 'O_SENT',
          cliente_nome: 'C_SENT',
          cliente_contato: 'CT_SENT',
          preco_vigente_centavos: 987654321,
        },
      ],
    };
    api.definir('/api/compromissos', rico);
    await comoProducao(api);
    await aguardarCartao('Compromissos pendentes');
    await waitFor(() => expect(screen.getAllByText(/entrega/).length).toBeGreaterThan(0));
    for (const s of [
      'D_SENT',
      'E_SENT',
      'M_SENT',
      'O_SENT',
      'C_SENT',
      'CT_SENT',
      '987654321',
      '9.876.543',
    ])
      expect(document.body.innerHTML, s).not.toContain(s);
  });
});

describe('Minha empresa — outros perfis', () => {
  it('perfil sem nenhuma permissão relevante não faz nenhuma consulta de dados', async () => {
    const api = criarApiFalsa();
    renderizarApp(api);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-marketing',
    );
    expect(
      await screen.findByText(/não tem indicadores, aprovações nem alertas/),
    ).toBeInTheDocument();
    expect(api.chamadas).toHaveLength(1);
  });
});

describe('Minha empresa — Auditoria 015: período, fuso e limites das consultas', () => {
  it('período devolvido diferente do solicitado vira erro específico; nada é exibido sob ele', async () => {
    const api = criarApiFalsa();
    api.definir('/api/indicadores', () => ({
      ...INDICADORES_PADRAO,
      periodo: { inicio: '2026-10-01', fim: '2026-10-31' },
    }));
    await comoProprietaria(api);
    expect(
      await screen.findByText('O servidor respondeu para um período diferente do solicitado.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Faturamento líquido' })).toBeNull();
    expect(screen.queryByText(/1\.450/)).toBeNull();
  });

  it('"hoje" usa o fuso da empresa: 28/11 às 02:30 UTC ainda é 27/11 em São Paulo', async () => {
    const api = criarApiFalsa();
    renderizarApp(api, { agora: () => new Date('2026-11-28T02:30:00Z') });
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    await screen.findByRole('heading', { name: 'Visão geral' });
    await waitFor(() =>
      expect(
        api.chamadas.some((c) => c.caminho === '/api/indicadores?inicio=2026-11-01&fim=2026-11-27'),
      ).toBe(true),
    );
    expect(screen.getByLabelText('Até')).toHaveValue('2026-11-27');
    expect(screen.getByText(/fuso America\/Sao_Paulo/)).toBeInTheDocument();
  });

  it('aprovações no limite SEM nenhuma pendente entre as recebidas: "Sem informação", nunca "nenhuma"', async () => {
    const api = criarApiFalsa();
    const base = PROPOSTAS_PADRAO.propostas[0] as unknown as Record<string, unknown>;
    api.definir('/api/aprovacoes', {
      propostas: Array.from({ length: 200 }, (_, i) => ({
        ...base,
        id: `p${i}`,
        estado_decisao: 'aprovada',
      })),
    });
    await comoProprietaria(api);
    const cartao = await aguardarCartao('Aprovações pendentes');
    await waitFor(() => expect(cartao).toHaveTextContent('Sem informação'));
    expect(cartao).not.toHaveTextContent('Nenhuma proposta pendente');
    // O contador do menu não afirma número nenhum.
    expect(contadorDoMenu()).not.toHaveTextContent(/\d/);
    expect(contadorDoMenu()).toHaveAccessibleName(/indisponível/);
  });

  it('compromissos no limite de 500 sem pendentes entre eles: "Sem informação" (pendentes vêm por último na rota)', async () => {
    const api = criarApiFalsa();
    api.definir('/api/compromissos', {
      compromissos: Array.from({ length: 500 }, (_, i) => ({
        id: `c${i}`,
        tipo: 'tarefa',
        responsavel: 'planner',
        prazo: null,
        estado: 'concluido',
        descricao: 'x',
      })),
    });
    await comoProprietaria(api);
    const cartao = await aguardarCartao('Compromissos pendentes');
    await waitFor(() => expect(cartao).toHaveTextContent('Sem informação'));
    expect(cartao).not.toHaveTextContent('Nenhum compromisso pendente');
  });

  it('compromissos no limite com 3 pendentes: "3+" e aviso de que pode haver mais', async () => {
    const api = criarApiFalsa();
    const lista = Array.from({ length: 500 }, (_, i) => ({
      id: `c${i}`,
      tipo: 'tarefa',
      responsavel: 'planner',
      prazo: null,
      estado: i >= 497 ? 'pendente' : 'concluido',
      descricao: 'x',
    }));
    api.definir('/api/compromissos', { compromissos: lista });
    await comoProprietaria(api);
    const cartao = await aguardarCartao('Compromissos pendentes');
    await waitFor(() => expect(cartao).toHaveTextContent('3+ pendentes'));
    expect(cartao).toHaveTextContent('pode haver mais');
  });

  it('abaixo do limite o zero continua sendo "nenhum" (zero conhecido)', async () => {
    const api = criarApiFalsa();
    api.definir('/api/compromissos', { compromissos: [] });
    await comoProprietaria(api);
    expect(await screen.findByText('Nenhum compromisso pendente.')).toBeInTheDocument();
  });
});
