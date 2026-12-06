import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ZonaDeArquivos } from './ZonaDeArquivos';
import { sha256Hex } from '../paginas/materiais/integridade';
import { violacoesAxe } from '../testes/apoio';
import type { MaterialItem } from '../api/validadoresConclusao';

const arquivo = (conteudo: string, nome: string, tipo: string) =>
  new File([conteudo], nome, { type: tipo });
const aprovado = (sha: string): MaterialItem => ({
  id: 'm1',
  categoria: 'fotografia',
  natureza: 'aprovado',
  nome: 'Foto oficial',
  descricao: null,
  etiquetas: null,
  formatoArquivo: 'jpg',
  localizacao: 'x',
  sha256: sha,
  status: 'ativo',
  versao: 1,
});

describe('ZonaDeArquivos (react-dropzone)', () => {
  it('seleciona vários arquivos, calcula o hash e confere com o ativo aprovado', async () => {
    const conteudo = 'imagem-ficticia';
    const sha = await sha256Hex(new TextEncoder().encode(conteudo).buffer as ArrayBuffer);
    const { container } = render(
      <ZonaDeArquivos rotulo="Escolher mídias" biblioteca={[aprovado(sha)]} />,
    );
    const entrada = container.querySelector('input[type=file]') as HTMLInputElement;
    expect(entrada.multiple).toBe(true);
    await userEvent.upload(entrada, [
      arquivo(conteudo, 'bolo.jpg', 'image/jpeg'),
      arquivo('outro', 'novo.png', 'image/png'),
    ]);
    const lista = await screen.findByRole('list', { name: 'Arquivos selecionados' });
    await waitFor(() => expect(lista.querySelectorAll('li')).toHaveLength(2));
    expect(lista).toHaveTextContent('Corresponde ao ativo aprovado “Foto oficial”');
    expect(lista).toHaveTextContent('Não está na biblioteca como ativo aprovado');
    expect(await violacoesAxe(container)).toEqual([]);
  });
  it('recusa formato inválido com mensagem em português', async () => {
    const { container } = render(<ZonaDeArquivos rotulo="Escolher mídias" />);
    const entrada = container.querySelector('input[type=file]') as HTMLInputElement;
    await userEvent.upload(entrada, arquivo('x', 'planilha.pdf', 'application/pdf'), {
      applyAccept: false,
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('planilha.pdf: formato não aceito');
    expect(screen.queryByRole('list', { name: 'Arquivos selecionados' })).toBeNull();
  });
  it('recusa arquivo acima de 100 MB', async () => {
    const { container } = render(<ZonaDeArquivos rotulo="Escolher mídias" />);
    const grande = new File(['a'], 'filme.mp4', { type: 'video/mp4' });
    Object.defineProperty(grande, 'size', { value: 101 * 1024 * 1024 });
    await userEvent.upload(container.querySelector('input[type=file]') as HTMLInputElement, grande);
    expect(await screen.findByRole('alert')).toHaveTextContent('passa de 100 MB');
  });

  it('também valida no servidor: aceito mostra confirmação; recusado mostra o motivo', async () => {
    const sha = await sha256Hex(new TextEncoder().encode('ok').buffer as ArrayBuffer);
    const validar = async (f: File) => {
      if (f.name === 'ruim.png') throw new Error('400');
      return { sha256: sha, tipo: 'image/jpeg' };
    };
    const { container } = render(
      <ZonaDeArquivos rotulo="Escolher mídias" validarNoServidor={validar} />,
    );
    await userEvent.upload(container.querySelector('input[type=file]') as HTMLInputElement, [
      arquivo('ok', 'bom.jpg', 'image/jpeg'),
      arquivo('x', 'ruim.png', 'image/png'),
    ]);
    const lista = await screen.findByRole('list', { name: 'Arquivos selecionados' });
    await waitFor(() => expect(lista.querySelectorAll('li')).toHaveLength(2));
    expect(lista).toHaveTextContent('Validado pelo servidor');
    expect(lista).toHaveTextContent('Recusado pelo servidor: o servidor não aceitou o arquivo');
  });
});
