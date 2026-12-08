import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CenaTabula, estadoDoLugar } from './CenaTabula';

const SALAS = [
  { id: 'financeiro', nome: 'Protetor do Tesouro' },
  { id: 'vendas', nome: 'Estrategista das Conquistas' },
];

describe('estadoDoLugar — só o que o servidor informou', () => {
  it('em andamento, concluído, falha e aguardando', () => {
    const falas = [
      { sala: 'financeiro', sintese: false, estado: 'respondida' },
      { sala: 'vendas', sintese: false, estado: 'falhou' },
    ];
    expect(estadoDoLugar('planner', 'planner', falas)).toBe('analisando');
    expect(estadoDoLugar('financeiro', null, falas)).toBe('concluido');
    expect(estadoDoLugar('vendas', null, falas)).toBe('falha');
    expect(estadoDoLugar('producao', null, falas)).toBe('aguardando');
  });
});

describe('CenaTabula', () => {
  it('identificação só ao tocar/focar; frase da mesa sempre visível; link para a sala', () => {
    render(<CenaTabula salas={SALAS} etapa={null} falas={[]} convocados={[]} />);
    expect(screen.getByText('Os Guardiões recomendam. Maduh decide.')).toBeTruthy();
    expect(screen.queryByRole('tooltip')).toBeNull();
    const botao = screen.getByRole('button', { name: /Protetor do Tesouro: Aguardando/ });
    fireEvent.click(botao);
    const dica = screen.getByRole('tooltip');
    expect(dica.textContent).toContain('Financeiro e caixa');
    expect(dica.querySelector('a')?.getAttribute('href')).toContain('/conselho/financeiro');
    fireEvent.keyDown(botao, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('mostra só os Guardiões permitidos ao perfil', () => {
    render(<CenaTabula salas={[SALAS[0]!]} etapa={null} falas={[]} convocados={[]} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});
