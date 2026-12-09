import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { decidirAcesso, itensDoMenu } from '../app/rotas';
import {
  criarApiFalsa,
  FIXTURE_PERFIS,
  irPara,
  renderizarApp,
  violacoesAxe,
  type ApiFalsa,
} from '../testes/apoio';
import { criarApi03c, IDS, type Api03c } from '../testes/api03c';

// O portão de proteção é controlado por teste: true = ambiente de dados fictícios.
const portao = vi.hoisted(() => ({ aberto: true }));
vi.mock('../seguranca', async (original) => ({
  ...(await original<typeof import('../seguranca')>()),
  exibicaoReduzidaPermitida: () => portao.aberto,
}));

beforeEach(() => {
  portao.aberto = true;
});

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const SENTINELAS = ['SENTINELA_NOME', 'SENTINELA_CONTATO', 'SENTINELA_OBSERVACOES'];
const corpo = () => document.body.textContent ?? '';

async function abrir(
  caminho: string,
  usuario: string,
  ajustar?: (a: Api03c) => void,
): Promise<{ api: ApiFalsa; a03: Api03c }> {
  const api = criarApiFalsa();
  const a03 = criarApi03c(api);
  ajustar?.(a03);
  irPara(caminho);
  renderizarApp({ ...api, fetch: a03.fetch } as ApiFalsa);
  await userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);
  return { api, a03 };
}
const chamadasDe = (api: ApiFalsa, trecho: string) =>
  api.chamadas.filter((c) => c.caminho.includes(trecho));

