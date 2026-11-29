import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

describe('ferramentas do front-end (03A-1)', () => {
  it('renderiza em ambiente de navegador simulado', () => {
    render(<p>pronto</p>);
    expect(screen.getByText('pronto')).toBeInTheDocument();
  });
});
