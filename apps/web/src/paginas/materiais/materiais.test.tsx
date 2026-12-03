import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';
import { caminhoDePrevia, conferirIntegridade, sha256Hex } from './integridade';

const entrar = (usuario: string) =>
  userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);

async function abrir(usuario: string) {
  document.documentElement.lang = 'pt-BR';
  irPara('/materiais');
  const api = criarApiFalsa();
  renderizarApp(api);
  await entrar(usuario);
  return api;
}
beforeEach(() => window.localStorage.clear());

describe('Biblioteca de materiais (D03)', () => {
  it('lista, distingue ativo aprovado de referência e mostra o detalhe sem alterar nada', async () => {
    await abrir('dev-marketing');
    const tabela = await screen.findByRole('table', { name: 'Biblioteca de materiais' });
    expect(tabela).toHaveTextContent('Ativo aprovado');
    expect(tabela).toHaveTextContent('Só referência');
    expect(tabela).toHaveTextContent('Mascotes oficiais');
    await userEvent.click(screen.getAllByRole('button', { name: 'Ver' })[0]!);
    expect(await screen.findByText(/Hash SHA-256 do original/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Prévia de Potinho/ })).toHaveAttribute(
      'src',
      '/assets/identidade-visual/referencias/04-guia-visual-mascote-potinho.webp',
    );
    expect(screen.getByRole('list', { name: 'Conteúdos vinculados' })).toHaveTextContent(
      'Post fictício de Páscoa',
    );
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('referência com URL externa nunca é carregada como imagem', async () => {
    await abrir('dev-marketing');
    await screen.findByRole('table', { name: 'Biblioteca de materiais' });
    expect(document.querySelector('img[src^="http"]')).toBeNull();
  });

  it('Produção não vê a biblioteca', async () => {
    const api = await abrir('dev-producao');
    expect((await screen.findAllByText(/Sem permissão/i)).length).toBeGreaterThan(0);
    expect(api.contar('/api/materiais')).toBe(0);
  });
});

describe('integridade do original', () => {
  it('só aceita arquivos da pasta oficial de identidade visual', () => {
    const ok = 'assets/identidade-visual/referencias/a.webp';
    expect(caminhoDePrevia(ok)).toBe(`/${ok}`);
    for (const ruim of [
      null,
      'https://exemplo.invalido/a.png',
      '/assets/identidade-visual/a.png',
      'assets/identidade-visual/../segredo.png',
      'assets/identidade-visual//a.png',
      'assets/identidade-visual/a.exe',
      'assets/outro/a.png',
      'assets\\identidade-visual\\a.png',
    ])
      expect(caminhoDePrevia(ruim), String(ruim)).toBeNull();
  });

  it('confere o hash do arquivo: íntegro, diferente ou indisponível', async () => {
    const bytes = new TextEncoder().encode('arquivo fictício').buffer as ArrayBuffer;
    const hash = await sha256Hex(bytes);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    const resposta = (ok: boolean) =>
      vi.fn(async () => ({ ok, arrayBuffer: async () => bytes }) as unknown as Response);
    expect(await conferirIntegridade('/x', hash, resposta(true))).toBe('integro');
    expect(await conferirIntegridade('/x', 'f'.repeat(64), resposta(true))).toBe('diferente');
    expect(await conferirIntegridade('/x', hash, resposta(false))).toBe('indisponivel');
    expect(
      await conferirIntegridade('/x', hash, vi.fn().mockRejectedValue(new Error('rede'))),
    ).toBe('indisponivel');
  });
});
