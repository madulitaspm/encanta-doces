import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';
const entrar = (usuario: string) =>
  userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);

async function abrir(usuario: string) {
  document.documentElement.lang = 'pt-BR';
  irPara('/conteudo');
  const api = criarApiFalsa();
  renderizarApp(api);
  await entrar(usuario);
  return api;
}
beforeEach(() => window.localStorage.clear());

describe('Conteúdo', () => {
  it('lista os produtos reais do cardápio e diz que nada é publicado sozinho', async () => {
    await abrir('dev-proprietaria');
    const lista = await screen.findByRole('list', { name: 'Produtos do cardápio' });
    expect(lista).toHaveTextContent('Bolo de pote');
    expect(document.body).toHaveTextContent(/nada é publicado sem a sua aprovação/);
    expect(document.body).not.toHaveTextContent(/R\$/);
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('Marketing (sem cardapio:ler) vê a tela sem consultar o cardápio', async () => {
    const api = await abrir('dev-marketing');
    await screen.findByRole('heading', { name: 'Conteúdo' });
    expect(screen.getByText(/cardápio não está disponível/i)).toBeInTheDocument();
    expect(api.contar('/api/memoria/produtos')).toBe(0);
  });

  it('Produção (sem conteudo:ler) não vê a tela', async () => {
    await abrir('dev-producao');
    expect((await screen.findAllByText(/Sem permissão/i)).length).toBeGreaterThan(0);
  });

  it('mostra o calendário editorial, o histórico e deixa claro que nada é publicado pelo sistema', async () => {
    await abrir('dev-marketing');
    const tabela = await screen.findByRole('table', { name: /Calendário editorial/ });
    expect(tabela).toHaveTextContent('Post fictício de Páscoa');
    expect(tabela).toHaveTextContent('Rascunho');
    await userEvent.click(screen.getByRole('button', { name: /Ver \(v1\)/ }));
    expect(await screen.findByRole('list', { name: 'Histórico de versões' })).toHaveTextContent(
      'Versão 1',
    );
    expect(document.body).toHaveTextContent(/não publica em redes sociais/);
  });

  it('D04: resultados mostram "Não informado" (nunca zero) e avisam que os números são manuais', async () => {
    const api = await abrir('dev-marketing');
    const tabela = await screen.findByRole('table', { name: /Resultados dos conteúdos/ });
    expect(tabela).toHaveTextContent('1500 (soma de 2 registros)');
    expect(tabela).toHaveTextContent('Não informado');
    expect(tabela).not.toHaveTextContent(/Conversões.*\b0\b/);
    expect(document.body).toHaveTextContent(/informados à mão/);
    expect(api.contar('/api/metricas-conteudo')).toBeGreaterThan(0);
  });

  it('Produção não consulta resultados', async () => {
    const api = await abrir('dev-producao');
    await screen.findAllByText(/Sem permissão/i);
    expect(api.contar('/api/metricas-conteudo')).toBe(0);
  });
});
