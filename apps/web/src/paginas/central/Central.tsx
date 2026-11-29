import { useMemo, useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { useMaisPaginas } from '../../api/useMaisPaginas';
import {
  ESTADOS_DECISAO,
  LIMITE_APROVACOES,
  validarPaginaResumos,
  validarResultadoDecisao,
  type EstadoDecisao,
} from '../../api/validadores';
import { CAMINHO_PENDENCIAS, contagemDe, usePendencias } from '../../app/Pendencias';
import { parametroDaRota } from '../../app/rotas';
import { useCaminho } from '../../app/roteador';
import { Botao } from '../../componentes/Botao';
import {
  EstadoCarregando,
  EstadoErro,
  EstadoVazio,
  SemInformacao,
} from '../../componentes/estados';
import { rotuloContagem } from '../../formato/contagem';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { DetalheProposta } from './DetalheProposta';
import { EnvioMensagem } from './EnvioMensagem';
import { elegivelParaLote, ListaPropostas } from './ListaPropostas';
import { NOME_GUARDIAO, nomeDaAcao, ROTULO_DECISAO } from './rotulos';
import { useCoordenacao, useEnvio } from './useEnvio';

type Filtro = EstadoDecisao | 'todas';

/** Filtros vão para o SERVIDOR: total e páginas respeitam o filtro (sem "nenhuma" por cortar a lista). */
const caminhoDoFiltro = (f: Filtro, guardiao: string): string => {
  const q = [
    ...(f === 'todas' ? [] : [`estado=${f}`]),
    ...(guardiao === 'todos' ? [] : [`guardiao=${encodeURIComponent(guardiao)}`]),
  ];
  return q.length ? `/api/aprovacoes?${q.join('&')}` : '/api/aprovacoes';
};

/**
 * Central de Aprovações (03B). Lista agrupada por origem + detalhe da proposta. O filtro
 * "Aguardando decisão" usa o MESMO resultado do contador do menu e do cartão de Minha empresa.
 * Decisão e execução são estados separados; só uma pessoa decide, e o servidor valida tudo.
 */
export function Central() {
  const caminho = useCaminho();
  const idSelecionado = parametroDaRota(caminho);
  const { sessao } = useSessaoAtiva();
  const podeDecidir = pode(sessao, 'aprovacoes:decidir');
  const pendencias = usePendencias();
  const [filtro, setFiltro] = useState<Filtro>('pendente');
  const [guardiao, setGuardiao] = useState('todos');
  // "Aguardando decisão" de todos os guardiões usa o MESMO resultado do contador do menu.
  const usaPendencias = filtro === 'pendente' && guardiao === 'todos';
  const caminhoLista = usaPendencias ? CAMINHO_PENDENCIAS : caminhoDoFiltro(filtro, guardiao);
  const outra = useConsulta(usaPendencias ? null : caminhoLista, validarPaginaResumos);
  const lista = usaPendencias ? pendencias : outra;
  const primeiraPagina = lista.estado.tipo === 'ok' ? lista.estado.dados : null;
  const mais = useMaisPaginas(caminhoLista, primeiraPagina, validarPaginaResumos);
  const [selecionadas, setSelecionadas] = useState<ReadonlySet<string>>(new Set());
  // Assinatura (ids e versões) do lote que a pessoa CONFIRMOU. Se a seleção, a lista ou as versões
  // mudarem, a assinatura atual deixa de coincidir e a confirmação cai (Auditoria 016, A016-04).
  const [confirmadoPara, setConfirmadoPara] = useState<string | null>(null);
  // Uma trava só para o envio individual e o de lote (A016-02).
  const coordenacao = useCoordenacao();
  const envioLote = useEnvio(coordenacao);
  const enviandoLote = coordenacao.ocupado;

  // Seleção só vale para o que ainda é elegível na lista atual (some se a lista mudou).
  const resumos = useMemo(
    () => (primeiraPagina ? [...primeiraPagina.itens, ...mais.itens] : []),
    [primeiraPagina, mais.itens],
  );
  const selecionaveis = useMemo(
    () => new Set(resumos.filter(elegivelParaLote).map((p) => p.id)),
    [resumos],
  );
  const escolhidas = useMemo(
    () => resumos.filter((p) => selecionadas.has(p.id) && selecionaveis.has(p.id)),
    [resumos, selecionadas, selecionaveis],
  );
  const assinatura = useMemo(
    () =>
      escolhidas
        .map((p) => `${p.id}:${p.versao}`)
        .sort()
        .join('|'),
    [escolhidas],
  );
  // A confirmação só vale para EXATAMENTE o lote (ids e versões) que foi confirmado.
  const confirmandoLote = confirmadoPara !== null && confirmadoPara === assinatura;
  const titulos = useMemo(
    () => Object.fromEntries(resumos.map((p) => [p.id, nomeDaAcao(p.tipoAcao)])),
    [resumos],
  );

  const aoMudar = () => {
    // A seleção e a confirmação não sobrevivem a uma atualização: o que estava marcado pode ter
    // mudado de estado ou de versão.
    setSelecionadas(new Set());
    setConfirmadoPara(null);
    pendencias.recarregar();
    outra.recarregar();
  };

  const aprovarLote = async () => {
    // Só envia o que foi confirmado: se a seleção ou as versões mudaram, a confirmação já caiu.
    if (enviandoLote || escolhidas.length === 0 || !confirmandoLote) return;
    const r = await envioLote.enviar(
      '/api/aprovacoes/lote',
      { propostas: escolhidas.map((p) => ({ id: p.id, versao: p.versao })) },
      validarResultadoDecisao,
      (res) =>
        res.status === 'ja_decidida'
          ? 'Este lote já estava aprovado: nada foi duplicado.'
          : `Lote aprovado: ${res.propostas.length} proposta(s). A execução é feita em seguida pelo servidor.`,
    );
    setConfirmadoPara(null);
    if (r.ok) setSelecionadas(new Set());
    if (r.ok || r.recarregar) aoMudar();
  };

  const contagem = contagemDe(pendencias.estado);
  const rotulo = contagem ? rotuloContagem(contagem.contagem) : null;

  return (
    <div className="central-pagina">
      <h1>Central de aprovações</h1>
      <p className="nota">
        Propostas agrupadas pela origem. Os guardiões só propõem: nada é gravado sem a decisão de
        uma pessoa, e o servidor confere tudo.
      </p>
      <div className="central" data-modo={idSelecionado ? 'detalhe' : 'lista'}>
        <div className="central-lista">
          <p className="resumo-central" aria-live="polite">
            Aguardando decisão:{' '}
            <strong>
              {contagem === null ? '…' : (rotulo ?? <SemInformacao motivo="limite da consulta" />)}
            </strong>
          </p>
          <div className="campo">
            <label htmlFor="filtro-central">Mostrar propostas</label>
            <select
              id="filtro-central"
              value={filtro}
              onChange={(e) => {
                setFiltro(e.target.value as Filtro);
                setSelecionadas(new Set());
                setConfirmadoPara(null);
              }}
            >
              <option value="pendente">{ROTULO_DECISAO.pendente}</option>
              {ESTADOS_DECISAO.filter((e) => e !== 'pendente').map((e) => (
                <option key={e} value={e}>
                  {ROTULO_DECISAO[e]}
                </option>
              ))}
              <option value="todas">Todas</option>
            </select>
          </div>
          <div className="campo">
            <label htmlFor="guardiao-central">Mostrar propostas de</label>
            <select
              id="guardiao-central"
              value={guardiao}
              onChange={(e) => {
                setGuardiao(e.target.value);
                setSelecionadas(new Set());
                setConfirmadoPara(null);
              }}
            >
              <option value="todos">Todos os guardiões</option>
              {Object.entries(NOME_GUARDIAO).map(([id, nome]) => (
                <option key={id} value={id}>
                  {nome}
                </option>
              ))}
            </select>
          </div>
          <p>
            <Botao variante="secundario" onClick={aoMudar}>
              Atualizar lista
            </Botao>
          </p>

          {podeDecidir && filtro === 'pendente' && escolhidas.length > 0 ? (
            <div className="barra-lote" role="region" aria-label="Aprovação em lote">
              <p>
                <strong>{escolhidas.length}</strong> selecionada(s) para aprovação em lote.
              </p>
              {confirmandoLote ? (
                <div className="confirmacao" role="group" aria-label="Confirmar aprovação em lote">
                  <p>
                    Aprovar estas propostas juntas? O servidor confere versões e dependências e
                    recusa o lote inteiro se algo não servir.
                  </p>
                  <ul className="lista-simples">
                    {escolhidas.map((p) => (
                      <li key={p.id}>{nomeDaAcao(p.tipoAcao)}</li>
                    ))}
                  </ul>
                  <div className="linha-botoes">
                    <Botao disabled={enviandoLote} onClick={() => void aprovarLote()}>
                      {enviandoLote ? 'Enviando…' : 'Confirmar aprovação em lote'}
                    </Botao>
                    <Botao
                      variante="secundario"
                      disabled={enviandoLote}
                      onClick={() => setConfirmadoPara(null)}
                    >
                      Cancelar
                    </Botao>
                  </div>
                </div>
              ) : (
                <div className="linha-botoes">
                  <Botao disabled={enviandoLote} onClick={() => setConfirmadoPara(assinatura)}>
                    Aprovar selecionadas em lote
                  </Botao>
                  <Botao
                    variante="secundario"
                    onClick={() => {
                      setSelecionadas(new Set());
                      setConfirmadoPara(null);
                    }}
                  >
                    Limpar seleção
                  </Botao>
                </div>
              )}
            </div>
          ) : null}
          <EnvioMensagem estado={envioLote.estado} aoVerificar={aoMudar} titulosPorId={titulos} />

          {lista.estado.tipo === 'erro' ? (
            <EstadoErro erro={lista.estado.erro} aoTentarDeNovo={lista.recarregar} />
          ) : lista.estado.tipo !== 'ok' ? (
            <EstadoCarregando rotulo="Carregando propostas" />
          ) : resumos.length === 0 ? (
            <EstadoVazio>
              {guardiao !== 'todos'
                ? `Nenhuma proposta ${filtro === 'todas' ? '' : filtro === 'pendente' ? 'aguardando decisão ' : `com o estado "${ROTULO_DECISAO[filtro]}" `}de ${NOME_GUARDIAO[guardiao] ?? guardiao}.`
                : filtro === 'pendente'
                  ? 'Nenhuma proposta aguardando decisão.'
                  : filtro === 'todas'
                    ? 'Nenhuma proposta registrada.'
                    : `Nenhuma proposta com o estado "${ROTULO_DECISAO[filtro]}".`}
            </EstadoVazio>
          ) : (
            <>
              {primeiraPagina?.total !== null && primeiraPagina?.total !== undefined ? (
                <p className="nota" aria-live="polite">
                  Mostrando {resumos.length} de {primeiraPagina.total} proposta(s).
                </p>
              ) : resumos.length >= LIMITE_APROVACOES ? (
                <p className="nota">
                  A consulta devolve no máximo {LIMITE_APROVACOES} propostas: pode haver mais além
                  das mostradas.
                </p>
              ) : null}
              <ListaPropostas
                propostas={resumos}
                selecionadoId={idSelecionado}
                loteAtivo={podeDecidir && filtro === 'pendente'}
                selecionadas={selecionadas}
                aoAlternar={(id) => {
                  setConfirmadoPara(null);
                  setSelecionadas((atual) => {
                    const novo = new Set(atual);
                    if (novo.has(id)) novo.delete(id);
                    else novo.add(id);
                    return novo;
                  });
                }}
                aoSelecionarGrupo={(ids) => {
                  setConfirmadoPara(null);
                  setSelecionadas((atual) => new Set([...atual, ...ids]));
                }}
                desabilitado={enviandoLote}
              />
              {mais.erro ? (
                <p className="campo-erro" role="alert">
                  Não foi possível carregar mais propostas. Tente de novo.
                </p>
              ) : null}
              {mais.temMais ? (
                <p>
                  <Botao
                    variante="secundario"
                    disabled={mais.carregando}
                    onClick={() => mais.carregarMais()}
                  >
                    {mais.carregando ? 'Carregando…' : 'Carregar mais propostas'}
                  </Botao>
                </p>
              ) : null}
            </>
          )}
        </div>
        {idSelecionado ? (
          <div className="central-detalhe">
            <DetalheProposta
              key={idSelecionado}
              id={idSelecionado}
              aoMudar={aoMudar}
              coordenacao={coordenacao}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
