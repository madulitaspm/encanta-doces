import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp } from '../../testes/apoio';

function apiComCampanhas() {
  const api = criarApiFalsa();
  const base = {
    categoria: 'campanha',
    plataforma: 'instagram',
    formato: 'carrossel',
    data_prevista: '2027-03-20',
    status: 'rascunho',
    versao: 1,
  };
  api.definir('/api/conteudos', {
    conteudos: [
      { ...base, id: 'c-1', titulo: 'Campanha vinculada', meta_id: 'meta-1' },
      { ...base, id: 'c-2', titulo: 'Campanha com meta indisponível', meta_id: 'meta-999' },
      { ...base, id: 'c-3', titulo: 'Campanha sem vínculo', meta_id: null },
    ],
  });
  return api;
}

beforeEach(() => {
  window.localStorage.clear();
  irPara('/conteudo');
});

describe('Conteúdo — campanhas e metas (D09)', () => {
  it('formata valores de faturamento em reais, sem atribuir vendas à campanha', async () => {
    renderizarApp(apiComCampanhas());
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    const lista = await screen.findByRole('list', { name: 'Campanhas e metas ligadas' });
    const [ligada, indisponivel, semVinculo] = within(lista).getAllByRole('listitem');
    expect(ligada?.textContent).toMatch(
      /progresso R\$\s250,00 de R\$\s1\.000,00 \(progresso da meta, sem atribuir vendas à campanha\)/,
    );
    expect(indisponivel?.textContent).toContain('progresso da meta vinculada indisponível');
    expect(semVinculo?.textContent).toContain('sem meta ligada');
  });

  it('não consulta metas para um perfil sem permissão financeira', async () => {
    const api = apiComCampanhas();
    renderizarApp(api);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-marketing',
    );
    expect(await screen.findByRole('cell', { name: 'Campanha vinculada' })).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Campanhas e metas ligadas' })).toBeNull();
    expect(api.contar('/api/metas')).toBe(0);
  });
});

describe('Conteúdo — conferência das campanhas (D09)', () => {
  it('mostra os sinais do servidor e deixa claro que conversão não informada não é zero', async () => {
    const api = apiComCampanhas();
    api.definir('/api/campanhas/conferencia', {
      campanhas: [
        {
          campanha_id: 'c-1',
          titulo: 'Campanha vinculada',
          sinais: ['A data da campanha está fora do período da meta.'],
          metricas: { registros: 1, conversoes: null },
        },
        {
          campanha_id: 'c-3',
          titulo: 'Campanha sem vínculo',
          sinais: [],
          metricas: { registros: 2, conversoes: 3 },
        },
      ],
    });
    renderizarApp(api);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-marketing',
    );
    const lista = await screen.findByRole('list', { name: 'Conferência das campanhas' });
    const [a, b] = within(lista)
      .getAllByRole('listitem', { hidden: false })
      .filter((li) => li.querySelector('strong'));
    expect(a?.textContent).toContain('conversões não informadas');
    expect(a?.textContent).toContain('fora do período da meta');
    expect(b?.textContent).toContain('3 conversão(ões) com evidência');
    expect(b?.textContent).toContain('Tudo conferido');
  });
});

describe('Conteúdo — produto e estoque (integração)', () => {
  it('avisa quando o produto divulgado está sem estoque disponível', async () => {
    const api = apiComCampanhas();
    api.definir('/api/conteudos', {
      conteudos: [
        {
          id: 'c-9',
          categoria: 'publicacao',
          titulo: 'Post do bolo',
          plataforma: 'instagram',
          formato: 'foto',
          data_prevista: '2027-03-20',
          status: 'rascunho',
          versao: 1,
          produto_id: 'prod-1',
          estoque_produto: 'sem_estoque',
        },
      ],
    });
    renderizarApp(api);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    expect(await screen.findByText('Produto sem estoque disponível')).toBeTruthy();
  });
});
