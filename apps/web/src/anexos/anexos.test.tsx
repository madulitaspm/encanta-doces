import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ErroApi } from '../api/erros';
import type { ClienteApi } from '../api/cliente';
import { AnexosCampo } from '../componentes/AnexosCampo';
import { conferirArquivo, contarPaginasPdf, useAnexos, validarAnexo } from './anexos';

const arq = (nome: string, conteudo = 'x', tipo = 'text/plain') =>
  new File([conteudo], nome, { type: tipo });
const lido = (extra: Record<string, unknown> = {}) => ({
  id: 'a1',
  estado: 'extraido',
  tipo: 'txt',
  trechos: 2,
  paginas: null,
  truncado: false,
  reaproveitado: false,
  duplicado: false,
  motivo: null,
  ...extra,
});
const clienteCom = (
  enviarAnexo: ClienteApi['enviarAnexo'],
  enviar: ClienteApi['enviar'] = vi.fn(async (_c, _b, v) => v({ ok: true })),
): ClienteApi =>
  ({ obter: vi.fn(), enviar, ...(enviarAnexo ? { enviarAnexo } : {}) }) as ClienteApi;

describe('conferência no navegador', () => {
  it.each([
    ['receita.pdf', 10, null],
    ['receita.txt', 10, null],
    ['tabela.csv', 10, null],
    ['planilha.xlsx', 10, 'PDF, TXT e CSV'],
    ['foto.png', 10, 'PDF, TXT e CSV'],
    ['vazio.txt', 0, 'vazio'],
  ])('%s', (nome, tamanho, esperado) => {
    const f = new File([new Uint8Array(tamanho)], nome);
    const erro = conferirArquivo(f);
    if (esperado === null) expect(erro).toBeNull();
    else expect(erro).toContain(esperado);
  });
  it('recusa mais de 10 MB', () => {
    const f = new File([new Uint8Array(1)], 'a.txt');
    Object.defineProperty(f, 'size', { value: 10 * 1024 * 1024 + 1 });
    expect(conferirArquivo(f)).toContain('10 MB');
  });
  it('conta páginas de PDF pelos objetos /Type /Page (e não /Pages)', async () => {
    const pdf = '%PDF-1.4 /Type /Pages /Type /Page /Type/Page /Type /Catalog';
    expect(await contarPaginasPdf(arq('a.pdf', pdf, 'application/pdf'))).toBe(2);
    expect(await contarPaginasPdf(arq('b.pdf', '%PDF-1.4 sem paginas'))).toBeNull();
  });
  it('o validador só aceita o formato esperado', () => {
    expect(validarAnexo(lido()).trechos).toBe(2);
    expect(() => validarAnexo({ ...lido(), tipo: 'exe' })).toThrow();
    expect(() => validarAnexo({ ...lido(), estado: 'outro' })).toThrow();
  });
});

