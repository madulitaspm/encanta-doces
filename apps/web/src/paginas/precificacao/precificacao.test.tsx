import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  LUCRO_PADRAO,
  criarApiFalsa,
  irPara,
  renderizarApp,
  violacoesAxe,
} from '../../testes/apoio';
const entrar = (usuario: string) =>
  userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);

async function abrir(usuario: string) {
  document.documentElement.lang = 'pt-BR';
  irPara('/precificacao');
  const api = criarApiFalsa();
  renderizarApp(api);
  await entrar(usuario);
  return api;
}
beforeEach(() => window.localStorage.clear());

describe('Precificação (Q7)', () => {
  it('mostra medidas separadas e “Sem informação” (nunca zero) quando falta dado', async () => {
    await abrir('dev-proprietaria');
    expect(await screen.findByRole('heading', { name: 'Precificação' })).toBeInTheDocument();
    const tabela = screen.getByRole('table', { name: /Custo, margem e lucro/ });
    const bolo = within(tabela).getByText('Bolo de pote').closest('tr') as HTMLElement;
    expect(bolo).toHaveTextContent(/R\$.11,00/);
    expect(bolo).toHaveTextContent(/R\$.7,00/);
    expect(bolo).toHaveTextContent('58,3%');
    expect(bolo).toHaveTextContent('estimado');
    const brig = within(tabela).getByText('Brigadeiro').closest('tr') as HTMLElement;
    expect(brig).toHaveTextContent('Sem informação');
    expect(brig).toHaveTextContent('falta: mão de obra');
    expect(brig).not.toHaveTextContent(/R\$.0,00/);
    expect(screen.getByText('Leite condensado').closest('li')).toHaveTextContent('12,5% acima');
  });

  it('filtra o histórico pelo fornecedor do insumo e mantém variação indisponível', async () => {
    document.documentElement.lang = 'pt-BR';
    irPara('/precificacao');
    const api = criarApiFalsa();
    api.definir('/api/memoria/receitas', { receitas: [] });
    api.definir('/api/memoria/insumos', {
      insumos: [
        { id: 'ins-teste', nome: 'Cacau fictício', tipo: 'ingrediente', dimensao: 'massa' },
      ],
    });
    const preco = {
      data_referencia: '2027-01-02',
      conteudo_milesimos: 1000,
      dimensao: 'massa',
      preco_centavos: 100,
      qualidade: 'confirmado',
    };
    api.definir('/api/memoria/insumos/ins-teste', {
      historico_precos: [
        {
          ...preco,
          id: 'p-1',
          fornecedor_id: 'f-1',
          fornecedor_nome: 'Fornecedor A',
          variacao_pb: 2000,
          preco_unitario_milicentavos: 100000,
        },
        {
          ...preco,
          id: 'p-2',
          fornecedor_id: 'f-2',
          fornecedor_nome: 'Fornecedor B',
          variacao_pb: null,
          dimensao: 'volume',
          preco_unitario_milicentavos: 12500,
        },
      ],
    });
    renderizarApp(api);
    await entrar('dev-proprietaria');
    await userEvent.click(await screen.findByRole('tab', { name: 'Processos e fichas' }));
    await userEvent.selectOptions(await screen.findByLabelText('Insumo do histórico'), 'ins-teste');
    const tabela = await screen.findByRole('table', { name: 'Histórico de preços do insumo' });
    expect(tabela).toHaveTextContent('Fornecedor A');
    expect(tabela).toHaveTextContent('Fornecedor B');
    expect(tabela).toHaveTextContent('R$ 1,0000/g');
    expect(tabela).toHaveTextContent('R$ 0,1250/mL');
    expect(screen.getByRole('alert')).toHaveTextContent('unidades incompatíveis');
    await userEvent.selectOptions(screen.getByLabelText('Fornecedor do histórico'), 'f-2');
    expect(tabela).not.toHaveTextContent('Fornecedor A');
    expect(tabela).toHaveTextContent('Sem informação');
  });

  it('Produção não vê a tela nem faz a requisição (dado protegido)', async () => {
    const api = await abrir('dev-producao');
    expect((await screen.findAllByText(/Sem permissão/i)).length).toBeGreaterThan(0);
    expect(api.contar('/api/precificacao/lucro')).toBe(0);
  });

  it('acessibilidade: sem violações do axe', async () => {
    await abrir('dev-proprietaria');
    await screen.findByRole('heading', { name: 'Precificação' });
    expect(await violacoesAxe()).toEqual([]);
  });

  it('simula promoção pelo servidor (nada gravado) e oferece propor novo preço pelo Informar', async () => {
    await abrir('dev-proprietaria');
    await screen.findByRole('heading', { name: 'Precificação' });
    expect(
      screen.getAllByRole('link', { name: 'Propor novo preço' })[0]!.getAttribute('href'),
    ).toMatch(/^\/informar\?form=preco_produto&alvo=/);
    await userEvent.click(await screen.findByRole('tab', { name: 'Calculadora de preços' }));
    await userEvent.selectOptions(screen.getByLabelText('Produto'), 'Bolo de pote');
    await userEvent.type(screen.getByLabelText('Preço promocional (R$)'), '5,00');
    await userEvent.type(screen.getByLabelText('Quantidade de unidades'), '10');
    await userEvent.click(screen.getByRole('button', { name: 'Simular' }));
    expect(await screen.findByText(/EXIGE decisão excepcional/)).toBeInTheDocument();
    expect(screen.getByText(/nada foi gravado/i)).toBeInTheDocument();
  });

  it('D15: ranking com colunas distintas, parâmetros “Não configurado” e equilíbrio hipotético bloqueado', async () => {
    document.documentElement.lang = 'pt-BR';
    irPara('/precificacao');
    const api = criarApiFalsa();
    api.definir('/api/precificacao/lucro', {
      ...LUCRO_PADRAO,
      parametros_situacao: [
        { id: 'valor_hora', rotulo: 'Valor da hora de trabalho', configurado: true },
        { id: 'taxa', rotulo: 'Taxa de pagamento', configurado: false },
      ],
      produtos: LUCRO_PADRAO.produtos.map((p) => ({
        ...p,
        ponto_equilibrio: { disponivel: false, motivo: 'taxa, tarifa ou imposto não configurados' },
      })),
      ranking_rentabilidade: {
        periodo: { inicio: null, fim: null },
        ranking: [
          {
            produto_id: 'p1',
            nome: 'Bolo de pote',
            quantidade_vendida: 12,
            receita_centavos: 14400,
            custo_centavos: 9600,
            lucro_bruto_centavos: 4800,
            margem_bruta_pb: 3333,
            margem_contribuicao_centavos: null,
            margem_contribuicao_faltantes: ['taxa de pagamento'],
            variacao_custo_atual_sobre_historico_pb: 250,
          },
        ],
        sem_informacao: [
          {
            produto_id: 'p2',
            nome: 'Brigadeiro',
            quantidade_vendida: 3,
            motivo: 'custo: sem custo',
          },
        ],
      },
    });
    renderizarApp(api);
    await entrar('dev-proprietaria');
    await userEvent.click(await screen.findByRole('tab', { name: 'Calculadora de preços' }));
    const tabela = await screen.findByRole('table', { name: 'Rentabilidade por produto' });
    const bolo = within(tabela).getByText('Bolo de pote').closest('tr') as HTMLElement;
    expect(bolo).toHaveTextContent('12');
    expect(bolo).toHaveTextContent('33,3%');
    expect(bolo).toHaveTextContent('falta: taxa de pagamento'); // margem de contribuição indisponível
    expect(bolo).toHaveTextContent('2,5%');
    const brig = within(tabela).getByText('Brigadeiro').closest('tr') as HTMLElement;
    expect(brig).toHaveTextContent('Sem informação');
    expect(
      screen.getByText('Taxa de pagamento:', { exact: false }).closest('li'),
    ).toHaveTextContent('Não configurado');
    expect(screen.getAllByText('Sem informação').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Configurar parâmetros' }).getAttribute('href')).toBe(
      '/informar?form=parametros',
    );
  });

  it('D15: período inválido não filtra; equilíbrio por mix explica o que falta (nada inventado)', async () => {
    document.documentElement.lang = 'pt-BR';
    irPara('/precificacao');
    const api = criarApiFalsa();
    api.definir('/api/simulacoes/equilibrio-mix', {
      tipo: 'empresarial_por_mix',
      disponivel: false,
      motivos: ['despesas fixas não configuradas'],
    });
    renderizarApp(api);
    await entrar('dev-proprietaria');
    await userEvent.click(await screen.findByRole('tab', { name: 'Calculadora de preços' }));
    await screen.findByRole('form', { name: 'Período do ranking' });
    await userEvent.type(screen.getByLabelText('Entregas de'), '2027-02-01');
    await userEvent.type(screen.getByLabelText('até'), '2027-01-01');
    await userEvent.click(screen.getByRole('button', { name: 'Filtrar período' }));
    expect(screen.getByRole('alert')).toHaveTextContent('não pode ser depois');
    expect(api.contar('/api/precificacao/lucro')).toBe(2); // tela + ranking; nenhuma nova consulta
    await userEvent.click(screen.getByRole('button', { name: 'Calcular equilíbrio da empresa' }));
    expect(await screen.findByText('despesas fixas não configuradas')).toBeInTheDocument();
    expect(screen.getByText('Simulação: nada foi gravado.')).toBeInTheDocument();
  });

  it('tem exatamente Visão geral, Calculadora de preços e Processos e fichas', async () => {
    await abrir('dev-proprietaria');
    const abas = await screen.findByRole('tablist');
    expect(
      within(abas)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['Visão geral', 'Calculadora de preços', 'Processos e fichas']);
  });
});
