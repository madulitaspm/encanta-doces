import { useEffect, useState, type FormEvent } from 'react';
import { ErroApi } from '../../api/erros';
import { useConsulta } from '../../api/useConsulta';
import type { Validador } from '../../api/cliente';
import { inteiro, inteiroOuNulo, lista, obj, texto, textoOuNulo } from '../../api/validadores';
import { validarProducoes, type Producao } from '../../api/validadores03c';
import { Link } from '../../app/roteador';
import { Botao } from '../../componentes/Botao';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { formatarDuracao as duracao, tempoExibido } from '../../formato/duracao';
import {
  formatarMilesimos,
  inteiroDeTexto,
  milesimosDeTexto,
  milesimosParaCampo,
} from '../../formato/quantidade';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { useNomes } from '../comum/useNomes';
import { formatarData, formatarInstante } from '../minha-empresa/periodo';

/**
 * Execução da produção (Operação): temporizador, pausa, checklists, rendimento real e histórico.
 * Tudo vem do servidor (tempo, itens da receita, estado); esta tela não calcula custo nem mexe no
 * estoque. A baixa do estoque continua sendo a proposta "produção realizada", aprovada na Central.
 */
interface Item {
  tipo: 'ingrediente' | 'preparo';
  ordem: number;
  rotulo: string;
  dimensao: string | null;
  prevista: number | null;
  confirmado: boolean;
  usada: number | null;
}
interface Execucao {
  id: string;
  producaoId: string;
  estado: 'em_andamento' | 'pausada' | 'finalizada' | 'cancelada';
  iniciadaEm: number;
  fimEm: number | null;
  ativoMs: number;
  pausadoMs: number;
  previstas: number | null;
  reais: number | null;
  perdas: number | null;
  observacoes: string | null;
  itens: Item[];
}

const ESTADOS = ['em_andamento', 'pausada', 'finalizada', 'cancelada'] as const;
const ROTULO: Record<Execucao['estado'], string> = {
  em_andamento: 'Em andamento',
  pausada: 'Pausada',
  finalizada: 'Finalizada',
  cancelada: 'Cancelada',
};
const UNIDADE: Record<string, string> = { massa: 'g', volume: 'mL', unidade: 'un' };

const validarItem = (b: unknown): Item => {
  const x = obj(b);
  const tipo = texto(x.tipo);
  if (tipo !== 'ingrediente' && tipo !== 'preparo') throw new ErroApi('resposta-invalida');
  return {
    tipo,
    ordem: inteiro(x.ordem),
    rotulo: texto(x.rotulo),
    dimensao: textoOuNulo(x.dimensao ?? null),
    prevista: inteiroOuNulo(x.quantidade_prevista_milesimos ?? null),
    confirmado: inteiro(x.confirmado) === 1,
    usada: inteiroOuNulo(x.quantidade_usada_milesimos ?? null),
  };
};
export const validarExecucao: Validador<Execucao> = (b) => {
  const x = obj(b);
  const estado = texto(x.estado);
  if (!(ESTADOS as readonly string[]).includes(estado)) throw new ErroApi('resposta-invalida');
  return {
    id: texto(x.id),
    producaoId: texto(x.producao_id),
    estado: estado as Execucao['estado'],
    iniciadaEm: inteiro(x.iniciada_em),
    fimEm: inteiroOuNulo(x.fim_em ?? null),
    ativoMs: inteiro(x.tempo_ativo_ms),
    pausadoMs: inteiro(x.tempo_pausado_ms),
    previstas: inteiroOuNulo(x.unidades_previstas ?? null),
    reais: inteiroOuNulo(x.unidades_reais ?? null),
    perdas: inteiroOuNulo(x.perdas_unidades ?? null),
    observacoes: textoOuNulo(x.observacoes ?? null),
    itens: Array.isArray(x.itens) ? lista(x.itens).map(validarItem) : [],
  };
};
const validarHistorico: Validador<Execucao[]> = (b) => lista(obj(b).execucoes).map(validarExecucao);

