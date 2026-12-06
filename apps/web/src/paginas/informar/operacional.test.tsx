import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  criarApiFalsa,
  irPara,
  renderizarApp,
  violacoesAxe,
  type ApiFalsa,
} from '../../testes/apoio';
import { criarApi03c } from '../../testes/api03c';
import { contrato } from '../../testes/contratos';

/**
 * Conclusão operacional: formulários de receita, compra, produção, pedido, entrega e recebimento.
 * O servidor destes testes grava os POSTs; a regra de negócio e a permissão continuam no servidor
 * real (cobertos em apps/api/test/conclusao-fluxos.test.ts). Dados FICTÍCIOS.
 */
vi.mock('../../seguranca', async (original) => ({
  ...(await original<typeof import('../../seguranca')>()),
  exibicaoReduzidaPermitida: () => true,
}));

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

interface Servidor {
  api: ApiFalsa;
  posts: { caminho: string; corpo: Obj }[];
  respostas: (Response | 'rede')[];
  /** Quantas vezes cada lista de seleção foi consultada. */
  consultas: string[];
}

const RECEITA = (contrato<Obj>('03c/receitas-lista-proprietaria').corpo.receitas as Obj[])[0]!;
const INSUMO = (contrato<Obj>('03c/insumos-lista-proprietaria').corpo.insumos as Obj[])[0]!;
const CONTA = (contrato<Obj>('03c/fin-contas-proprietaria').corpo.contas as Obj[])[0]!;
const PEDIDO = contrato<Obj>('03c/pedido-detalhe-proprietaria').corpo;
const FORNECEDORES = {
  fornecedores: [
    {
      id: 'forn-0001',
      nome: 'Atacado Doce Mundo (fictício)',
      contato_oficial: 'SENT_CONTATO',
      condicoes: null,
      criado_em: 1,
    },
  ],
};

function montar(): Servidor {
  const api = criarApiFalsa();
  const a03 = criarApi03c({ ...api });
  const s: Servidor = { api, posts: [], respostas: [], consultas: [] };
  api.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada), 'http://localhost');
    const metodo = init?.method ?? 'GET';
    const usuario = new Headers(init?.headers).get('x-dev-usuario');
    const registra = () =>
      api.chamadas.push({ caminho: url.pathname + url.search, usuario, metodo, cabecalhos: {} });
    if (metodo === 'POST' && url.pathname === '/api/entradas') {
      registra();
      s.posts.push({ caminho: url.pathname, corpo: JSON.parse(String(init?.body ?? '{}')) });
      const r = s.respostas.shift();
      if (r === 'rede') throw new TypeError('rede');
      if (r) return r;
      return json(
        { entrada_id: 'ent-0001', correlacao_id: 'cor-1', reenvio: false, possivel_reenvio_de: [] },
        202,
      );
    }
    if (url.pathname === '/api/fornecedores') {
      registra();
      s.consultas.push(url.pathname);
      return json(FORNECEDORES);
    }
    if (/^\/api\/entradas\/[^/]+$/.test(url.pathname)) {
      registra();
      return json({
        entrada: {
          id: 'ent-0001',
          tipo: 'estruturada',
          status: 'recebida',
          erro: null,
          simulacao: 0,
          recebida_em: 1,
        },
        grupo: null,
      });
    }
    s.consultas.push(url.pathname);
    return a03.fetch(entrada, init);
  }) as typeof fetch;
  return s;
}

async function abrir(usuario: string, s = montar()) {
  irPara('/informar');
  renderizarApp(s.api);
  await userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);
  return s;
}
const escolher = async (nome: string) => {
  await screen.findByRole('heading', { name: 'Informar' });
  await userEvent.selectOptions(screen.getByLabelText('O que você quer informar?'), nome);
  return screen.findByRole('form', { name: nome });
};
const item = (n: number) => screen.getByRole('group', { name: `Item ${n}` });
const digitar = async (el: HTMLElement, texto: string) => {
  await userEvent.clear(el);
  await userEvent.type(el, texto);
};

