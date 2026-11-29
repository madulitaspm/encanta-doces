import { useMemo, useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import {
  ESTADOS_DECISAO,
  LIMITE_APROVACOES,
  validarResultadoDecisao,
  validarResumos,
  type EstadoDecisao,
} from '../../api/validadores';
import { contagemDe, usePendencias } from '../../app/Pendencias';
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
import { nomeDaAcao, ROTULO_DECISAO } from './rotulos';
import { useCoordenacao, useEnvio } from './useEnvio';

type Filtro = EstadoDecisao | 'todas';

const caminhoDoFiltro = (f: Filtro): string =>
  f === 'todas' ? '/api/aprovacoes' : `/api/aprovacoes?estado=${f}`;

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
  const outra = useConsulta(filtro === 'pendente' ? null : caminhoDoFiltro(filtro), validarResumos);
  const lista = filtro === 'pendente' ? pendencias : outra;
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
    () => (lista.estado.tipo === 'ok' ? lista.estado.dados : []),
    [lista.estado],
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
              {filtro === 'pendente'
                ? 'Nenhuma proposta aguardando decisão.'
                : filtro === 'todas'
                  ? 'Nenhuma proposta registrada.'
                  : `Nenhuma proposta com o estado "${ROTULO_DECISAO[filtro]}".`}
            </EstadoVazio>
          ) : (
            <>
              {resumos.length >= LIMITE_APROVACOES ? (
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
