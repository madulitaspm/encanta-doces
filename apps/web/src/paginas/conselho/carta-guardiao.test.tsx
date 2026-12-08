import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CartaGuardiao, estadoDaCarta, ROTULO_ESTADO_CARTA } from './CartaGuardiao';
import { GUARDIOES_D16 } from './guardioes';

describe('estadoDaCarta — só reflete o que o servidor informou', () => {
  it('sem respostas: aguardando', () => {
    expect(estadoDaCarta([], false)).toBe('aguardando');
    expect(estadoDaCarta([null], false)).toBe('aguardando');
  });
  it('envio em andamento ou resposta pendente: analisando', () => {
    expect(estadoDaCarta([], true)).toBe('analisando');
    expect(estadoDaCarta([{ estado: 'pendente', erro: null }], false)).toBe('analisando');
  });
  it('respondida / esclarecimento: concluído', () => {
    expect(estadoDaCarta([{ estado: 'respondida', erro: null }], false)).toBe('concluido');
    expect(estadoDaCarta([{ estado: 'esclarecimento', erro: null }], false)).toBe('concluido');
  });
  it('falhou e indisponível: falha; IA não configurada: pendente de configuração', () => {
    expect(estadoDaCarta([{ estado: 'falhou', erro: 'JSON_INVALIDO' }], false)).toBe('falha');
    expect(estadoDaCarta([{ estado: 'indisponivel', erro: 'LIMITE_DIARIO' }], false)).toBe('falha');
    expect(estadoDaCarta([{ estado: 'indisponivel', erro: 'IA_NAO_CONFIGURADA' }], false)).toBe(
      'pendente-config',
    );
  });
});

describe('CartaGuardiao', () => {
  it.each(GUARDIOES_D16.map((g) => [g.id, g.nome, g.numero] as const))(
    '%s: nome oficial, numeração e estado em texto',
    (id, nome, numero) => {
      const { container } = render(<CartaGuardiao guardiao={id} estado="analisando" />);
      expect(container.querySelector('.carta-frente .carta-nome')?.textContent).toBe(nome);
      expect(container.querySelector('.carta-numero')?.textContent).toBe(
        `${String(numero).padStart(2, '0')}/07`,
      );
      expect(screen.getByRole('status').textContent).toContain(ROTULO_ESTADO_CARTA.analisando);
    },
  );

  it('virar mostra o catálogo autorizado e o botão informa o estado', () => {
    const { container } = render(<CartaGuardiao guardiao="vendas" estado="aguardando" />);
    const botao = screen.getByRole('button', { name: /virar a carta/i });
    expect(botao.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(botao);
    expect(botao.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('.carta-virada')).not.toBeNull();
    expect(container.querySelector('.carta-verso')?.textContent).toContain(
      'ver_inteligencia_comercial',
    );
    expect(container.querySelector('.carta-verso')?.textContent).not.toContain('ver_rotinas');
  });

  it('guardião desconhecido: não desenha nada', () => {
    const { container } = render(<CartaGuardiao guardiao="inexistente" estado="aguardando" />);
    expect(container.firstChild).toBeNull();
  });
});

describe('consultas registradas (sem fase simulada)', () => {
  it('lista só consultas gravadas pelo servidor na última resposta', async () => {
    const { consultasDaCarta } = await import('./CartaGuardiao');
    expect(consultasDaCarta([])).toEqual([]);
    expect(consultasDaCarta([{ pareceres: [] }])).toEqual([]);
    expect(
      consultasDaCarta([{ pareceres: [{ destino: 'financeiro' }, { destino: 'financeiro' }] }]),
    ).toEqual(['Protetor do Tesouro']);
  });
  it('a carta mostra a consulta registrada como fato', () => {
    render(
      <CartaGuardiao guardiao="vendas" estado="analisando" consultou={['Protetor do Tesouro']} />,
    );
    expect(screen.getByRole('status').textContent).toContain(
      'Consulta registrada a outro Guardião',
    );
  });
});