describe('Pedidos × detalhe da entrega (/api/entregas/:id)', () => {
  const entrega = (extra: Obj = {}) => ({
    entrega: {
      id: 'ent-x',
      data_efetiva: '2026-12-01',
      evidencia: 'SENTINELA_EVIDENCIA_ENTREGA',
      ocorrencia_id: null,
      proposta_id: 'SENTINELA_PROPOSTA',
    },
    itens: [
      {
        id: 'ei-1',
        pedido_item_id: 'pi-x',
        lote_id: null,
        quantidade: 2,
        valor_centavos: 777,
        movimento_id: 'SENTINELA_MOVIMENTO',
      },
    ],
    faturamento: [
      { id: 'f1', tipo: 'reconhecimento', competencia: '2026-12-01', valor_centavos: 777 },
    ],
    ...extra,
  });
  const idEntrega = async () => {
    const { contrato } = await import('../testes/contratos');
    const real = contrato('03c/pedido-detalhe-proprietaria').corpo as Obj;
    return (real.entregas as Obj[])[0]?.id as string;
  };

  it('proprietária: só abre o detalhe quando pedido e mostra itens e faturamento', async () => {
    const id = await idEntrega();
    const { api } = await abrir(`/pedidos/${IDS.pedido()}`, 'dev-proprietaria', (a) =>
      a.sobrescrever(`/api/entregas/${id}`, entrega()),
    );
    const botao = await screen.findByRole('button', { name: 'Ver detalhes da entrega' });
    expect(chamadasDe(api, '/api/entregas/').length).toBe(0);
    await userEvent.click(botao);
    expect(await screen.findByRole('list', { name: 'Itens da entrega' })).toHaveTextContent(
      'R$ 7,77',
    );
    expect(screen.getByRole('list', { name: 'Faturamento da entrega' })).toHaveTextContent(
      'Reconhecimento',
    );
    expect(corpo()).toContain('SENTINELA_EVIDENCIA_ENTREGA');
    for (const x of ['SENTINELA_PROPOSTA', 'SENTINELA_MOVIMENTO']) expect(corpo()).not.toContain(x);
  });

  it('Produção: mesmo que o servidor enviasse valores, faturamento e evidência, nada aparece', async () => {
    const id = await idEntrega();
    await abrir(`/pedidos/${IDS.pedido()}`, 'dev-producao', (a) =>
      a.sobrescrever(`/api/entregas/${id}`, entrega()),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Ver detalhes da entrega' }));
    expect(await screen.findByRole('list', { name: 'Itens da entrega' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Faturamento da entrega' })).toBeNull();
    for (const x of ['SENTINELA_EVIDENCIA_ENTREGA', 'R$ 7,77', 'SENTINELA_PROPOSTA'])
      expect(corpo()).not.toContain(x);
  });
});

describe('Pedidos (03C)', () => {
  it('proprietária: lista com cliente, e detalhe com valores, entregas, evidência e observações', async () => {
    await abrir('/pedidos', 'dev-proprietaria');
    expect(await screen.findByRole('heading', { name: 'Pedidos' })).toBeInTheDocument();
    expect(await screen.findByText('Cliente SENTINELA_NOME')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: /^#/ }));
    expect(await screen.findByRole('heading', { name: /Pedido #/ })).toBeInTheDocument();
    expect(await screen.findByText('R$ 12,90')).toBeInTheDocument(); // preço unitário
    expect(screen.getByText('R$ 51,60')).toBeInTheDocument(); // total do item
    expect(
      screen.getByText(/Faturamento líquido do pedido \(servidor\): R\$ 25,80/),
    ).toBeInTheDocument();
    expect(screen.getByText('SENTINELA_OBSERVACOES')).toBeInTheDocument();
    expect(screen.getByText(/Evidência de .*: Retirada fictícia/)).toBeInTheDocument();
    expect(screen.getByText(/Entrega parcial/)).toBeInTheDocument(); // situação do SERVIDOR
    expect(screen.getByText(/Pago em parte/)).toBeInTheDocument();
  });

  it('atendimento: vê cliente e valores (permissões dele), mas não lê estoque (lote sem link)', async () => {
    await abrir(`/pedidos/${IDS.pedido()}`, 'dev-atendimento');
    expect(await screen.findByText('R$ 12,90')).toBeInTheDocument();
    expect(corpo()).toContain('Cliente SENTINELA_NOME');
    expect(screen.queryByRole('link', { name: /^#[0-9a-f]{8}$/ })).toBeNull(); // lote não é link
  });

  it('Produção (dados fictícios): sem cliente, contato, observações, valores nem textos livres — mesmo que um servidor os enviasse (defesa em profundidade)', async () => {
    // O servidor real já não os envia (ver contratos03c.test.ts). Aqui INJETAMOS os campos para
    // provar que a projeção do navegador continua descartando-os.
    const { contrato } = await import('../testes/contratos');
    const real = contrato('03c/pedido-detalhe-producao').corpo as Obj;
    const injetado = {
      ...real,
      pedido: {
        ...real.pedido,
        cliente_nome: 'Cliente SENTINELA_NOME',
        cliente_contato: 'SENTINELA_CONTATO',
        observacoes: 'SENTINELA_OBSERVACOES',
      },
    };
    const { api } = await abrir(`/pedidos/${IDS.pedido()}`, 'dev-producao', (a) =>
      a.sobrescrever(`/api/pedidos/${IDS.pedido()}`, injetado),
    );
    expect(await screen.findByRole('heading', { name: /Pedido #/ })).toBeInTheDocument();
    expect((await screen.findAllByText('Bolo de pote fictício')).length).toBeGreaterThan(0);
    expect(screen.getByText(/Exposição reduzida no navegador/)).toBeInTheDocument();
    for (const s of SENTINELAS) expect(document.body.innerHTML, s).not.toContain(s);
    expect(corpo()).not.toContain('R$');
    expect(screen.queryByText('Preço unitário')).toBeNull();
    expect(screen.queryByText(/Evidência de/)).toBeNull();
    expect(chamadasDe(api, '/api/pedidos/').length).toBe(1);
  });

  it('Produção na LISTA: tampouco mostra cliente nem coluna de cliente', async () => {
    await abrir('/pedidos', 'dev-producao');
    await screen.findAllByRole('link', { name: /^#/ });
    expect(screen.queryByText('Cliente', { selector: 'th' })).toBeNull();
    for (const s of SENTINELAS) expect(document.body.innerHTML, s).not.toContain(s);
  });

  it('Produção FORA de ambiente de dados fictícios: tela BLOQUEADA, sem nenhuma consulta de pedidos', async () => {
    portao.aberto = false;
    const { api } = await abrir('/pedidos', 'dev-producao');
    expect(await screen.findByText(/bloqueada para o seu perfil/)).toBeInTheDocument();
    expect(chamadasDe(api, '/api/pedidos')).toHaveLength(0);
    expect(document.body.innerHTML).not.toContain('SENTINELA');
  });

  it('o mesmo bloqueio vale para o detalhe por endereço direto', async () => {
    portao.aberto = false;
    const { api } = await abrir(`/pedidos/${IDS.pedido()}`, 'dev-producao');
    expect(await screen.findByText(/bloqueada para o seu perfil/)).toBeInTheDocument();
    expect(chamadasDe(api, '/api/pedidos')).toHaveLength(0);
  });

  it('proprietária e atendimento NÃO dependem do portão (têm permissão própria)', async () => {
    portao.aberto = false;
    await abrir('/pedidos', 'dev-proprietaria');
    expect(await screen.findByText('Cliente SENTINELA_NOME')).toBeInTheDocument();
  });

  it('marketing: "Sem permissão" e nenhuma consulta', async () => {
    const { api } = await abrir('/pedidos', 'dev-marketing');
    expect(await screen.findByRole('heading', { name: 'Sem permissão' })).toBeInTheDocument();
    expect(chamadasDe(api, '/api/pedidos')).toHaveLength(0);
  });

  it('pedido inexistente (404 real) mostra erro, não dado', async () => {
    await abrir('/pedidos/nao-existe-123', 'dev-proprietaria');
    expect(await screen.findByText('Não encontramos esta informação.')).toBeInTheDocument();
  });

  it('erro do servidor na lista: mensagem e "Tentar de novo"', async () => {
    await abrir('/pedidos', 'dev-proprietaria', (a) =>
      a.sobrescrever('/api/pedidos', { erro: 'ERRO_INTERNO' }, 500),
    );
    expect(
      await screen.findByText('O servidor não conseguiu responder agora.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('lista vazia: estado vazio (e não "0 pedidos" fingindo dado)', async () => {
    await abrir('/pedidos', 'dev-proprietaria', (a) =>
      a.sobrescrever('/api/pedidos', { pedidos: [] }),
    );
    expect(await screen.findByText('Nenhum pedido registrado.')).toBeInTheDocument();
  });

  it('o filtro por estado só filtra o que o servidor devolveu', async () => {
    await abrir('/pedidos', 'dev-proprietaria');
    await screen.findAllByRole('link', { name: /^#/ });
    await userEvent.selectOptions(screen.getByLabelText('Mostrar pedidos'), 'confirmado');
    expect(screen.getAllByRole('link', { name: /^#/ })).toHaveLength(1);
  });
});

describe('Financeiro (03C) — só para quem tem financeiro:ler', () => {
  it('proprietária: contas com saldo conhecido, títulos e movimentos', async () => {
    await abrir('/financeiro', 'dev-proprietaria');
    expect(await screen.findByText('Conta Pix fictícia')).toBeInTheDocument();
    expect(screen.getByText('R$ 212,90')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Títulos' }));
    expect(await screen.findByText('A receber')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Movimentos' }));
    expect(await screen.findByText('Recebimento')).toBeInTheDocument();
  });

  it('saldo DESCONHECIDO é "Sem informação", nunca zero', async () => {
    await abrir('/financeiro', 'dev-proprietaria', (a) => {
      const real = (JSON.parse(JSON.stringify({})) as object, undefined);
      void real;
      a.sobrescrever('/api/financeiro/contas', {
        contas: [
          {
            id: 'c1',
            nome: 'Conta sem saldo inicial',
            tipo: 'conta_pagamento',
            natureza: 'empresarial',
            ativa: 1,
            data_abertura: null,
            saldo: { conhecido: false },
          },
        ],
      });
    });
    const linha = (await screen.findByText('Conta sem saldo inicial')).closest('tr') as HTMLElement;
    expect(within(linha).getByText(/Sem informação/)).toBeInTheDocument();
    expect(linha).not.toHaveTextContent('R$ 0,00');
  });

  it('detalhe da conta: saldo, saldo inicial vigente e movimentos', async () => {
    await abrir(`/financeiro/conta/${IDS.conta()}`, 'dev-proprietaria');
    expect(await screen.findByRole('heading', { name: 'Conta Pix fictícia' })).toBeInTheDocument();
    expect((await screen.findAllByText('R$ 212,90')).length).toBeGreaterThan(0);
    expect(screen.getByText('Vigente')).toBeInTheDocument();
    expect(screen.getByText('Soma')).toBeInTheDocument();
  });

  it('detalhe do título: parcelas, alocações e link para o pedido de origem', async () => {
    await abrir(`/financeiro/titulo/${IDS.titulo()}`, 'dev-proprietaria');
    expect(await screen.findByRole('heading', { name: /Título #/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Pedido #/ })).toHaveAttribute(
      'href',
      expect.stringContaining('/pedidos/'),
    );
    expect(screen.getAllByText('R$ 51,60').length).toBeGreaterThan(0);
    expect(screen.getAllByText('R$ 12,90', { selector: 'td' }).length).toBeGreaterThan(0);
  });

  it.each(['dev-producao', 'dev-atendimento', 'dev-marketing'])(
    '%s: "Sem permissão" e nenhuma consulta financeira',
    async (usuario) => {
      const { api } = await abrir('/financeiro', usuario);
      expect(await screen.findByRole('heading', { name: 'Sem permissão' })).toBeInTheDocument();
      expect(chamadasDe(api, '/api/financeiro')).toHaveLength(0);
      expect(screen.queryByRole('link', { name: 'Financeiro' })).toBeNull();
    },
  );

  it('endereços de detalhe também são bloqueados sem permissão', async () => {
    const { api } = await abrir(`/financeiro/conta/${IDS.conta()}`, 'dev-producao');
    expect(await screen.findByRole('heading', { name: 'Sem permissão' })).toBeInTheDocument();
    expect(chamadasDe(api, '/api/financeiro')).toHaveLength(0);
  });
});

describe('Receitas (03C)', () => {
  it('proprietária: preço de venda vigente, versões, itens com unidade e ficha incompleta com o que falta', async () => {
    await abrir(`/receitas/${IDS.receita()}`, 'dev-proprietaria');
    expect(
      await screen.findByRole('heading', { name: 'Bolo de pote fictício' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('R$ 12,90', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('1.000 g')).toBeInTheDocument(); // 1 kg do insumo, em gramas
    expect(screen.getAllByText('Incompleta').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Sem informação/).length).toBeGreaterThan(0); // custo desconhecido ≠ zero
    expect(screen.getByText('custo do insumo Mistura fictícia')).toBeInTheDocument();
    expect(screen.getAllByText(/Política de custo \(Q7\) pendente/).length).toBeGreaterThan(0);
  });

  it('Produção (dados fictícios): vê a receita e a ficha, mas NUNCA o preço de venda (D5/N2), mesmo que ele viesse', async () => {
    const bruto = (await import('../testes/contratos')).contrato('03c/receita-detalhe-producao')
      .corpo as Obj;
    expect(bruto.preco_vigente_centavos).toBeUndefined(); // o servidor real já não o envia
    // Defesa em profundidade: injeta o preço para provar que a tela continua não o mostrando.
    await abrir(`/receitas/${IDS.receita()}`, 'dev-producao', (a) =>
      a.sobrescrever(`/api/memoria/receitas/${IDS.receita()}`, {
        ...bruto,
        preco_vigente_centavos: 1290,
      }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Bolo de pote fictício' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/O preço de venda não é mostrado a este perfil/)).toBeInTheDocument();
    expect(corpo()).not.toContain('12,90');
    expect(corpo()).not.toContain('1290');
    expect(screen.getByText(/Exposição reduzida no navegador/)).toBeInTheDocument();
  });

  it('Produção fora de ambiente de dados fictícios: detalhe da receita bloqueado, sem consulta', async () => {
    portao.aberto = false;
    const { api } = await abrir(`/receitas/${IDS.receita()}`, 'dev-producao');
    expect(await screen.findByText(/bloqueada para o seu perfil/)).toBeInTheDocument();
    expect(chamadasDe(api, `/api/memoria/receitas/${IDS.receita()}`)).toHaveLength(0);
  });

  it('a LISTA de receitas (sem campo protegido) abre para Produção em qualquer ambiente', async () => {
    portao.aberto = false;
    await abrir('/receitas', 'dev-producao');
    expect(await screen.findByRole('link', { name: 'Bolo de pote fictício' })).toBeInTheDocument();
  });

  it.each(['dev-atendimento', 'dev-marketing'])(
    '%s: sem permissão em /receitas',
    async (usuario) => {
      const { api } = await abrir('/receitas', usuario);
      expect(await screen.findByRole('heading', { name: 'Sem permissão' })).toBeInTheDocument();
      expect(chamadasDe(api, '/api/memoria')).toHaveLength(0);
    },
  );
});

describe('Produção (03C)', () => {
  it('lista e detalhe: produto pelo nome, consumos com unidade e lote ligado ao estoque', async () => {
    await abrir('/producao', 'dev-producao');
    expect(await screen.findByRole('link', { name: /Bolo de pote fictício/ })).toBeInTheDocument();
    expect(screen.getByText('Realizada')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: /Bolo de pote fictício/ }));
    expect(await screen.findByRole('heading', { name: /Produção #/ })).toBeInTheDocument();
    expect(await screen.findByText('Mistura fictícia')).toBeInTheDocument();
    expect(screen.getByText('100 g')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Lote #/ })).toBeInTheDocument();
  });

  it('proprietária também vê; atendimento e marketing não', async () => {
    await abrir('/producao', 'dev-proprietaria');
    expect(await screen.findByText('Realizada')).toBeInTheDocument();
  });

  it.each(['dev-atendimento', 'dev-marketing'])(
    '%s: sem permissão em /producao',
    async (usuario) => {
      const { api } = await abrir('/producao', usuario);
      expect(await screen.findByRole('heading', { name: 'Sem permissão' })).toBeInTheDocument();
      expect(chamadasDe(api, '/api/producoes')).toHaveLength(0);
    },
  );

  it('dado ausente aparece como "Sem informação", nunca como zero', async () => {
    await abrir(`/producao/${IDS.producao()}`, 'dev-producao');
    await screen.findByRole('heading', { name: /Produção #/ });
    const planejadas = screen.getByText('Unidades planejadas').closest('.linha') as HTMLElement;
    expect(planejadas).toHaveTextContent('Sem informação');
    expect(planejadas).not.toHaveTextContent('0 un');
  });
});

describe('Estoque (03C)', () => {
  it('saldos com nome e unidade corretos (g para insumo, un para produto) e posição do servidor', async () => {
    await abrir('/estoque', 'dev-producao');
    expect(await screen.findByText('Mistura fictícia')).toBeInTheDocument();
    expect(screen.getAllByText('4.900 g').length).toBeGreaterThan(0);
    expect(screen.getAllByText('8 un').length).toBeGreaterThan(0);
    expect(screen.getByText(/Posição do servidor em 15\/01\/2027/)).toBeInTheDocument();
  });

  it('lotes: validade e estado vêm do servidor; a tela não decide "vencido"', async () => {
    await abrir('/estoque', 'dev-producao');
    await screen.findByText('Mistura fictícia');
    await userEvent.click(screen.getByRole('button', { name: 'Lotes' }));
    expect((await screen.findAllByText('Validade confirmada')).length).toBeGreaterThan(0);
    expect(screen.getByText(/a tela não decide o que está vencido/)).toBeInTheDocument();
    expect(screen.queryByText(/Vencido/)).toBeNull();
  });

  it('movimentos de estoque', async () => {
    await abrir('/estoque', 'dev-proprietaria');
    await screen.findByText('Mistura fictícia');
    await userEvent.click(screen.getByRole('button', { name: 'Movimentos' }));
    expect((await screen.findAllByText('Saída por venda')).length).toBeGreaterThan(0);
  });

  it('detalhe do lote: alergênicos incertos NUNCA são apresentados como ausência', async () => {
    await abrir(`/estoque/lote/${IDS.lote()}`, 'dev-producao');
    expect(await screen.findByRole('heading', { name: /Lote #/ })).toBeInTheDocument();
    expect(
      screen.getByText('Ausência de alergênicos comprovada').closest('.linha'),
    ).toHaveTextContent('Não');
    expect(screen.getByText(/sem informação/)).toBeInTheDocument();
    expect(
      screen.getByText(/Informação incerta nunca é apresentada como ausência/),
    ).toBeInTheDocument();
    expect(screen.getByText('Insumos consumidos para produzir este lote')).toBeInTheDocument();
  });

  it.each(['dev-atendimento', 'dev-marketing'])(
    '%s: sem permissão em /estoque e no lote',
    async (usuario) => {
      const { api } = await abrir(`/estoque/lote/${IDS.lote()}`, usuario);
      expect(await screen.findByRole('heading', { name: 'Sem permissão' })).toBeInTheDocument();
      expect(chamadasDe(api, '/api/estoque')).toHaveLength(0);
    },
  );
});

describe('Política A nas rotas e no menu da 03C', () => {
  const sessaoDe = (perfil: keyof typeof FIXTURE_PERFIS) => ({
    usuario: 'x',
    perfil,
    empresa: 'e',
    permissoes: FIXTURE_PERFIS[perfil],
    fuso: 'America/Sao_Paulo',
  });
  const ROTAS_03C = ['/pedidos', '/financeiro', '/receitas', '/producao', '/estoque'];

  it.each(Object.keys(FIXTURE_PERFIS) as (keyof typeof FIXTURE_PERFIS)[])(
    '%s: o acesso a cada área coincide com as permissões reais',
    (perfil) => {
      const permissoes = FIXTURE_PERFIS[perfil];
      const exige: Record<string, string> = {
        '/pedidos': 'pedidos:ler',
        '/financeiro': 'financeiro:ler',
        '/receitas': 'receitas:ler',
        '/producao': 'producao:ler',
        '/estoque': 'estoque:ler',
      };
      for (const r of ROTAS_03C) {
        const esperado = permissoes.includes(exige[r] as never) ? 'permitido' : 'negado';
        expect(decidirAcesso(r, sessaoDe(perfil)), `${perfil} ${r}`).toBe(esperado);
        expect(
          decidirAcesso(
            `${r === '/financeiro' ? '/financeiro/conta' : r === '/estoque' ? '/estoque/lote' : r}/algum-id`,
            sessaoDe(perfil),
          ),
          `${perfil} ${r}/id`,
        ).toBe(esperado);
      }
    },
  );

  it('o menu só tem o que o perfil pode abrir (sem item "bloqueado" por permissão)', () => {
    for (const perfil of Object.keys(FIXTURE_PERFIS) as (keyof typeof FIXTURE_PERFIS)[])
      for (const r of itensDoMenu(sessaoDe(perfil)))
        expect(decidirAcesso(r.caminho, sessaoDe(perfil))).toBe('permitido');
  });

  it('identificadores inválidos nas rotas de detalhe viram "não encontrada" (sem consulta)', () => {
    const s = sessaoDe('proprietaria');
    for (const c of [
      '/pedidos/../financeiro',
      '/estoque/lote/a b',
      '/financeiro/conta/',
      '/receitas/x/y',
    ])
      expect(decidirAcesso(c, s), c).toBe('inexistente');
  });

  it('proprietária vê todas as áreas no menu; é a única com Financeiro', async () => {
    await abrir('/', 'dev-proprietaria');
    await screen.findByRole('heading', { name: 'Visão geral' });
    const nav = screen.getByRole('navigation');
    for (const nome of ['Pedidos e vendas', 'Financeiro', 'Receitas', 'Produção', 'Estoque'])
      expect(within(nav).getByRole('link', { name: nome })).toBeInTheDocument();
  });

  it('Produção não tem Financeiro no menu; Atendimento só tem Pedidos', async () => {
    await abrir('/', 'dev-producao');
    await screen.findByRole('heading', { name: 'Visão geral' });
    expect(
      within(screen.getByRole('navigation')).queryByRole('link', { name: 'Financeiro' }),
    ).toBeNull();
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-atendimento',
    );
    await screen.findByRole('heading', { name: 'Visão geral' });
    const nav = screen.getByRole('navigation');
    expect(within(nav).getByRole('link', { name: 'Pedidos e vendas' })).toBeInTheDocument();
    for (const nome of ['Financeiro', 'Receitas', 'Produção', 'Estoque'])
      expect(within(nav).queryByRole('link', { name: nome })).toBeNull();
  });

  it('trocar de perfil nas telas da 03C não deixa dado do perfil anterior (cliente, valores, saldo)', async () => {
    await abrir(`/pedidos/${IDS.pedido()}`, 'dev-proprietaria');
    expect(await screen.findByText('R$ 12,90')).toBeInTheDocument();
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-producao',
    );
    await waitFor(() => expect(screen.queryByText('R$ 12,90')).toBeNull());
    await screen.findAllByText('Bolo de pote fictício');
    for (const s of SENTINELAS) expect(document.body.innerHTML, s).not.toContain(s);
    expect(corpo()).not.toContain('R$');
  });
});

describe('Minha empresa — compromissos (N6) seguem o mesmo portão', () => {
  it('Produção fora de ambiente de dados fictícios: cartões de compromissos bloqueados, sem consulta', async () => {
    portao.aberto = false;
    const { api } = await abrir('/', 'dev-producao');
    await screen.findByRole('heading', { name: 'Visão geral' });
    // Dois portões: a Agenda da semana (painel) e os Compromissos (detalhes).
    expect((await screen.findAllByText(/bloqueada para o seu perfil/)).length).toBe(2);
    expect(chamadasDe(api, '/api/compromissos')).toHaveLength(0);
    expect(chamadasDe(api, 'dominio=compromisso')).toHaveLength(0);
  });

  it('a proprietária não depende do portão', async () => {
    portao.aberto = false;
    const { api } = await abrir('/', 'dev-proprietaria');
    await screen.findByRole('heading', { name: 'Compromissos' });
    await waitFor(() => expect(chamadasDe(api, '/api/compromissos').length).toBeGreaterThan(0));
  });
});

describe('Acessibilidade (axe) das telas da 03C', () => {
  const telas: [string, () => string, string][] = [
    ['pedidos (lista)', () => '/pedidos', 'dev-proprietaria'],
    ['pedido (detalhe)', () => `/pedidos/${IDS.pedido()}`, 'dev-proprietaria'],
    ['financeiro', () => '/financeiro', 'dev-proprietaria'],
    ['conta', () => `/financeiro/conta/${IDS.conta()}`, 'dev-proprietaria'],
    ['título', () => `/financeiro/titulo/${IDS.titulo()}`, 'dev-proprietaria'],
    ['receitas', () => '/receitas', 'dev-proprietaria'],
    ['receita', () => `/receitas/${IDS.receita()}`, 'dev-proprietaria'],
    ['produção', () => '/producao', 'dev-producao'],
    ['produção (detalhe)', () => `/producao/${IDS.producao()}`, 'dev-producao'],
    ['estoque', () => '/estoque', 'dev-producao'],
    ['lote', () => `/estoque/lote/${IDS.lote()}`, 'dev-producao'],
    [
      'pedido de Produção (faixa de exposição reduzida)',
      () => `/pedidos/${IDS.pedido()}`,
      'dev-producao',
    ],
  ];
  it.each(telas)('%s', async (_nome, caminho, usuario) => {
    await abrir(caminho(), usuario);
    await screen.findByRole('heading', { level: 1 });
    await new Promise((r) => setTimeout(r, 60));
    expect(await violacoesAxe(document.body)).toEqual([]);
  });
});
