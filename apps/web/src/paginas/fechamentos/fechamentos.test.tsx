import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';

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
    expect(screen.getByText(/Q7 estiver pendente/)).toBeInTheDocument();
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
    expect(await screen.findByText(/não faz parte deste fechamento aprovado/)).toBeInTheDocument();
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
