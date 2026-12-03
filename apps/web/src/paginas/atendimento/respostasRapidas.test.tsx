import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';

const caminhoConfirmacao = '/api/respostas-rapidas/confirmar/preparar';
const caminhoEncerramento = '/api/respostas-rapidas/encerrar/preparar';
const preparado = (id: string, texto: string, faltando: string[] = []) => ({
  preparado_sem_envio: true,
  modelo: { id, ativa: true },
  texto,
  faltando,
  nao_autorizadas: [],
});

async function abrir() {
  irPara('/atendimento');
  const api = criarApiFalsa();
  api.definir('/api/respostas-rapidas', {
    respostas: [
      { id: 'confirmar', titulo: 'Confirmação', texto: 'Oi {{nome_cliente}}', ativa: 1, versao: 1 },
      { id: 'encerrar', titulo: 'Encerramento', texto: 'Até logo!', ativa: 1, versao: 1 },
      { id: 'antigo', titulo: 'Modelo antigo', texto: 'Antigo', ativa: 0, versao: 1 },
    ],
  });
  api.definir('/api/clientes', {
    clientes: [
      {
        id: 'cli-1',
        ativo: 1,
        versao: 1,
        cliente_nome: 'Cliente Fictícia',
        cliente_contato: 'contato-ficticio',
      },
    ],
  });
  const original = api.fetch;
  let pendente: Promise<void> | undefined;
  api.fetch = async (entrada, init) => {
    const url = new URL(String(entrada), 'http://localhost');
    if (![caminhoConfirmacao, caminhoEncerramento].includes(url.pathname))
      return original(entrada, init);

    const cabecalhos = Object.fromEntries(new Headers(init?.headers));
    api.chamadas.push({
      caminho: url.pathname + url.search,
      metodo: init?.method ?? 'GET',
      usuario: cabecalhos['x-dev-usuario'] ?? null,
      cabecalhos,
    });
    if (url.pathname === caminhoConfirmacao && pendente) await pendente;
    const dados =
      url.pathname === caminhoEncerramento
        ? preparado('encerrar', 'Até logo!')
        : url.searchParams.get('cliente_id') === 'cli-1'
          ? preparado('confirmar', 'Oi Cliente Fictícia')
          : preparado('confirmar', 'Oi {{nome_cliente}}', ['nome_cliente']);
    return new Response(JSON.stringify(dados), { headers: { 'content-type': 'application/json' } });
  };
  const reterConfirmacao = () => {
    let liberar = () => {};
    pendente = new Promise<void>((resolve) => (liberar = resolve));
    return liberar;
  };
  renderizarApp(api);
  await userEvent.selectOptions(
    screen.getByLabelText('Perfil de desenvolvimento'),
    'dev-proprietaria',
  );
  await screen.findByRole('table', { name: 'Respostas rápidas' });
  return { api, reterConfirmacao };
}

const texto = (painel: HTMLElement) =>
  within(painel).findByRole('textbox', { name: 'Texto do rascunho (para copiar)' });

beforeEach(() => window.localStorage.clear());

describe('Respostas rápidas — preparar para copiar', () => {
  it('prepara apenas modelo ativo, mantém placeholders e permite selecionar um cliente pelo nome', async () => {
    const { api } = await abrir();
    expect(api.contar(caminhoConfirmacao)).toBe(0);
    expect(screen.queryByRole('button', { name: /Preparar rascunho: Modelo antigo/ })).toBeNull();
    const abrirRascunho = screen.getByRole('button', { name: 'Preparar rascunho: Confirmação' });
    await userEvent.click(abrirRascunho);
    const painel = screen.getByRole('region', { name: 'Rascunho: Confirmação' });
    expect(within(painel).getByRole('heading')).toHaveFocus();
    expect(await texto(painel)).toHaveValue('Oi {{nome_cliente}}');
    expect(await texto(painel)).toHaveAttribute('readonly');
    expect(within(painel).getByText(/Preencha antes de usar: {{nome_cliente}}/)).toBeTruthy();
    expect(within(painel).getByText(/Nada foi enviado/)).toBeTruthy();
    const seletor = await within(painel).findByRole('combobox', { name: 'Cliente (opcional)' });
    expect(seletor).not.toHaveTextContent('contato-ficticio');
    await userEvent.selectOptions(seletor, 'cli-1');
    expect(await texto(painel)).toHaveValue('Oi Cliente Fictícia');
    expect(within(painel).queryByRole('button', { name: /enviar/i })).toBeNull();
    expect(await violacoesAxe(painel)).toEqual([]);
    expect(api.chamadas.filter((c) => c.caminho.startsWith(caminhoConfirmacao))).toEqual([
      expect.objectContaining({ metodo: 'GET', caminho: caminhoConfirmacao }),
      expect.objectContaining({ metodo: 'GET', caminho: `${caminhoConfirmacao}?cliente_id=cli-1` }),
    ]);
    await userEvent.click(within(painel).getByRole('button', { name: 'Fechar rascunho' }));
    expect(screen.queryByRole('region', { name: /Rascunho:/ })).toBeNull();
    expect(abrirRascunho).toHaveFocus();
  });

  it('não reaproveita uma resposta atrasada após escolher outro modelo', async () => {
    const { api, reterConfirmacao } = await abrir();
    const liberar = reterConfirmacao();
    await userEvent.click(screen.getByRole('button', { name: 'Preparar rascunho: Confirmação' }));
    await waitFor(() => expect(api.contar(caminhoConfirmacao)).toBe(1));
    await userEvent.click(screen.getByRole('button', { name: 'Preparar rascunho: Encerramento' }));
    const atual = screen.getByRole('region', { name: 'Rascunho: Encerramento' });
    expect(await texto(atual)).toHaveValue('Até logo!');
    await act(async () => liberar());
    expect(screen.queryByRole('region', { name: 'Rascunho: Confirmação' })).toBeNull();
    expect(await texto(atual)).toHaveValue('Até logo!');
  });
});
