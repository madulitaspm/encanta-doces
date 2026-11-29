import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ErroApi } from '../api/erros';
import { violacoesAxe } from '../testes/apoio';
import { Botao } from './Botao';
import { Campo } from './Campo';
import { CartaoIndicador } from './CartaoIndicador';
import { Etiqueta } from './Etiqueta';
import {
  EstadoCarregando,
  EstadoErro,
  EstadoSemPermissao,
  EstadoVazio,
  SemInformacao,
} from './estados';

describe('componentes base (03A-4)', () => {
  it('Botão: é um <button type="button"> por padrão e responde ao teclado', async () => {
    const aoClicar = vi.fn();
    render(<Botao onClick={aoClicar}>Salvar</Botao>);
    const b = screen.getByRole('button', { name: 'Salvar' });
    expect(b).toHaveAttribute('type', 'button');
    b.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(aoClicar).toHaveBeenCalledTimes(2);
  });

  it('Etiqueta: o significado vem em texto, não só em cor', () => {
    render(
      <>
        <Etiqueta tom="critico">Vencido</Etiqueta>
        <Etiqueta tom="sucesso">Confirmado</Etiqueta>
      </>,
    );
    expect(screen.getByText('Vencido')).toBeInTheDocument();
    expect(screen.getByText('Confirmado')).toBeInTheDocument();
  });

  it('Campo: rótulo associado, ajuda e erro descritos para tecnologia assistiva', () => {
    render(<Campo rotulo="Data inicial" ajuda="Formato do navegador" erro="Informe a data" />);
    const campo = screen.getByLabelText('Data inicial');
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    expect(campo).toHaveAccessibleDescription('Formato do navegador Informe a data');
  });

  it('Cartão de indicador: título como cabeçalho, valor e fonte sempre presentes', () => {
    render(
      <CartaoIndicador titulo="Faturamento" valor="R$ 10,00" fonte="Indicadores">
        <p>corpo</p>
      </CartaoIndicador>,
    );
    const regiao = screen.getByRole('region', { name: 'Faturamento' });
    expect(regiao).toHaveTextContent('R$ 10,00');
    expect(regiao).toHaveTextContent('Fonte: Indicadores');
  });

  it('"Sem informação" é texto explícito e nunca o número zero', () => {
    render(<SemInformacao motivo="pendente" />);
    expect(screen.getByText(/Sem informação/)).toBeInTheDocument();
    expect(screen.queryByText(/0/)).toBeNull();
  });

  it('Estado de erro: anuncia o problema e oferece "Tentar de novo"', async () => {
    const tentar = vi.fn();
    render(<EstadoErro erro={new ErroApi('servidor', 500)} aoTentarDeNovo={tentar} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'O servidor não conseguiu responder agora.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(tentar).toHaveBeenCalledOnce();
  });

  it('Estado de erro sem ação não mostra botão', () => {
    render(<EstadoErro erro={new ErroApi('rede')} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a mensagem de erro não vaza conteúdo do servidor', () => {
    const erro = new ErroApi('servidor', 500);
    expect(erro.message).not.toMatch(/SELECT|stack|token/i);
  });

  describe('axe por estado (sem violações)', () => {
    const casos: [string, () => React.JSX.Element][] = [
      ['carregando', () => <EstadoCarregando rotulo="Carregando" />],
      ['erro', () => <EstadoErro erro={new ErroApi('rede')} aoTentarDeNovo={() => undefined} />],
      ['vazio', () => <EstadoVazio>Nada por aqui.</EstadoVazio>],
      ['sem permissão', () => <EstadoSemPermissao />],
      [
        'sem informação',
        () => (
          <p>
            <SemInformacao motivo="Q7" />
          </p>
        ),
      ],
      [
        'botões',
        () => (
          <>
            <Botao>Primário</Botao>
            <Botao variante="secundario">Secundário</Botao>
          </>
        ),
      ],
      [
        'etiquetas',
        () => (
          <>
            <Etiqueta>Neutro</Etiqueta>
            <Etiqueta tom="atencao">Atenção</Etiqueta>
            <Etiqueta tom="critico">Crítico</Etiqueta>
            <Etiqueta tom="sucesso">Ok</Etiqueta>
          </>
        ),
      ],
      ['campo com erro', () => <Campo rotulo="Data" erro="Inválida" />],
      ['cartão', () => <CartaoIndicador titulo="T" valor="1" fonte="F" />],
    ];
    it.each(casos)('%s', async (_nome, fabrica) => {
      const { container } = render(
        <main>
          <h1>Teste</h1>
          <h2>Seção</h2>
          {fabrica()}
        </main>,
      );
      expect(await violacoesAxe(container)).toEqual([]);
    });
  });
});
