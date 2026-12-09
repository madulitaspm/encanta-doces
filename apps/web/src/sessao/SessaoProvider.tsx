import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { criarCliente, type ClienteApi } from '../api/cliente';
import { ErroApi } from '../api/erros';
import { validarSessao } from '../api/validadores';
import { cabecalhosDev } from '../dev/identidadeDev';
import type { Sessao } from './permissoes';

/**
 * Sessão do front-end (03A-5, parcela de C9 da fundação).
 *
 *  - PADRÃO NEGAR: enquanto `/api/sessao` não responde com sucesso, nada além de telas neutras
 *    (identificando, sem sessão, erro) é desenhado; nenhuma consulta restrita é disparada.
 *  - ISOLAMENTO NA TROCA: trocar de identidade incrementa a `geracao`, cancela toda requisição em
 *    andamento (AbortController), descarta o cliente e DESMONTA toda a árvore autenticada. Todo
 *    dado, cache em memória e rascunho vive em componentes dessa árvore, então nada da sessão
 *    anterior sobrevive na memória nem no DOM. Respostas tardias são ignoradas.
 *  - Nenhum dado da API vai para localStorage, sessionStorage, IndexedDB ou service worker.
 */
export type EstadoSessao =
  | { tipo: 'identificando' }
  | { tipo: 'sem-sessao' }
  | { tipo: 'erro'; erro: ErroApi }
  | { tipo: 'ativa'; sessao: Sessao; cliente: ClienteApi };

interface Controle {
  estado: EstadoSessao;
  geracao: number;
  /** Só no build de desenvolvimento. Em produção é sempre null. */
  usuarioDev: string | null;
  /** true só no build de desenvolvimento (e se o chamador não o desligou). */
  desenvolvimento: boolean;
  trocarUsuarioDev: (usuario: string | null) => void;
  tentarDeNovo: () => void;
  /** Atualiza só o nome de exibição já salvo no servidor, sem reiniciar a sessão. */
  atualizarNome: (nome: string | null) => void;
}

const ControleContexto = createContext<Controle | null>(null);
const AtivaContexto = createContext<{ sessao: Sessao; cliente: ClienteApi } | null>(null);

export const useControleSessao = (): Controle => {
  const c = useContext(ControleContexto);
  if (!c) throw new Error('SessaoProvider ausente');
  return c;
};

/** Só pode ser usado DENTRO do portão (árvore autenticada). */
export const useSessaoAtiva = (): { sessao: Sessao; cliente: ClienteApi } => {
  const c = useContext(AtivaContexto);
  if (!c) throw new Error('Uso fora de uma sessão ativa');
  return c;
};

/** Fuso cadastrado da empresa (vem do servidor, em `/api/sessao`). */
export const useFuso = (): string => useSessaoAtiva().sessao.fuso;

interface Props {
  children: ReactNode;
  fetchImpl?: typeof fetch;
  /** Testes podem simular o build de produção (false). Nunca liga o modo DEV fora do bundler DEV. */
  desenvolvimento?: boolean;
}

export function SessaoProvider({ children, fetchImpl, desenvolvimento: solicitado = true }: Props) {
  // `import.meta.env.DEV` é trocado por `false` no build de produção: tudo o que depende de `dev`
  // (cabeçalho DEV, seletor de perfil) desaparece do pacote, mesmo que alguém peça o contrário.
  const desenvolvimento = import.meta.env.DEV && solicitado;
  const [usuarioDev, setUsuarioDev] = useState<string | null>(null);
  const [geracao, setGeracao] = useState(0);
  const [resultado, setResultado] = useState<EstadoSessao>({ tipo: 'identificando' });

  const semIdentidade = desenvolvimento && usuarioDev === null;

  useEffect(() => {
    if (semIdentidade) return;
    const controlador = new AbortController();
    const cliente = criarCliente({
      sinal: controlador.signal,
      ...(desenvolvimento && usuarioDev !== null
        ? { cabecalhos: () => cabecalhosDev(usuarioDev) }
        : {}),
      ...(fetchImpl ? { fetchImpl } : {}),
    });
    let vivo = true;
    cliente
      .obter('/api/sessao', validarSessao)
      .then((sessao) => {
        if (vivo) setResultado({ tipo: 'ativa', sessao, cliente });
      })
      .catch((e: unknown) => {
        if (!vivo) return;
        const erro = e instanceof ErroApi ? e : new ErroApi('rede');
        setResultado(
          erro.tipo === 'nao-autenticado' ? { tipo: 'sem-sessao' } : { tipo: 'erro', erro },
        );
      });
    return () => {
      vivo = false;
      controlador.abort();
    };
  }, [geracao, usuarioDev, semIdentidade, desenvolvimento, fetchImpl]);

  // Qualquer mudança de identidade zera tudo no mesmo passo (antes de qualquer nova busca).
  const reiniciar = useCallback(() => {
    setResultado({ tipo: 'identificando' });
    setGeracao((g) => g + 1);
  }, []);

  const atualizarNome = useCallback((nome: string | null) => {
    setResultado((r) =>
      r.tipo === 'ativa' ? { ...r, sessao: { ...r.sessao, nomeExibicao: nome } } : r,
    );
  }, []);

  const trocarUsuarioDev = useCallback(
    (usuario: string | null) => {
      if (!desenvolvimento) return; // em produção a identidade não é escolhida pela interface
      setUsuarioDev(usuario);
      reiniciar();
    },
    [desenvolvimento, reiniciar],
  );

  const controle = useMemo<Controle>(
    () => ({
      estado: semIdentidade ? { tipo: 'sem-sessao' } : resultado,
      geracao,
      usuarioDev,
      desenvolvimento,
      trocarUsuarioDev,
      tentarDeNovo: reiniciar,
      atualizarNome,
    }),
    [
      semIdentidade,
      resultado,
      geracao,
      usuarioDev,
      desenvolvimento,
      trocarUsuarioDev,
      reiniciar,
      atualizarNome,
    ],
  );

  return <ControleContexto.Provider value={controle}>{children}</ControleContexto.Provider>;
}

/**
 * Portão: só renderiza `children` com sessão ativa. Cada geração monta uma árvore nova
 * (`key`), de modo que nada do estado anterior é reaproveitado.
 */
export function PortaoSessao({
  children,
  identificando,
  semSessao,
  erro,
}: {
  children: ReactNode;
  identificando: ReactNode;
  semSessao: ReactNode;
  erro: (e: ErroApi, tentarDeNovo: () => void) => ReactNode;
}) {
  const c = useControleSessao();
  const e = c.estado;
  if (e.tipo === 'identificando') return <>{identificando}</>;
  if (e.tipo === 'sem-sessao') return <>{semSessao}</>;
  if (e.tipo === 'erro') return <>{erro(e.erro, c.tentarDeNovo)}</>;
  return (
    <Fragment key={c.geracao}>
      <AtivaContexto.Provider value={{ sessao: e.sessao, cliente: e.cliente }}>
        {children}
      </AtivaContexto.Provider>
    </Fragment>
  );
}
