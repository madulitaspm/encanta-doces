import { describe, expect, it, vi } from 'vitest';
import { criarCliente } from './cliente';
import { ErroApi } from './erros';
import { validarSessao } from './validadores';

const resposta = (status: number, corpo: unknown = {}) =>
  new Response(JSON.stringify(corpo), { status });
const ident = (x: unknown) => x;

const cliente = (impl: typeof fetch, sinal = new AbortController().signal) =>
  criarCliente({ sinal, fetchImpl: impl });

describe('cliente da API (somente leitura)', () => {
  it('só faz GET, sem cache e com credenciais do mesmo domínio', async () => {
    const f = vi.fn(async () => resposta(200, { ok: 1 }));
    await cliente(f as unknown as typeof fetch).obter('/api/x', ident);
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.method).toBe('GET');
    expect(init.cache).toBe('no-store');
    expect(init.credentials).toBe('same-origin');
    expect(init.body).toBeUndefined();
  });

  it('só expõe leitura (obter), o envio restrito da Central (enviar), a validação de um arquivo (enviarArquivo) e o envio de um anexo de texto (enviarAnexo)', () => {
    expect(Object.keys(cliente(vi.fn() as unknown as typeof fetch)).sort()).toEqual([
      'enviar',
      'enviarAnexo',
      'enviarArquivo',
      'obter',
    ]);
  });

  it('escrita: só POST e só nas rotas fechadas (decisão, retomada, lote e correção da Central; entradas)', async () => {
    const f = vi.fn(async () => resposta(200, { ok: 1 }));
    const c = cliente(f as unknown as typeof fetch);
    const permitidos = [
      '/api/aprovacoes/propostas/abc-123/decisao',
      '/api/aprovacoes/propostas/abc-123/execucao/retomar',
      '/api/aprovacoes/lote',
      '/api/aprovacoes/grupos/abc-123/correcao',
      '/api/entradas',
      '/api/conversas',
      '/api/conversas/abc-123/mensagens',
      '/api/simulacoes/equilibrio-mix',
    ];
    for (const caminho of permitidos) await c.enviar(caminho, { x: 1 }, ident);
    expect(f).toHaveBeenCalledTimes(8);
    for (const [, init] of f.mock.calls as unknown as [string, RequestInit][]) {
      expect(init.method).toBe('POST');
      expect(init.body).toBe('{"x":1}');
      expect((init.headers as Record<string, string>)['content-type']).toBe('application/json');
    }
  });

  it.each([
    '/api/conversas/abc',
    '/api/conversas/abc/mensagens/x',
    '/api/entradas/abc',
    '/api/entradas/',
    '/api/tarefas',
    '/api/aprovacoes/grupos/g1/correcao/extra',
    '/api/aprovacoes/grupos/../correcao',
    '/api/aprovacoes/propostas/p1/decisao/x',
    '/api/calculos/ficha',
    '/api/simulacoes/promocao/extra',
    '/api/aprovacoes/propostas/../lote',
    '/api/aprovacoes/propostas/x y/decisao',
    '/api/aprovacoes/lote/extra',
    '/api/financeiro/contas',
    'https://externo.test/api/aprovacoes/lote',
  ])('escrita em %s é recusada ANTES de sair do navegador', async (caminho) => {
    const f = vi.fn();
    await expect(
      cliente(f as unknown as typeof fetch).enviar(caminho, {}, ident),
    ).rejects.toMatchObject({ tipo: 'requisicao-invalida' });
    expect(f).not.toHaveBeenCalled();
  });

  it('erro do servidor: guarda só o código e os campos estruturados aceitos (sem texto livre)', async () => {
    const f = vi.fn(async () =>
      resposta(409, {
        erro: 'VERSAO_OBSOLETA',
        versao_atual: 3,
        estado_decisao: 'pendente',
        mensagem: 'texto livre',
        stack: 'x',
      }),
    );
    try {
      await cliente(f as unknown as typeof fetch).enviar('/api/aprovacoes/lote', {}, ident);
      throw new Error('deveria falhar');
    } catch (e) {
      expect(e).toBeInstanceOf(ErroApi);
      const erro = e as ErroApi;
      expect(erro.tipo).toBe('conflito');
      expect(erro.codigo).toBe('VERSAO_OBSOLETA');
      expect(erro.detalhes).toEqual({ versao_atual: 3, estado_decisao: 'pendente' });
    }
  });

  it('código de erro fora do padrão é descartado', async () => {
    const f = vi.fn(async () => resposta(400, { erro: '<script>alert(1)</script>' }));
    await expect(
      cliente(f as unknown as typeof fetch).obter('/api/x', ident),
    ).rejects.toMatchObject({ codigo: null });
  });

  it('recusa caminho que não seja da API (nada vai a outro servidor)', async () => {
    const f = vi.fn();
    await expect(
      cliente(f as unknown as typeof fetch).obter('https://externo.test/api/x', ident),
    ).rejects.toMatchObject({ tipo: 'requisicao-invalida' });
    expect(f).not.toHaveBeenCalled();
  });

  it.each([
    [401, 'nao-autenticado'],
    [403, 'sem-permissao'],
    [404, 'nao-encontrado'],
    [409, 'conflito'],
    [400, 'requisicao-invalida'],
    [500, 'servidor'],
    [503, 'servidor'],
  ])('status %s vira o erro %s', async (status, tipo) => {
    const f = vi.fn(async () => resposta(status));
    await expect(
      cliente(f as unknown as typeof fetch).obter('/api/x', ident),
    ).rejects.toMatchObject({ tipo, status });
  });

  it('falha de rede vira "rede"', async () => {
    const f = vi.fn(async () => {
      throw new TypeError('falhou');
    });
    await expect(
      cliente(f as unknown as typeof fetch).obter('/api/x', ident),
    ).rejects.toMatchObject({
      tipo: 'rede',
    });
  });

  it('JSON inválido ou fora da forma esperada vira "resposta-invalida" (fail-closed)', async () => {
    const quebrado = vi.fn(async () => new Response('<html>', { status: 200 }));
    await expect(
      cliente(quebrado as unknown as typeof fetch).obter('/api/x', ident),
    ).rejects.toMatchObject({ tipo: 'resposta-invalida' });
    const errada = vi.fn(async () => resposta(200, { perfil: 'chefe', permissoes: [] }));
    await expect(
      cliente(errada as unknown as typeof fetch).obter('/api/sessao', validarSessao),
    ).rejects.toMatchObject({ tipo: 'resposta-invalida' });
  });

  it('sessão cancelada: a resposta tardia nunca é entregue', async () => {
    const ctrl = new AbortController();
    const f = vi.fn(async () => {
      ctrl.abort();
      return resposta(200, { ok: 1 });
    });
    const promessa = cliente(f as unknown as typeof fetch, ctrl.signal).obter('/api/x', ident);
    await expect(promessa).rejects.toBeInstanceOf(ErroApi);
    await expect(promessa).rejects.toMatchObject({ tipo: 'cancelado' });
  });

  it('cabeçalhos extras são aplicados (identidade de desenvolvimento)', async () => {
    const f = vi.fn(async () => resposta(200, {}));
    await criarCliente({
      sinal: new AbortController().signal,
      fetchImpl: f as unknown as typeof fetch,
      cabecalhos: () => ({ 'x-teste': '1' }),
    }).obter('/api/x', ident);
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>)['x-teste']).toBe('1');
  });
});

describe('validarSessao', () => {
  const base = { usuario: 'u', perfil: 'producao', empresa: 'e', permissoes: ['sessao:ler'] };
  it('descarta permissões desconhecidas (nega por padrão)', () => {
    const s = validarSessao({ ...base, permissoes: ['sessao:ler', 'inventada:ler', 42] });
    expect(s.permissoes).toEqual(['sessao:ler']);
  });
  it('usa o fuso informado pelo servidor; ausente ou inválido cai no padrão do produto', () => {
    expect(validarSessao({ ...base, fuso: 'America/Manaus' }).fuso).toBe('America/Manaus');
    for (const ruim of [undefined, '', 'Marte/Olimpo', 42, null, {}])
      expect(validarSessao({ ...base, fuso: ruim }).fuso).toBe('America/Sao_Paulo');
  });
  it('recusa perfil desconhecido e formas inesperadas', () => {
    expect(() => validarSessao({ ...base, perfil: 'admin' })).toThrow();
    expect(() => validarSessao({ ...base, permissoes: 'sessao:ler' })).toThrow();
    expect(() => validarSessao(null)).toThrow();
  });
});
