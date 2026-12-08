import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  INDICADORES_PADRAO,
  criarApiFalsa,
  irPara,
  renderizarApp,
  violacoesAxe,
} from '../../testes/apoio';

const entrar = (usuario: string) =>
  userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);

async function abrir(usuario: string, caminho: string) {
  document.documentElement.lang = 'pt-BR';
  irPara(caminho);
  const api = criarApiFalsa();
  renderizarApp(api);
  await entrar(usuario);
  return api;
}
beforeEach(() => window.localStorage.clear());

describe('Fechamentos', () => {
  it('lista os períodos com situação e versão vigente; só leitura', async () => {
    const api = await abrir('dev-proprietaria', '/fechamentos');
    const t = await screen.findByRole('table', { name: 'Fechamentos por período' });
    expect(t).toHaveTextContent('01/11/2026 a 30/11/2026');
    expect(t).toHaveTextContent(/Incompleto · 1 pendência/);
    expect(await violacoesAxe(document.body)).toEqual([]);
    expect(api.chamadas.every((c) => c.metodo === 'GET')).toBe(true);
  });

  it('detalhe: resultado aprovado, pendências com texto legível, lucro indisponível e complemento operacional', async () => {
    await abrir('dev-proprietaria', '/fechamentos/detalhe/fech-1');
    expect(await screen.findByText(/Faturamento líquido/)).toBeInTheDocument();
    expect(
      screen.getByText(/parâmetros financeiros não estiverem configurados/),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/Movimentos financeiros não conciliados: 2/),
    ).toBeInTheDocument();
    const op = await screen.findByText('Produções realizadas');
    expect(op.closest('.linha')).toHaveTextContent('3');
    expect(
      await screen.findByText(/Produções realizadas sem perdas informadas: 1/),
    ).toBeInTheDocument();
    // Estoque não permitido nesta resposta: a seção simplesmente não aparece (nada de zero).
    expect(screen.queryByText('Perdas registradas')).toBeNull();
    const versoes = await screen.findByRole('list', { name: 'Versões do fechamento' });
    expect(within(versoes).getByText(/Versão 1 \(esta\)/)).toBeInTheDocument();
  });

  it('leva às metas atuais sem mostrar progresso como parte do fechamento aprovado', async () => {
    const api = await abrir('dev-proprietaria', '/fechamentos/detalhe/fech-1');
    expect(await screen.findByText(/aprovado antes de as metas entrarem/)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Consultar progresso atual das metas' });
    expect(link).toHaveAttribute('href', '/metas');
    expect(api.contar('/api/metas')).toBe(0);
  });

  it('Produção não acessa fechamentos e não consulta o servidor', async () => {
    const api = await abrir('dev-producao', '/fechamentos');
    await screen.findByRole('main');
    expect(api.contar('/api/fechamentos')).toBe(0);
  });
});

describe('Fechamentos — comparação (D13/D14)', () => {
  const fech = (id: string, inicio: string, fim: string) => ({
    id,
    periodicidade: 'mensal',
    inicio,
    fim,
    numero: 1,
    completo: 1,
    fuso: 'America/Sao_Paulo',
    revisa_id: null,
    criado_em: 1796000000000,
    pendencias: [],
  });
  it('compara dois fechamentos com os números do servidor; ausente aparece como sem informação', async () => {
    document.documentElement.lang = 'pt-BR';
    irPara('/fechamentos');
    const api = criarApiFalsa();
    api.definir('/api/fechamentos', {
      fechamentos: [
        fech('f-1', '2026-10-01', '2026-10-31'),
        fech('f-2', '2026-11-01', '2026-11-30'),
      ],
    });
    api.definir('/api/fechamentos-comparar', {
      linhas: [
        {
          chave: 'faturamento_liquido',
          rotulo: 'Faturamento líquido',
          unidade: 'centavos',
          base: 100000,
          atual: 125000,
          diferenca: 25000,
          variacao_percentual: 25,
          sentido: 'subiu',
        },
        {
          chave: 'variacao_caixa',
          rotulo: 'Variação do caixa',
          unidade: 'centavos',
          base: 5000,
          atual: null,
          diferenca: null,
          variacao_percentual: null,
          sentido: 'sem_comparacao',
        },
      ],
      observacoes: [
        'Variação do caixa: sem dado em o outro dos fechamentos; não comparado (ausente não é zero).',
      ],
    });
    renderizarApp(api);
    await entrar('dev-proprietaria');
    await screen.findByRole('table', { name: 'Fechamentos por período' });
    await userEvent.selectOptions(screen.getByLabelText('Referência'), 'f-1');
    await userEvent.selectOptions(screen.getByLabelText('Comparar com'), 'f-2');
    const t = await screen.findByRole('table', { name: 'Comparação entre fechamentos' });
    expect(t).toHaveTextContent('Faturamento líquido');
    expect(t).toHaveTextContent('25%');
    expect(t).toHaveTextContent('Subiu');
    expect(t).toHaveTextContent('Sem comparação');
    expect(t).toHaveTextContent(/Sem informação/);
    expect(screen.getByRole('list', { name: 'Observações da comparação' })).toHaveTextContent(
      'ausente não é zero',
    );
    expect(api.contar('/api/fechamentos-comparar')).toBe(1);
  });
  it('não consulta enquanto os dois fechamentos não forem escolhidos', async () => {
    document.documentElement.lang = 'pt-BR';
    irPara('/fechamentos');
    const api = criarApiFalsa();
    api.definir('/api/fechamentos', {
      fechamentos: [
        fech('f-1', '2026-10-01', '2026-10-31'),
        fech('f-2', '2026-11-01', '2026-11-30'),
      ],
    });
    renderizarApp(api);
    await entrar('dev-proprietaria');
    await userEvent.selectOptions(await screen.findByLabelText('Referência'), 'f-1');
    expect(api.contar('/api/fechamentos-comparar')).toBe(0);
  });
});

describe('Fechamentos — metas no corte (D14)', () => {
  it('mostra as metas registradas no snapshot; sem resultado aparece como tal, nunca zero', async () => {
    document.documentElement.lang = 'pt-BR';
    irPara('/fechamentos/detalhe/fech-1');
    const api = criarApiFalsa();
    api.definir('/api/fechamentos/fech-1', {
      fechamento: {
        id: 'fech-1',
        periodicidade: 'mensal',
        inicio: '2026-11-01',
        fim: '2026-11-30',
        fuso: 'America/Sao_Paulo',
        numero: 2,
        revisa_id: 'fech-0',
        completo: 1,
        pendencias: [],
        criado_em: 1796000000000,
        snapshot: {
          ...INDICADORES_PADRAO,
          metas: [
            {
              id: 'm1',
              nome: 'Indicações',
              categoria: 'personalizada',
              unidade: 'indicações',
              status: 'ativa',
              alvo: 10,
              corte: '2026-11-30',
              progresso: 4,
              atingida: false,
            },
            {
              id: 'm2',
              nome: 'Vendas do mês',
              categoria: 'vendas',
              unidade: null,
              status: 'encerrada',
              alvo: 50,
              corte: '2026-11-30',
              progresso: null,
              atingida: null,
            },
          ],
        },
      },
    });
    renderizarApp(api);
    await entrar('dev-proprietaria');
    const l = await screen.findByRole('list', { name: 'Metas no corte do fechamento' });
    expect(l).toHaveTextContent('Indicações (em andamento): 4 indicações de 10 indicações');
    expect(l).toHaveTextContent('Vendas do mês (encerrada): sem resultado registrado até o corte');
    expect(l).not.toHaveTextContent('0 unidades');
  });
});
