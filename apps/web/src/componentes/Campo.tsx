import { useId, type InputHTMLAttributes } from 'react';

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  rotulo: string;
  erro?: string | null;
  ajuda?: string;
}

export function Campo({ rotulo, erro, ajuda, ...resto }: Props) {
  const id = useId();
  const idAjuda = `${id}-ajuda`;
  const idErro = `${id}-erro`;
  const descrito = [ajuda ? idAjuda : null, erro ? idErro : null].filter(Boolean).join(' ');
  return (
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      <input
        id={id}
        aria-invalid={erro ? true : undefined}
        {...(descrito ? { 'aria-describedby': descrito } : {})}
        {...resto}
      />
      {ajuda ? (
        <p id={idAjuda} className="campo-ajuda">
          {ajuda}
        </p>
      ) : null}
      {erro ? (
        <p id={idErro} className="campo-erro">
          {erro}
        </p>
      ) : null}
    </div>
  );
}
