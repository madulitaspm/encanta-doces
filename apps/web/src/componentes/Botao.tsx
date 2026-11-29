import type { ButtonHTMLAttributes } from 'react';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: 'primario' | 'secundario';
}

/** Alvo de toque mínimo de 44 px e foco visível (estilos em `componentes.css`). */
export function Botao({ variante = 'primario', type = 'button', className, ...resto }: Props) {
  return (
    <button
      type={type}
      className={`botao botao-${variante}${className ? ` ${className}` : ''}`}
      {...resto}
    />
  );
}
