import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { CHAVES_PERMITIDAS, PREFIXO_CHECKLIST } from '../preferencias';
import {
  criarApiFalsa,
  linkDaConta,
  renderizarApp,
  SENTINELA,
  violacoesAxe,
  type ApiFalsa,
} from '../testes/apoio';

const SELETOR = 'Perfil de desenvolvimento';

async function entrarComo(usuario: string) {
  await userEvent.selectOptions(screen.getByLabelText(SELETOR), usuario);
}

const texto = () => document.body.textContent ?? '';

describe('padrão negar até identificar a sessão (C9, fundação)', () => {
  it('sem identidade escolhida: nenhuma requisição, nenhum menu, nenhum dado', async () => {
    const api = criarApiFalsa();
    renderizarApp(api);
    expect(screen.getByText(/Sessão não identificada/)).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Minha empresa' })).toBeNull();
    expect(api.chamadas).toHaveLength(0);
  });

  it('enquanto /api/sessao não responde: só a tela neutra, sem menu nem cartões', async () => {
    const api = criarApiFalsa();
    const retida = api.reter('/api/sessao');
    renderizarApp(api);
    await entrarComo('dev-proprietaria');
    expect(await screen.findByText(/Identificando sessão/)).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Minha empresa' })).toBeNull();
    // Nenhuma consulta de negócio é feita antes de a sessão existir.
    expect(api.chamadas.map((c) => c.caminho)).toEqual(['/api/sessao']);
    retida.liberar();
    expect(await screen.findByRole('heading', { name: 'Minha empresa' })).toBeInTheDocument();
  });

  it('401 do servidor: volta para "sessão não identificada"', async () => {
    const api = criarApiFalsa();
    renderizarApp(api, { desenvolvimento: false }); // sem cabeçalho DEV o servidor responde 401
    // Em produção a tela é a de acesso (um único título, sem repetir o aviso de desenvolvimento).
    expect(
      await screen.findByRole('button', { name: 'Entrar com a chave de acesso' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: 'Encanta Doces' })).toHaveLength(1);
    // Em produção a tela oferece a entrada por chave de acesso (passkey), nunca a identidade de desenvolvimento.
    expect(
      screen.getByRole('button', { name: 'Entrar com a chave de acesso' }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(SELETOR)).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('erro do servidor na sessão: mostra erro e permite tentar de novo', async () => {
    const api = criarApiFalsa();
    let falhar = true;
    const original = api.fetch;
    const f = (async (...a: Parameters<typeof fetch>) =>
      falhar && String(a[0]) === '/api/sessao'
        ? new Response('{}', { status: 503 })
        : original(...a)) as typeof fetch;
    renderizarApp({ ...api, fetch: f } as ApiFalsa);
    await entrarComo('dev-proprietaria');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível identificar a sessão',
    );
    expect(screen.queryByRole('navigation')).toBeNull();
    falhar = false;
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('heading', { name: 'Minha empresa' })).toBeInTheDocument();
  });

  it('o seletor de perfil de desenvolvimento NÃO aparece quando não é build de desenvolvimento', async () => {
    const api = criarApiFalsa();
    renderizarApp(api, { desenvolvimento: false });
    await screen.findByRole('button', { name: 'Entrar com a chave de acesso' });
    expect(screen.queryByLabelText(SELETOR)).toBeNull();
    expect(api.chamadas.every((c) => !('x-dev-usuario' in c.cabecalhos))).toBe(true);
  });

  it('o cabeçalho de desenvolvimento só é enviado quando um perfil de desenvolvimento foi escolhido', async () => {
    const api = criarApiFalsa();
    renderizarApp(api);
    await entrarComo('dev-producao');
    await screen.findByRole('heading', { name: 'Minha empresa' });
    expect(api.chamadas.every((c) => c.usuario === 'dev-producao')).toBe(true);
  });
});

describe('isolamento na troca de perfil (C9, fundação)', () => {
  it('trocar de proprietária para Produção remove do DOM todo dado da sessão anterior', async () => {
    const api = criarApiFalsa();
    renderizarApp(api);
    await entrarComo('dev-proprietaria');
    await screen.findByText('Reajuste do brigadeiro');
    await screen.findByText(new RegExp(SENTINELA.descricao));
    expect(texto()).toContain('Faturamento líquido');

    await entrarComo('dev-producao');
    await screen.findByText(/Perfil: Produção/);
    await waitFor(() => expect(screen.queryByText('Faturamento líquido')).toBeNull());
    for (const resto of [
      'Reajuste do brigadeiro',
      'Faturamento líquido',
      'Aprovações pendentes',
      'Vencimentos financeiros',
    ]) {
      expect(texto(), resto).not.toContain(resto);
    }
    expect(document.body.innerHTML).not.toContain('R$');
  });

  it('resposta que chega DEPOIS da troca é descartada (não aparece para o novo perfil)', async () => {
    const api = criarApiFalsa();
    const retida = api.reter('/api/indicadores');
    renderizarApp(api);
    await entrarComo('dev-proprietaria');
    await screen.findByText(/Carregando indicadores/);

    await entrarComo('dev-producao');
    await screen.findByText(/Perfil: Produção/);
    retida.liberar();
    await new Promise((r) => setTimeout(r, 30));
    expect(texto()).not.toContain('Faturamento líquido');
    expect(texto()).not.toContain('1.450,00');
  });

  it('rascunhos não sobrevivem: o período digitado some na troca e na volta', async () => {
    const api = criarApiFalsa();
    renderizarApp(api);
    await entrarComo('dev-proprietaria');
    const de = await screen.findByLabelText('De');
    await userEvent.clear(de);
    await userEvent.type(de, '2026-01-05');
    expect(de).toHaveValue('2026-01-05');

    await entrarComo('dev-producao');
    await screen.findByText(/Perfil: Produção/);
    await entrarComo('dev-proprietaria');
    expect(await screen.findByLabelText('De')).toHaveValue('2026-11-01');
  });

  it('voltar a "Nenhum" encerra a sessão local e apaga a tela', async () => {
    const api = criarApiFalsa();
    renderizarApp(api);
    await entrarComo('dev-proprietaria');
    await screen.findByRole('heading', { name: 'Minha empresa' });
    await entrarComo('');
    expect(await screen.findByText(/Sessão não identificada/)).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(texto()).not.toContain('Faturamento líquido');
  });

  it('cada sessão nova refaz as consultas (nenhum cache reaproveitado entre perfis)', async () => {
    const api = criarApiFalsa();
    renderizarApp(api);
    await entrarComo('dev-proprietaria');
    await screen.findByText('Reajuste do brigadeiro');
    const antes = api.contar('/api/aprovacoes');
    await entrarComo('dev-producao');
    await screen.findByText(/Perfil: Produção/);
    await entrarComo('dev-proprietaria');
    await screen.findByText('Reajuste do brigadeiro');
    expect(api.contar('/api/aprovacoes')).toBeGreaterThan(antes);
  });

  it('navegando entre telas sem trocar de perfil, a sessão não é recarregada', async () => {
    const api = criarApiFalsa();
    renderizarApp(api);
    await entrarComo('dev-proprietaria');
    await screen.findByRole('heading', { name: 'Minha empresa' });
    await userEvent.click(await linkDaConta(/Minha sessão/));
    await screen.findByRole('heading', { name: 'Minha sessão' });
    expect(api.contar('/api/sessao')).toBe(1);
  });
});

describe('nenhum dado da API em armazenamento do navegador (03A-5)', () => {
  it('após percorrer as telas, só a lista fixa de chaves visuais pode existir', async () => {
    const api = criarApiFalsa();
    renderizarApp(api);
    await entrarComo('dev-proprietaria');
    await screen.findByText('Reajuste do brigadeiro');
    await userEvent.click(screen.getByRole('link', { name: /Configurações/ }));
    await userEvent.click(await screen.findByRole('checkbox', { name: /Reduzir movimento/ }));

    const chaves = Object.keys(window.localStorage);
    expect(
      chaves.every(
        (c) =>
          (CHAVES_PERMITIDAS as readonly string[]).includes(c) || c.startsWith(PREFIXO_CHECKLIST),
      ),
    ).toBe(true);
    expect(window.sessionStorage.length).toBe(0);
    const tudo = JSON.stringify({ ...window.localStorage });
    for (const trecho of [
      'brigadeiro',
      'Faturamento',
      'dev-proprietaria',
      'proprietaria',
      SENTINELA.descricao,
    ])
      expect(tudo).not.toContain(trecho);
  });

  it('a única preferência gravada é movimento reduzido (e some ao desfazer)', async () => {
    const api = criarApiFalsa();
    renderizarApp(api);
    await entrarComo('dev-proprietaria');
    await userEvent.click(await screen.findByRole('link', { name: /Configurações/ }));
    const caixa = await screen.findByRole('checkbox', { name: /Reduzir movimento/ });
    await userEvent.click(caixa);
    expect(window.localStorage.getItem('encanta:movimento')).toBe('reduzido');
    expect(document.documentElement.dataset.movimento).toBe('reduzido');
    await userEvent.click(caixa);
    expect(window.localStorage.getItem('encanta:movimento')).toBeNull();
  });
});

describe('sessão e acessibilidade', () => {
  it('telas neutras não têm violações de acessibilidade', async () => {
    const api = criarApiFalsa();
    const { container } = renderizarApp(api);
    expect(await violacoesAxe(container)).toEqual([]);
  });

  it('a página "Minha sessão" mostra o perfil e as permissões devolvidas pelo servidor', async () => {
    const api = criarApiFalsa();
    renderizarApp(api);
    await entrarComo('dev-producao');
    await userEvent.click(await linkDaConta(/Minha sessão/));
    expect(await screen.findByText('receitas:ler')).toBeInTheDocument();
    expect(screen.queryByText('financeiro:ler')).toBeNull();
    expect(screen.queryByText('indicadores:ler')).toBeNull();
  });
});