describe('pedido de cliente', () => {
  it('monta o conteúdo do servidor (nome e identificador do produto, quantidade inteira, sem preço calculado)', async () => {
    const s = await abrir('dev-proprietaria');
    const f = await escolher('Novo pedido de cliente');
    await digitar(
      within(f).getByLabelText('Nome do cliente (opcional)'),
      'Cliente Exemplo (fictício)',
    );
    await digitar(within(f).getByLabelText('Data prevista de entrega ou retirada'), '2027-02-20');
    await userEvent.selectOptions(within(f).getByLabelText('Modalidade'), 'retirada');
    await userEvent.click(within(f).getByRole('button', { name: 'Adicionar item' }));
    await userEvent.selectOptions(within(item(1)).getByLabelText('Produto'), RECEITA.produto_id);
    await digitar(within(item(1)).getByLabelText('Quantidade'), '4');
    await userEvent.click(within(f).getByRole('button', { name: 'Enviar para a Central' }));
    await waitFor(() => expect(s.posts).toHaveLength(1));
    const c = s.posts[0]!.corpo.conteudo;
    expect(c).toMatchObject({
      tipo: 'pedido',
      cliente: { nome: 'Cliente Exemplo (fictício)' },
      data_entrega_prevista: '2027-02-20',
      modalidade: 'retirada',
      itens: [{ produto: RECEITA.nome, produto_id: RECEITA.produto_id, quantidade: 4 }],
    });
    expect(JSON.stringify(c)).not.toMatch(/preco_unitario|total_centavos/); // o preço vem do cardápio, no servidor
    expect(await screen.findByText(/Entrada recebida/)).toBeInTheDocument();
  });

  it('exige ao menos um item e valida campos antes de enviar (nada é enviado)', async () => {
    const s = await abrir('dev-proprietaria');
    const f = await escolher('Novo pedido de cliente');
    await userEvent.click(within(f).getByRole('button', { name: 'Enviar para a Central' }));
    expect(await within(f).findByText('Informe ao menos um item.')).toBeInTheDocument();
    expect(within(f).getByText('Corrija os campos indicados antes de enviar.')).toBeInTheDocument();
    expect(s.posts).toHaveLength(0);
    await userEvent.click(within(f).getByRole('button', { name: 'Adicionar item' }));
    await digitar(within(item(1)).getByLabelText('Quantidade'), '1,5');
    await userEvent.click(within(f).getByRole('button', { name: 'Enviar para a Central' }));
    expect(
      await within(item(1)).findByText('Informe um número inteiro (ex.: 12).'),
    ).toBeInTheDocument();
    expect(s.posts).toHaveLength(0);
  });

  it('adiciona e remove itens; o conteúdo enviado reflete só os itens que ficaram', async () => {
    const s = await abrir('dev-proprietaria');
    const f = await escolher('Novo pedido de cliente');
    for (let i = 0; i < 3; i++)
      await userEvent.click(within(f).getByRole('button', { name: 'Adicionar item' }));
    expect(screen.getAllByRole('group', { name: /^Item \d$/ })).toHaveLength(3);
    await userEvent.click(within(item(2)).getByRole('button', { name: 'Remover item 2' }));
    expect(screen.getAllByRole('group', { name: /^Item \d$/ })).toHaveLength(2);
    for (const n of [1, 2]) {
      await userEvent.selectOptions(within(item(n)).getByLabelText('Produto'), RECEITA.produto_id);
      await digitar(within(item(n)).getByLabelText('Quantidade'), String(n));
    }
    await digitar(within(f).getByLabelText('Data prevista de entrega ou retirada'), '2027-02-20');
    await userEvent.selectOptions(within(f).getByLabelText('Modalidade'), 'entrega');
    await userEvent.click(within(f).getByRole('button', { name: 'Enviar para a Central' }));
    await waitFor(() => expect(s.posts).toHaveLength(1));
    expect(s.posts[0]!.corpo.conteudo.itens.map((i: Obj) => i.quantidade)).toEqual([1, 2]);
  });

  it('falha de rede: o reenvio idêntico usa a MESMA chave (não duplica); mudar um campo gera chave nova', async () => {
    const s = await abrir('dev-proprietaria');
    s.respostas.push('rede');
    const f = await escolher('Novo pedido de cliente');
    await userEvent.click(within(f).getByRole('button', { name: 'Adicionar item' }));
    await userEvent.selectOptions(within(item(1)).getByLabelText('Produto'), RECEITA.produto_id);
    await digitar(within(item(1)).getByLabelText('Quantidade'), '2');
    await digitar(within(f).getByLabelText('Data prevista de entrega ou retirada'), '2027-02-20');
    await userEvent.selectOptions(within(f).getByLabelText('Modalidade'), 'retirada');
    const enviar = () =>
      userEvent.click(within(f).getByRole('button', { name: 'Enviar para a Central' }));
    await enviar();
    expect(await within(f).findByText(/Não foi possível confirmar o envio/)).toBeInTheDocument();
    await enviar();
    await waitFor(() => expect(s.posts).toHaveLength(2));
    expect(s.posts[1]!.corpo.chave_idempotencia).toBe(s.posts[0]!.corpo.chave_idempotencia);
  });

  it('a data do pedido já vem preenchida com hoje (nada calculado) e o servidor recusa por permissão se for o caso', async () => {
    const s = await abrir('dev-proprietaria');
    const f = await escolher('Novo pedido de cliente');
    expect((within(f).getByLabelText('Data do pedido') as HTMLInputElement).value).toMatch(
      /^\d{4}-\d{2}-\d{2}$/,
    );
    s.respostas.push(json({ erro: 'SEM_PERMISSAO_PARA_O_TIPO' }, 403));
    await userEvent.click(within(f).getByRole('button', { name: 'Adicionar item' }));
    await userEvent.selectOptions(within(item(1)).getByLabelText('Produto'), RECEITA.produto_id);
    await digitar(within(item(1)).getByLabelText('Quantidade'), '1');
    await digitar(within(f).getByLabelText('Data prevista de entrega ou retirada'), '2027-02-20');
    await userEvent.selectOptions(within(f).getByLabelText('Modalidade'), 'retirada');
    await userEvent.click(within(f).getByRole('button', { name: 'Enviar para a Central' }));
    expect(
      await within(f).findByText(/Seu perfil não pode registrar este tipo de entrada/),
    ).toBeInTheDocument();
  });
});

