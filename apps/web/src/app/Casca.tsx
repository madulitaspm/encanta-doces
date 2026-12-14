import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Ativo } from '../componentes/EspacoReservado';
import { arquivoDoAtivo, ativoPorId } from '../design/ativos';
import { FaixaPagina } from './FaixaPagina';
import { useSessaoAtiva } from '../sessao/SessaoProvider';
import { Cabecalho } from './Cabecalho';
import { montarMenuConselho, montarMenuLateral } from './menuLateral';
import { encontrarRota } from './rotas';
import { Navegacao, type ItemMenu } from './Navegacao';
import { rotuloContagem } from '../formato/contagem';
import { contagemDe, usePendencias } from './Pendencias';
import { useCaminho } from './roteador';
import { useCompacto } from './useCompacto';
import { useAgora } from './relogio';
import { saudacaoDoDia } from './saudacao';

/** Universo visual da rota: Conselho (esmeralda e dourado) para Conselho, salas, Tábula e memória. */
const ROTAS_DO_CONSELHO = new Set(['conselho', 'conselho-sala', 'tabula', 'memoria']);

/** Logotipo aprovado (arquivo oficial registrado em ativos.json); sem arquivo, espaço reservado. */
function Logo({ id, tamanho, classe }: { id: string; tamanho: number; classe: string }) {
  const ativo = ativoPorId(id);
  const arquivo = ativo ? arquivoDoAtivo(ativo) : null;
  if (!ativo || !arquivo) return <Ativo id={id} tamanho={tamanho} />;
  return <img className={classe} src={arquivo} alt={ativo.nome} />;
}

/** Marca da casca: wordmark no menu lateral; versão horizontal no topo do celular. */
function Marca({ compacta }: { compacta?: boolean }) {
  const { sessao } = useSessaoAtiva();
  if (sessao.tema !== 'encanta') {
    return (
      <div className={`topo-marca marca-grimorium${compacta ? ' marca-compacta' : ''}`}>
        <svg className="marca-estrela" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
          <path d="M24 3 L27 21 L45 24 L27 27 L24 45 L21 27 L3 24 L21 21 Z" fill="currentColor" />
          <circle cx="24" cy="24" r="14" fill="none" stroke="currentColor" strokeWidth="0.8" />
        </svg>
        <span className="marca-nome">Grimorium</span>
        {compacta ? null : <span className="marca-sub">Gestão inteligente</span>}
        <span className="marca-filete" aria-hidden="true" />
        {sessao.perfilConcluido === true && sessao.empresaNome ? (
          <span className="marca-empresa">
            {sessao.empresaLogo ? (
              <img className="marca-empresa-logo" src="/api/empresa/logo" alt="" />
            ) : null}
            <span>{sessao.empresaNome}</span>
          </span>
        ) : null}
      </div>
    );
  }
  return (
    <div className="topo-marca">
      {compacta ? (
        <Logo id="logo-horizontal" tamanho={40} classe="logo-horizontal" />
      ) : (
        <Logo id="logo-principal" tamanho={160} classe="logo-principal" />
      )}
      <span className="so-leitor">Encanta Doces</span>
    </div>
  );
}

/** Selo do Conselho no menu esmeralda (arquivo oficial registrado; sem arquivo, espaço reservado). */
function MarcaConselho() {
  return (
    <div className="topo-marca marca-conselho">
      <Logo id="emblema-conselho" tamanho={160} classe="logo-principal" />
      <span className="so-leitor">Conselho dos Sete Guardiões</span>
    </div>
  );
}

export function Casca({ children }: { children: ReactNode }) {
  const { sessao } = useSessaoAtiva();
  const caminho = useCaminho();
  const compacto = useCompacto();
  const { permitido, estado } = usePendencias();
  const agora = useAgora()();
  const principal = useRef<HTMLElement>(null);
  const primeira = useRef(true);
  const rota = encontrarRota(caminho);
  const titulo = rota?.titulo ?? 'Página não encontrada';
  const conselho = rota !== undefined && ROTAS_DO_CONSELHO.has(rota.id);

  // A cada navegação: título da página e foco no conteúdo (não na carga inicial).
  useEffect(() => {
    document.title = `${titulo} — Encanta Doces`;
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    // Foco no conteúdo sem esconder o cabeçalho: a rolagem volta ao topo da página.
    principal.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [caminho, titulo]);

  const itens = useMemo<ItemMenu[]>(() => {
    if (conselho) return montarMenuConselho(sessao);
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
  }, [sessao, permitido, estado, conselho]);

  return (
    <div className="app" data-universo={conselho ? 'conselho' : 'planner'}>
      <a className="pular" href="#conteudo">
        Pular para o conteúdo
      </a>
      <Cabecalho conselho={conselho} {...(compacto ? { marca: <Marca compacta /> } : {})} />
      <Navegacao
        itens={itens}
        atual={rota?.menuPai ?? rota?.caminho ?? caminho}
        compacto={compacto}
        marca={conselho ? <MarcaConselho /> : <Marca />}
        rotulo={conselho ? 'Conselho' : 'Principal'}
      />
      <main id="conteudo" ref={principal} tabIndex={-1} className="conteudo">
        {conselho ? null : (
          <FaixaPagina
            rotaId={rota?.id}
            titulo={
              rota?.id === 'minha-empresa'
                ? saudacaoDoDia(agora, sessao.fuso, sessao.nomeExibicao)
                : titulo
            }
          />
        )}
        {children}
      </main>
    </div>
  );
}
