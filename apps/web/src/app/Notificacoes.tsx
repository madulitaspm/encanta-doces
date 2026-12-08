import { useEffect, useId, useRef, useState } from 'react';
import { Icone } from '../componentes/Icone';
import { rotuloContagem } from '../formato/contagem';
import { contagemDe, usePendencias } from './Pendencias';
import { CentralRapida } from './CentralRapida';

/**
 * Notificações do cabeçalho: o sino abre a central rápida (aprovações pendentes e alertas abertos)
 * sem sair da página. A contagem do sino é a mesma do menu e do painel.
 */
export function Notificacoes() {
  const { permitido, estado } = usePendencias();
  const [aberto, setAberto] = useState(false);
  const idPainel = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const pendentes = permitido ? contagemDe(estado) : null;
  const rotulo = pendentes ? rotuloContagem(pendentes.contagem) : null;
  const quantidade =
    pendentes?.contagem.tipo === 'exata' || pendentes?.contagem.tipo === 'minimo'
      ? pendentes.contagem.quantidade
      : 0;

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
    <div className="popover" ref={raiz}>
      <button
        ref={botao}
        type="button"
        className="topo-botao"
        aria-expanded={aberto}
        aria-controls={idPainel}
        onClick={() => setAberto((a) => !a)}
      >
        <Icone nome="sino" />
        <span className="so-leitor">
          Notificações
          {rotulo !== null && quantidade > 0
            ? `, ${rotulo} ${quantidade === 1 ? 'aprovação pendente' : 'aprovações pendentes'}`
            : ''}
        </span>
        {rotulo !== null && quantidade > 0 ? (
          <span className="topo-contador" aria-hidden="true">
            {rotulo}
          </span>
        ) : null}
      </button>
      <div id={idPainel} className="popover-painel popover-central" hidden={!aberto}>
        {aberto ? <CentralRapida fechar={() => setAberto(false)} /> : null}
      </div>
    </div>
  );
}
