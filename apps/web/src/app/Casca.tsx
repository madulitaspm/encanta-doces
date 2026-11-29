import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Ativo } from '../componentes/EspacoReservado';
import { SeletorPerfilDev } from '../dev/SeletorPerfilDev';
import { useControleSessao, useSessaoAtiva } from '../sessao/SessaoProvider';
import { encontrarRota, itensDoMenu } from './rotas';
import { Navegacao, type ItemMenu } from './Navegacao';
import { rotuloContagem } from '../formato/contagem';
import { contagemDe, usePendencias } from './Pendencias';
import { useCaminho } from './roteador';
import { useCompacto } from './useCompacto';

const ROTULO_PERFIL = {
  proprietaria: 'Proprietária',
  producao: 'Produção',
  atendimento: 'Atendimento',
  marketing: 'Marketing',
} as const;

export function Casca({ children }: { children: ReactNode }) {
  const { sessao } = useSessaoAtiva();
  const { desenvolvimento } = useControleSessao();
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
    return itensDoMenu(sessao).map((r) => {
      const base = { id: r.id, caminho: r.caminho, titulo: r.titulo };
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
      <header className="topo">
        <div className="topo-marca">
          <Ativo id="logo-horizontal" tamanho={40} />
          <span className="topo-nome">Encanta Doces</span>
        </div>
        <div className="topo-sessao">
          <span>Perfil: {ROTULO_PERFIL[sessao.perfil]}</span>
          {import.meta.env.DEV && desenvolvimento ? <SeletorPerfilDev /> : null}
        </div>
        {import.meta.env.DEV && desenvolvimento ? (
          <p className="faixa-dev" role="note">
            Ambiente de desenvolvimento · dados fictícios · identidade DEV, não é autenticação
          </p>
        ) : null}
      </header>
      <Navegacao
        itens={itens}
        atual={rota?.id === 'central-proposta' ? '/central' : (rota?.caminho ?? caminho)}
        compacto={compacto}
      />
      <main id="conteudo" ref={principal} tabIndex={-1} className="conteudo">
        {children}
      </main>
    </div>
  );
}