/** Relógio de exibição: parte do tempo medido pelo servidor e só avança enquanto está em andamento. */
function Cronometro({ e, recebidoEm }: { e: Execucao; recebidoEm: number }) {
  const [agora, setAgora] = useState(() => Date.now());
  const aberta = e.estado === 'em_andamento' || e.estado === 'pausada';
  useEffect(() => {
    if (!aberta) return;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [aberta]);
  return (
    <p className="execucao-tempos" role="timer" aria-label="Tempo da produção">
      <span>
        Ativo{' '}
        <strong>
          {duracao(tempoExibido(e.ativoMs, e.estado === 'em_andamento', recebidoEm, agora))}
        </strong>
      </span>{' '}
      <span>
        Em pausa{' '}
        <strong>
          {duracao(tempoExibido(e.pausadoMs, e.estado === 'pausada', recebidoEm, agora))}
        </strong>
      </span>
    </p>
  );
}

function Painel({
  inicial,
  aoAtualizar,
}: {
  inicial: Execucao;
  aoAtualizar: (e: Execucao) => void;
}) {
  const { sessao, cliente } = useSessaoAtiva();
  const [e, setE] = useState(inicial);
  const [recebidoEm, setRecebidoEm] = useState(() => Date.now());
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [final, setFinal] = useState({ reais: '', perdas: '', obs: '' });
  const pode_ = pode(sessao, 'entradas:criar');
  const aberta = e.estado === 'em_andamento' || e.estado === 'pausada';

  async function chamar(sufixo: string, corpo: unknown) {
    if (ocupado) return;
    setOcupado(true);
    setErro(null);
    try {
      const novo = await cliente.enviar(
        `/api/producao/execucoes/${encodeURIComponent(e.id)}${sufixo}`,
        corpo,
        validarExecucao,
      );
      setE(novo);
      setRecebidoEm(Date.now());
      aoAtualizar(novo);
    } catch (x) {
      setErro(
        x instanceof ErroApi && x.codigo === 'EXECUCAO_ENCERRADA'
          ? 'Esta execução já foi encerrada.'
          : x instanceof ErroApi && x.codigo === 'ESTOQUE_INSUFICIENTE'
            ? 'Não há saldo disponível deste ingrediente: o que sobra já está comprometido com outra produção ou em lote que não pode ser usado. Nada foi alterado.'
            : 'Não foi possível registrar agora. Nada foi alterado; tente de novo.',
      );
    } finally {
      setOcupado(false);
    }
  }

  const marcar = (i: Item, marcado: boolean, usada?: number) =>
    chamar(`/itens/${i.tipo}/${i.ordem}`, {
      marcado,
      ...(usada !== undefined ? { quantidade_usada_milesimos: usada } : {}),
    });

  function finalizar(ev: FormEvent) {
    ev.preventDefault();
    const reais = inteiroDeTexto(final.reais);
    const perdas = final.perdas.trim() === '' ? undefined : inteiroDeTexto(final.perdas);
    if (reais === null || perdas === null)
      return setErro('Informe o rendimento real e as perdas em unidades inteiras.');
    void chamar('/finalizar', {
      unidades_reais: reais,
      ...(perdas !== undefined ? { perdas_unidades: perdas } : {}),
      ...(final.obs.trim() ? { observacoes: final.obs.trim() } : {}),
    });
  }

  const ingredientes = e.itens.filter((i) => i.tipo === 'ingrediente');
  const etapas = e.itens.filter((i) => i.tipo === 'preparo');
  return (
    <Secao titulo={`Execução da produção (${ROTULO[e.estado].toLowerCase()})`}>
      <p>
        <Etiqueta tom={e.estado === 'finalizada' ? 'sucesso' : 'neutro'}>
          {ROTULO[e.estado]}
        </Etiqueta>
      </p>
      <Cronometro e={e} recebidoEm={recebidoEm} />
      {aberta && pode_ ? (
        <p className="execucao-acoes">
          {e.estado === 'em_andamento' ? (
            <Botao onClick={() => chamar('/pausar', {})}>Pausar</Botao>
          ) : (
            <Botao onClick={() => chamar('/retomar', {})}>Retomar</Botao>
          )}{' '}
          <Botao variante="secundario" onClick={() => chamar('/cancelar', {})}>
            Cancelar execução
          </Botao>
        </p>
      ) : null}
      {erro ? <p role="alert">{erro}</p> : null}
      <h3>Ingredientes</h3>
      {ingredientes.length === 0 ? (
        <EstadoVazio>A receita não tem ingredientes cadastrados.</EstadoVazio>
      ) : (
        <ul className="lista-simples execucao-checklist" aria-label="Checklist de ingredientes">
          {ingredientes.map((i) => {
            const un = UNIDADE[i.dimensao ?? ''] ?? '';
            return (
              <li key={i.ordem}>
                <label>
                  <input
                    type="checkbox"
                    checked={i.confirmado}
                    disabled={!aberta || !pode_ || ocupado}
                    onChange={(ev) => void marcar(i, ev.target.checked)}
                  />{' '}
                  {i.rotulo} — previsto {formatarMilesimos(i.prevista, un)}
                </label>
                {i.confirmado && aberta && pode_ ? (
                  <label>
                    {' '}
                    Usado ({un}){' '}
                    <input
                      type="number"
                      min={0}
                      step="any"
                      defaultValue={milesimosParaCampo(i.usada ?? 0)}
                      aria-label={`Quantidade realmente usada de ${i.rotulo}`}
                      onBlur={(ev) => {
                        const v = milesimosDeTexto(ev.target.value);
                        if (v !== null && v !== i.usada) void marcar(i, true, v);
                      }}
                    />
                  </label>
                ) : i.confirmado ? (
                  <span> usado {formatarMilesimos(i.usada, un)}</span>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <h3>Modo de preparo</h3>
      {etapas.length === 0 ? (
        <EstadoVazio>A receita não tem modo de preparo cadastrado.</EstadoVazio>
      ) : (
        <ol className="execucao-checklist" aria-label="Checklist do modo de preparo">
          {etapas.map((i) => (
            <li key={i.ordem}>
              <label>
                <input
                  type="checkbox"
                  checked={i.confirmado}
                  disabled={!aberta || !pode_ || ocupado}
                  onChange={(ev) => void marcar(i, ev.target.checked)}
                />{' '}
                {i.rotulo}
              </label>
            </li>
          ))}
        </ol>
      )}
      {aberta && pode_ ? (
        <form onSubmit={finalizar} aria-label="Finalizar a produção" className="execucao-final">
          <h3>Conferência final</h3>
          <div className="campo">
            <label htmlFor="exec-reais">Rendimento real (unidades)</label>
            <input
              id="exec-reais"
              inputMode="numeric"
              value={final.reais}
              onChange={(ev) => setFinal({ ...final, reais: ev.target.value })}
            />
          </div>
          <div className="campo">
            <label htmlFor="exec-perdas">Perdas (unidades, se houver)</label>
            <input
              id="exec-perdas"
              inputMode="numeric"
              value={final.perdas}
              onChange={(ev) => setFinal({ ...final, perdas: ev.target.value })}
            />
          </div>
          <div className="campo">
            <label htmlFor="exec-obs">Observações</label>
            <textarea
              id="exec-obs"
              rows={2}
              value={final.obs}
              onChange={(ev) => setFinal({ ...final, obs: ev.target.value })}
            />
          </div>
          <Botao type="submit">Finalizar produção</Botao>
        </form>
      ) : null}
      {e.estado === 'finalizada' ? (
        <>
          <p>
            Rendimento real: <strong>{e.reais ?? '—'} un</strong>
            {e.perdas ? ` · perdas ${e.perdas} un` : ''}
            {e.previstas ? ` · previsto ${e.previstas} un` : ''}.
          </p>
          <p className="nota">
            Esta conferência não mexe no estoque. Para dar baixa nos ingredientes e gerar o lote do
            produto, registre a produção realizada: a Central de aprovações confere lote e validade
            e grava uma única vez.
          </p>
          <p>
            <Link para={`/informar?form=producao_realizada&alvo=${e.producaoId}`}>
              Registrar a produção realizada
            </Link>
          </p>
        </>
      ) : null}
    </Secao>
  );
}

export function Execucoes() {
  const { sessao, cliente } = useSessaoAtiva();
  const fuso = sessao.fuso;
  const nomes = useNomes();
  const prods = useConsulta('/api/producoes', validarProducoes);
  const hist = useConsulta('/api/producao/execucoes', validarHistorico);
  const [aviso, setAviso] = useState<string | null>(null);
  const [iniciando, setIniciando] = useState(false);
  const [aberta, setAberta] = useState<Execucao | null>(null);
  const pode_ = pode(sessao, 'entradas:criar');

  // Execução aberta mais recente (a lista vem do servidor; o painel busca o detalhe completo).
  const aberta0 =
    hist.estado.tipo === 'ok'
      ? hist.estado.dados.find((x) => x.estado === 'em_andamento' || x.estado === 'pausada')
      : undefined;
  const idAberta = aberta?.id ?? aberta0?.id ?? null;
  const detalhe = useConsulta(
    idAberta ? `/api/producao/execucoes/${encodeURIComponent(idAberta)}` : null,
    validarExecucao,
  );

  async function iniciar(p: Producao) {
    if (iniciando) return;
    setIniciando(true);
    setAviso(null);
    try {
      const e = await cliente.enviar(
        '/api/producao/execucoes',
        { producao_id: p.id },
        validarExecucao,
      );
      setAberta(e);
      hist.recarregar();
    } catch (x) {
      setAviso(
        x instanceof ErroApi && x.codigo === 'EXECUCAO_JA_ABERTA'
          ? 'Esta produção já está em execução.'
          : 'Não foi possível iniciar agora. Nada foi alterado.',
      );
    } finally {
      setIniciando(false);
    }
  }

  const painel = aberta ?? (detalhe.estado.tipo === 'ok' ? detalhe.estado.dados : null);
  return (
    <>
      <h2>Produção em execução</h2>
      {aviso ? <p role="alert">{aviso}</p> : null}
      {painel ? (
        <Painel key={painel.id} inicial={painel} aoAtualizar={() => hist.recarregar()} />
      ) : (
        <Carga estado={prods.estado} recarregar={prods.recarregar} rotulo="Carregando produções">
          {(l) => {
            const planejadas = l.filter((p) => p.estado === 'planejada');
            return planejadas.length === 0 ? (
              <EstadoVazio>
                Nenhuma produção planejada. Planeje uma produção (Registrar na produção) para
                iniciar a execução com temporizador e checklists.
              </EstadoVazio>
            ) : (
              <Tabela<Producao>
                legenda="Produções planejadas"
                linhas={planejadas}
                chave={(p) => p.id}
                colunas={[
                  { id: 'p', titulo: 'Produto', celula: (p) => nomes.nomeProduto(p.produtoId) },
                  {
                    id: 'd',
                    titulo: 'Data',
                    celula: (p) => (p.dataPlanejada ? formatarData(p.dataPlanejada) : '—'),
                  },
                  {
                    id: 'u',
                    titulo: 'Unidades',
                    numerica: true,
                    celula: (p) => (p.unidadesPlanejadas === null ? '—' : p.unidadesPlanejadas),
                  },
                  {
                    id: 'a',
                    titulo: 'Ação',
                    celula: (p) =>
                      pode_ ? (
                        <Botao variante="secundario" onClick={() => void iniciar(p)}>
                          Iniciar execução
                        </Botao>
                      ) : (
                        '—'
                      ),
                  },
                ]}
              />
            );
          }}
        </Carga>
      )}
      <Secao titulo="Histórico de execuções">
        <Carga estado={hist.estado} recarregar={hist.recarregar} rotulo="Carregando o histórico">
          {(l) =>
            l.length === 0 ? (
              <EstadoVazio>Nenhuma execução ainda.</EstadoVazio>
            ) : (
              <Tabela<Execucao>
                legenda="Execuções da produção"
                linhas={l}
                chave={(x) => x.id}
                colunas={[
                  {
                    id: 'i',
                    titulo: 'Início',
                    celula: (x) => formatarInstante(x.iniciadaEm, fuso),
                  },
                  { id: 's', titulo: 'Situação', celula: (x) => ROTULO[x.estado] },
                  {
                    id: 'a',
                    titulo: 'Tempo ativo',
                    numerica: true,
                    celula: (x) => duracao(x.ativoMs),
                  },
                  {
                    id: 'p',
                    titulo: 'Pausa',
                    numerica: true,
                    celula: (x) => duracao(x.pausadoMs),
                  },
                  {
                    id: 'r',
                    titulo: 'Rendimento real',
                    numerica: true,
                    celula: (x) => (x.reais === null ? '—' : `${x.reais} un`),
                  },
                  {
                    id: 'o',
                    titulo: 'Observações',
                    celula: (x) => x.observacoes ?? '—',
                  },
                ]}
              />
            )
          }
        </Carga>
      </Secao>
    </>
  );
}
