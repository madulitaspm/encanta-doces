import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Ativo } from '../componentes/EspacoReservado';
import { useSessaoAtiva } from '../sessao/SessaoProvider';
import { Cabecalho } from './Cabecalho';
import { montarMenuLateral } from './menuLateral';
import { encontrarRota } from './rotas';
import { Navegacao, type ItemMenu } from './Navegacao';
import { rotuloContagem } from '../formato/contagem';
import { contagemDe, usePendencias } from './Pendencias';
import { useCaminho } from './roteador';
import { useCompacto } from './useCompacto';

/** Marca da casca. O logotipo oficial ainda não foi entregue: fica o espaço reservado (nada é redesenhado). */
function Marca() {
  return (
    <div className="topo-marca">
      <Ativo id="logo-horizontal" tamanho={40} />
      <span className="topo-nome">Encanta Doces</span>
    </div>
  );
}

export function Casca({ children }: { children: ReactNode }) {
  const { sessao } = useSessaoAtiva();
  const caminho = useCaminho();
  const compacto = useCompacto();
  const { permitido, estado } = usePendencias();
  const principal = useRef<HTMLElement>(null);
  const primeira = useRef(true);
  const rota = encontrarRota(caminho);
  const titulo = rota?.titulo ?? 'Página não encontrada';

  // A cada navegação: título da página e foco no conteúdo (não na carga inicial).
  useEffect(() => {
    document.title = `${titulo} — Encanta Doces`;
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    principal.current?.focus();
  }, [caminho, titulo]);

  const itens = useMemo<ItemMenu[]>(() => {
    const pendentes = permitido ? contagemDe(estado) : null;
    return montarMenuLateral(sessao).map((r) => {
      const base = { ...r };
      if (r.id !== 'central' || !pendentes) return base;
      const rotulo = rotuloContagem(pendentes.contagem);
      if (rotulo === null)
        return { ...base, anuncio: 'contagem de pendências indisponível (limite da consulta)' };
      const unico = pendentes.contagem.tipo === 'exata' && pendentes.contagem.quantidade === 1;
      return {
        ...base,
        contador: rotulo,
        anuncio: `${rotulo} ${unico ? 'aprovação pendente' : 'aprovações pendentes'}`,
      };
    });
  }, [sessao, permitido, estado]);

  return (
    <div className="app" data-universo="planner">
      <a className="pular" href="#conteudo">
        Pular para o conteúdo
      </a>
      <Cabecalho {...(compacto ? { marca: <Marca /> } : {})} />
      <Navegacao
        itens={itens}
        atual={rota?.menuPai ?? rota?.caminho ?? caminho}
        compacto={compacto}
        marca={<Marca />}
      />
      <main id="conteudo" ref={principal} tabIndex={-1} className="conteudo">
        {children}
      </main>
    </div>
  );
}