describe('useAnexos', () => {
  it('limita a 5 por envio e marca formatos não aceitos sem enviar', () => {
    const { result } = renderHook(() => useAnexos(clienteCom(vi.fn())));
    act(() =>
      result.current.escolher([
        ...Array.from({ length: 6 }, (_, i) => arq(`a${i}.txt`)),
        arq('x.docx'),
      ]),
    );
    const estados = result.current.itens.map((i) => i.estado);
    expect(estados.filter((e) => e === 'preparado')).toHaveLength(5);
    expect(estados.filter((e) => e === 'falhou')).toHaveLength(2);
    expect(result.current.itens.at(-2)?.motivo).toContain('No máximo 5');
  });

  it('envia cada arquivo uma vez, mostra o resultado e não reenvia o que já está lido', async () => {
    const enviarAnexo = vi.fn(async (_a, _d, v) => v(lido({ trechos: 3 })));
    const { result } = renderHook(() => useAnexos(clienteCom(enviarAnexo as never)));
    act(() => result.current.escolher([arq('receita.txt')]));
    let ok = false;
    await act(async () => {
      ok = await result.current.enviar('conversa', 'c1');
    });
    expect(ok).toBe(true);
    expect(result.current.itens[0]).toMatchObject({ estado: 'pronto', trechos: 3 });
    await act(async () => {
      await result.current.enviar('conversa', 'c1');
    });
    expect(enviarAnexo).toHaveBeenCalledTimes(1);
    expect(enviarAnexo.mock.calls[0]?.[1]).toMatchObject({ vinculo: 'conversa', id: 'c1' });
  });

  it('documento que o servidor não conseguiu ler fica como falha, com o motivo', async () => {
    const enviarAnexo = vi.fn(async (_a, _d, v) =>
      v(lido({ estado: 'falhou', motivo: 'Não encontrei texto no documento.', trechos: 0 })),
    );
    const { result } = renderHook(() => useAnexos(clienteCom(enviarAnexo as never)));
    act(() => result.current.escolher([arq('e.pdf', '%PDF-1.4', 'application/pdf')]));
    let ok = true;
    await act(async () => {
      ok = await result.current.enviar('rodada', 'r1');
    });
    expect(ok).toBe(false);
    expect(result.current.itens[0]).toMatchObject({
      estado: 'falhou',
      motivo: 'Não encontrei texto no documento.',
    });
  });

  it('PDF com mais de 20 páginas é barrado antes de enviar', async () => {
    const enviarAnexo = vi.fn();
    const { result } = renderHook(() => useAnexos(clienteCom(enviarAnexo as never)));
    const muitas = '%PDF-1.4 ' + '/Type /Page '.repeat(21);
    act(() => result.current.escolher([arq('g.pdf', muitas, 'application/pdf')]));
    await act(async () => {
      await result.current.enviar('conversa', 'c1');
    });
    expect(enviarAnexo).not.toHaveBeenCalled();
    expect(result.current.itens[0]?.motivo).toContain('mais de 20 páginas');
  });

  it('erro do servidor vira texto claro e não derruba o envio dos demais', async () => {
    const enviarAnexo = vi
      .fn()
      .mockRejectedValueOnce(new ErroApi('conflito', 409, { codigo: 'LIMITE_DE_PDF_NO_DIA' }))
      .mockImplementationOnce(async (_a, _d, v) => v(lido()));
    const { result } = renderHook(() => useAnexos(clienteCom(enviarAnexo as never)));
    act(() => result.current.escolher([arq('a.txt'), arq('b.txt', 'y')]));
    await act(async () => {
      await result.current.enviar('conversa', 'c1');
    });
    expect(result.current.itens.map((i) => i.estado)).toEqual(['falhou', 'pronto']);
    expect(result.current.itens[0]?.motivo).toContain('limite diário');
  });

  it('remover um anexo lido apaga o texto no servidor; um não enviado só sai da lista', async () => {
    const enviar = vi.fn(async (_c, _b, v) => v({ ok: true }));
    const enviarAnexo = vi.fn(async (_a, _d, v) => v(lido({ id: 'xyz-1' })));
    const { result } = renderHook(() =>
      useAnexos(clienteCom(enviarAnexo as never, enviar as never)),
    );
    act(() => result.current.escolher([arq('a.txt'), arq('b.txt', 'z')]));
    await act(async () => {
      await result.current.enviar('conversa', 'c1');
    });
    await act(async () => {
      await result.current.remover(result.current.itens[0]!.chave);
    });
    expect(enviar).toHaveBeenCalledWith('/api/anexos/xyz-1/excluir', {}, expect.any(Function));
    expect(result.current.itens).toHaveLength(1);
    act(() => result.current.escolher([arq('c.txt', 'w')]));
    const novo = result.current.itens.find((i) => i.estado === 'preparado')!;
    await act(async () => {
      await result.current.remover(novo.chave);
    });
    expect(enviar).toHaveBeenCalledTimes(1);
  });
});

describe('AnexosCampo', () => {
  it('mostra o aviso de que o original não é guardado, o estado e a remoção', async () => {
    const aoRemover = vi.fn();
    const aoEscolher = vi.fn();
    render(
      <AnexosCampo
        aoEscolher={aoEscolher}
        aoRemover={aoRemover}
        itens={[
          {
            chave: 'k1',
            nome: 'bolo.pdf',
            tamanho: 2048,
            arquivo: null,
            estado: 'pronto',
            trechos: 4,
            paginas: 2,
            reaproveitado: true,
          },
          {
            chave: 'k2',
            nome: 'x.docx',
            tamanho: 10,
            arquivo: null,
            estado: 'falhou',
            motivo: 'Por enquanto só leio PDF, TXT e CSV.',
          },
        ]}
      />,
    );
    expect(screen.getByText(/O arquivo original não é guardado/)).toBeTruthy();
    expect(
      screen.getByText(/4 trecho\(s\) lido\(s\) · 2 página\(s\) · já lido antes/),
    ).toBeTruthy();
    expect(screen.getByText(/só leio PDF, TXT e CSV/)).toBeTruthy();
    expect(screen.getByText('Lido')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Remover o anexo bolo.pdf' }));
    expect(aoRemover).toHaveBeenCalledWith('k1');
    const entrada = screen.getByLabelText(/Escolher documentos para anexar/) as HTMLInputElement;
    await userEvent.upload(entrada, [arq('a.txt'), arq('b.csv', 'a;b', 'text/csv')]);
    await waitFor(() => expect(aoEscolher).toHaveBeenCalledTimes(1));
    expect(aoEscolher.mock.calls[0]?.[0]).toHaveLength(2);
  });
});