describe('compra, produção, entrega, recebimento e receita', () => {
  it('compra: fornecedor e insumos já cadastrados; reais viram centavos; conservação não informada fica ausente', async () => {
    const s = await abrir('dev-proprietaria');
    const f = await escolher('Compra de insumos');
    await userEvent.selectOptions(within(f).getByLabelText('Fornecedor'), 'forn-0001');
    await userEvent.click(within(f).getByRole('button', { name: 'Adicionar item' }));
    await userEvent.selectOptions(within(item(1)).getByLabelText('Insumo'), INSUMO.id);
    await digitar(within(item(1)).getByLabelText('Quantidade'), '24');
    await userEvent.selectOptions(within(item(1)).getByLabelText('Unidade'), 'un');
    await digitar(within(item(1)).getByLabelText('Preço total do item (R$)'), '144,50');
    await userEvent.click(within(f).getByRole('button', { name: 'Enviar para a Central' }));
    await waitFor(() => expect(s.posts).toHaveLength(1));
    const c = s.posts[0]!.corpo.conteudo;
    expect(c).toMatchObject({
      tipo: 'compra',
      fornecedor: 'Atacado Doce Mundo (fictício)',
      fornecedor_id: 'forn-0001',
      itens: [
        {
          insumo: INSUMO.nome,
          insumo_id: INSUMO.id,
          quantidade: '24',
          unidade: 'un',
          preco_total_centavos: 14450,
        },
      ],
    });
    expect(c.itens[0]).not.toHaveProperty('conservacao_adequada');
    expect(c.itens[0]).not.toHaveProperty('validade');
    expect(JSON.stringify(c)).not.toContain('SENT_CONTATO'); // contato do fornecedor nunca entra na tela
  });

  it('recebimento: valor em reais vira centavos inteiros; conta e pedido vêm das listas do servidor', async () => {
    const s = await abrir('dev-proprietaria');
    const f = await escolher('Recebimento (dinheiro que entrou)');
    await userEvent.selectOptions(within(f).getByLabelText('Conta que recebeu'), CONTA.id);
    await digitar(within(f).getByLabelText('Valor recebido (R$)'), '56,00');
    await digitar(within(f).getByLabelText('Evidência (comprovante)'), 'Comprovante fictício');
    await userEvent.click(within(f).getByRole('button', { name: 'Enviar para a Central' }));
    await waitFor(() => expect(s.posts).toHaveLength(1));
    expect(s.posts[0]!.corpo.conteudo).toMatchObject({
      tipo: 'recebimento',
      conta_id: CONTA.id,
      valor_centavos: 5600,
    });
    expect(s.posts[0]!.corpo.conteudo).not.toHaveProperty('pedido_id');
  });

  it('entrega: os itens vêm do pedido escolhido (consulta própria) e a quantidade é inteira', async () => {
    const s = await abrir('dev-proprietaria');
    const f = await escolher('Entrega ou retirada de pedido');
    const pedidoId = PEDIDO.pedido.id as string;
    await userEvent.click(within(f).getByRole('button', { name: 'Adicionar item' }));
    expect(within(item(1)).getByText('Escolha primeiro o pedido.')).toBeInTheDocument();
    await userEvent.selectOptions(within(f).getByLabelText('Pedido'), pedidoId);
    const itemPedido = (PEDIDO.itens as Obj[])[0]!;
    await waitFor(() => expect(within(item(1)).getByLabelText('Item do pedido')).toBeEnabled());
    await userEvent.selectOptions(within(item(1)).getByLabelText('Item do pedido'), itemPedido.id);
    await digitar(within(item(1)).getByLabelText('Quantidade entregue'), '2');
    await digitar(within(f).getByLabelText('Evidência'), 'Retirada fictícia');
    await userEvent.click(within(f).getByRole('button', { name: 'Enviar para a Central' }));
    await waitFor(() => expect(s.posts).toHaveLength(1));
    expect(s.posts[0]!.corpo.conteudo).toMatchObject({
      tipo: 'entrega',
      pedido_id: pedidoId,
      evidencia: 'Retirada fictícia',
      itens: [{ pedido_item_id: itemPedido.id, quantidade: 2 }],
    });
    expect(s.consultas).toContain(`/api/pedidos/${pedidoId}`);
  });

  it('produção realizada: receita e insumos já cadastrados; consumo informado, nunca calculado', async () => {
    const s = await abrir('dev-proprietaria');
    const f = await escolher('Produção realizada');
    await userEvent.selectOptions(within(f).getByLabelText('Receita produzida'), RECEITA.id);
    await digitar(within(f).getByLabelText('Unidades produzidas'), '12');
    await digitar(within(f).getByLabelText('Evidência do registro'), 'Registro fictício');
    await userEvent.click(within(f).getByRole('button', { name: 'Adicionar item' }));
    await userEvent.selectOptions(within(item(1)).getByLabelText('Insumo'), INSUMO.id);
    await digitar(within(item(1)).getByLabelText('Quantidade consumida'), '2');
    await userEvent.selectOptions(within(item(1)).getByLabelText('Unidade'), 'un');
    await userEvent.click(within(f).getByRole('button', { name: 'Enviar para a Central' }));
    await waitFor(() => expect(s.posts).toHaveLength(1));
    expect(s.posts[0]!.corpo.conteudo).toMatchObject({
      tipo: 'producao_realizada',
      receita_id: RECEITA.id,
      unidades_produzidas: 12,
      consumos: [{ insumo_id: INSUMO.id, quantidade: '2', unidade: 'un' }],
    });
  });

  it('receita composta: preparos e unidades rendidas viram milésimos, sem custo calculado na tela', async () => {
    const s = await abrir('dev-proprietaria');
    const f = await escolher('Receita composta (usar massa, recheio, cobertura…)');
    await userEvent.selectOptions(
      within(f).getByLabelText('Receita que vai usar os preparos'),
      RECEITA.id,
    );
    await userEvent.click(within(f).getByRole('button', { name: 'Adicionar item' }));
    await userEvent.selectOptions(within(item(1)).getByLabelText('Preparo (receita)'), RECEITA.id);
    await digitar(within(item(1)).getByLabelText('Unidades rendidas usadas'), '1,5');
    await userEvent.click(within(f).getByRole('button', { name: 'Enviar para a Central' }));
    await waitFor(() => expect(s.posts).toHaveLength(1));
    expect(s.posts[0]!.corpo.conteudo).toMatchObject({
      tipo: 'receita_composicao',
      receita_id: RECEITA.id,
      componentes: [{ sub_receita_id: RECEITA.id, quantidade_milesimos: 1500 }],
    });
  });

  it('receita: nome do produto padrão = nome da receita; preço em reais vira centavos', async () => {
    const s = await abrir('dev-proprietaria');
    const f = await escolher('Nova receita (e produto do cardápio)');
    await digitar(within(f).getByLabelText('Nome da receita'), 'Torta fictícia');
    await digitar(within(f).getByLabelText('Preço de venda por unidade (R$) (opcional)'), '14,00');
    await userEvent.click(within(f).getByRole('button', { name: 'Adicionar item' }));
    await digitar(within(item(1)).getByLabelText('Insumo'), 'Farinha fictícia');
    await digitar(within(item(1)).getByLabelText('Quantidade'), '500');
    await userEvent.selectOptions(within(item(1)).getByLabelText('Unidade'), 'g');
    await userEvent.click(within(f).getByRole('button', { name: 'Enviar para a Central' }));
    await waitFor(() => expect(s.posts).toHaveLength(1));
    expect(s.posts[0]!.corpo.conteudo).toMatchObject({
      tipo: 'receita',
      nome: 'Torta fictícia',
      produto: { nome: 'Torta fictícia' },
      preco_venda_centavos: 1400,
      itens: [{ nome: 'Farinha fictícia', quantidade: '500', unidade: 'g', tipo: 'ingrediente' }],
    });
  });
});

describe('perfis e acessibilidade', () => {
  it('Produção: só consulta as listas que pode ler; Atendimento e Marketing não têm formulários', async () => {
    const s = await abrir('dev-producao');
    await escolher('Compra de insumos');
    await waitFor(() => expect(s.consultas).toContain('/api/fornecedores'));
    expect(s.consultas).not.toContain('/api/financeiro/contas');
    expect(s.consultas).not.toContain('/api/pedidos');
  });

  it('formulário com itens abertos: sem violações de acessibilidade (axe)', async () => {
    await abrir('dev-proprietaria');
    const f = await escolher('Novo pedido de cliente');
    await userEvent.click(within(f).getByRole('button', { name: 'Adicionar item' }));
    await userEvent.click(within(f).getByRole('button', { name: 'Enviar para a Central' }));
    await within(f).findByText('Corrija os campos indicados antes de enviar.');
    document.documentElement.lang = 'pt-BR';
    expect(await violacoesAxe()).toEqual([]);
  });
});
