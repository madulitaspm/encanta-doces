import { useEffect, useId, useRef, useState } from 'react';
import { Icone } from '../componentes/Icone';
import { Link } from './roteador';

/** Menu da conta: só leva a telas que já existem (sessão e preferências). */
export function MenuConta() {
  const [aberto, setAberto] = useState(false);
  const idPainel = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setAberto(false);
      botao.current?.focus();
    };
    const fora = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener('keydown', tecla);
    document.addEventListener('mousedown', fora);
    return () => {
      document.removeEventListener('keydown', tecla);
      document.removeEventListener('mousedown', fora);
    };
  }, [aberto]);

  return (
    <div className="popover popover-direita" ref={raiz}>
      <button
        ref={botao}
        type="button"
        className="topo-botao"
        aria-expanded={aberto}
        aria-controls={idPainel}
        aria-label="Minha conta"
        onClick={() => setAberto((a) => !a)}
      >
        <Icone nome="usuario" />
        <span className="topo-botao-texto">Minha conta</span>
      </button>
      <ul id={idPainel} className="popover-painel popover-lista" hidden={!aberto}>
        <li>
          <Link para="/sessao" onClick={() => setAberto(false)}>
            Minha sessão
          </Link>
        </li>
        <li>
          <Link para="/preferencias" onClick={() => setAberto(false)}>
            Preferências
          </Link>
        </li>
      </ul>
    </div>
  );
}
