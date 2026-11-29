import { useEffect, useId, useRef, useState } from 'react';
import {
  validarResultadoDecisao,
  validarRetomada,
  type Efeito,
  type PropostaCompleta,
} from '../../api/validadores';
import { Botao } from '../../componentes/Botao';
import { Etiqueta } from '../../componentes/Etiqueta';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { ACOES_POR_ESTADO, ROTULO_ACAO, type AcaoDecisao } from './rotulos';
import type { useEnvio } from './useEnvio';

type Pendente = AcaoDecisao | 'retomar_execucao';

const TEXTO_CONFIRMACAO: Readonly<Record<Pendente, string>> = {
  aprovar: 'Aprovar esta proposta? Depois da aprovação, o servidor executa os efeitos.',
  manter_preco: 'Aprovar mantendo o preço atual? Os demais efeitos compatíveis serão aprovados.',
  rejeitar: 'Rejeitar esta proposta? Propostas que dependem dela serão invalidadas pelo servidor.',
  adiar: 'Adiar a decisão? A proposta fica guardada e pode voltar a aguardar decisão depois.',
  revisar: 'Pôr em revisão? Nada é executado enquanto ela estiver em revisão.',
  retomar: 'Voltar esta proposta ao estado "aguardando decisão"?',
  retomar_execucao:
    'Retomar a execução? O servidor continua de onde parou e nunca repete um efeito já concluído.',
};

const VERBO_OK: Readonly<Record<AcaoDecisao, string>> = {
  aprovar: 'Aprovada.',
  manter_preco: 'Aprovada mantendo o preço atual.',
  rejeitar: 'Rejeitada.',
  adiar: 'Adiada.',
  revisar: 'Posta em revisão.',
  retomar: 'Voltou a aguardar decisão.',
};

/**
 * Ações de decisão da proposta. SOMENTE uma pessoa com `aprovacoes:decidir` as vê; guardiões não
 * têm caminho algum para decidir. Toda ação pede CONFIRMAÇÃO explícita. A decisão carrega a
 * `versao` lida na tela: se a proposta mudou, o servidor recusa (VERSAO_OBSOLETA) e a tela
 * recarrega. O servidor é a autoridade — a interface só decide o que mostrar.
 */
export function AcoesProposta({
  proposta,
  efeitos,
  envio,
  aoRegistrar,
  ocupado,
  dependencias,
  aoTentarDependencias,
}: {
  proposta: PropostaCompleta;
  efeitos: readonly Efeito[];
  envio: ReturnType<typeof useEnvio>;
  aoRegistrar: () => void;
  /** Qualquer envio em andamento na tela (individual OU lote). */
  ocupado: boolean;
  /** Estado das dependências da proposta (grupo): sem elas, não se decide. */
  dependencias: 'ok' | 'carregando' | 'erro';
  aoTentarDependencias: () => void;
}) {
  const { sessao } = useSessaoAtiva();
  const [pendente, setPendente] = useState<Pendente | null>(null);
  const [motivo, setMotivo] = useState('');
  const idMotivo = useId();
  const painel = useRef<HTMLDivElement>(null);
  const enviando = envio.estado.tipo === 'enviando' || ocupado;
  const semDependencias = dependencias !== 'ok';

  useEffect(() => {
    if (pendente) painel.current?.focus();
  }, [pendente]);

  if (!pode(sessao, 'aprovacoes:decidir'))
    return <p className="nota">Seu perfil pode ler a Central, mas não decidir.</p>;

  const acoes: AcaoDecisao[] = [...ACOES_POR_ESTADO[proposta.estadoDecisao]];
  if (
    proposta.estadoDecisao === 'pendente' &&
    efeitos.some((e) => e.excluivel && e.estado === 'pendente')
  )
    acoes.splice(1, 0, 'manter_preco');
  const podeRetomarExecucao =
    proposta.estadoDecisao === 'aprovada' &&
    (proposta.estadoExecucao === 'falhou' || proposta.estadoExecucao === 'parcial');

  const bloqueioDaAcao = (a: AcaoDecisao): string | null => {
    if (semDependencias) return null; // o aviso geral explica
    if (a !== 'aprovar' && a !== 'manter_preco') return null;
    if (proposta.nivel === 'sensivel') return 'Ação sensível: ainda não habilitada.';
    if (proposta.bloqueios.length > 0) return 'Há bloqueios pendentes (veja acima).';
    return null;
  };

  if (acoes.length === 0 && !podeRetomarExecucao)
    return (
      <div>
        <p className="nota">
          Nenhuma decisão é possível nesta proposta (
          {proposta.estadoDecisao === 'aprovada'
            ? 'já aprovada; a execução é acompanhada pelo estado de execução'
            : 'estado final'}
          ).
        </p>
      </div>
    );

  const abrirConfirmacao = (a: Pendente) => {
    setMotivo(''); // nunca herda o texto de uma confirmação anterior
    setPendente(a);
  };
  const cancelar = () => {
    setPendente(null);
    setMotivo('');
  };
  const motivoObrigatorio = pendente === 'rejeitar';
  const faltaMotivo = motivoObrigatorio && motivo.trim() === '';

  const confirmar = async () => {
    if (!pendente || enviando || semDependencias) return;
    const texto = motivo.trim();
    if (pendente === 'rejeitar' && texto === '') return; // motivo obrigatório ao rejeitar
    let r;
    if (pendente === 'retomar_execucao') {
      r = await envio.enviar(
        `/api/aprovacoes/propostas/${proposta.id}/execucao/retomar`,
        {},
        validarRetomada,
        () => 'Retomada da execução solicitada. Acompanhe o estado de execução.',
      );
    } else {
      const acao = pendente;
      r = await envio.enviar(
        `/api/aprovacoes/propostas/${proposta.id}/decisao`,
        { acao, versao: proposta.versao, ...(texto ? { motivo: texto } : {}) },
        validarResultadoDecisao,
        (res) =>
          res.status === 'ja_decidida'
            ? 'Esta decisão já estava registrada: nada foi duplicado.'
            : `Decisão registrada: ${VERBO_OK[acao]}${
                acao === 'aprovar' || acao === 'manter_preco'
                  ? ' A execução é feita em seguida pelo servidor; acompanhe o estado de execução.'
                  : ''
              }`,
      );
    }
    setPendente(null);
    setMotivo('');
    if (r.ok || r.recarregar) aoRegistrar();
  };

  return (
    <div className="acoes">
      {proposta.individual ? (
        <p>
          <Etiqueta tom="atencao">Decisão individual obrigatória</Etiqueta>{' '}
          <span className="nota">Esta proposta nunca entra em aprovação em lote.</span>
        </p>
      ) : null}
      {semDependencias ? (
        <div className="estado estado-sem-permissao" role="status">
          {dependencias === 'erro' ? (
            <>
              <p>
                As dependências desta proposta estão indisponíveis, então nenhuma decisão é possível
                agora: a aprovação precisa conhecer o que depende do quê.
              </p>
              <Botao variante="secundario" onClick={aoTentarDependencias}>
                Carregar dependências de novo
              </Botao>
            </>
          ) : (
            <p>
              Carregando as dependências desta proposta. Nenhuma decisão é possível até elas
              chegarem.
            </p>
          )}
        </div>
      ) : null}
      {pendente === null ? (
        <div className="linha-botoes">
          {acoes.map((a) => {
            const motivoBloqueio = bloqueioDaAcao(a);
            return (
              <div key={a} className="acao-item">
                <Botao
                  variante={a === 'aprovar' ? 'primario' : 'secundario'}
                  disabled={enviando || semDependencias || motivoBloqueio !== null}
                  onClick={() => abrirConfirmacao(a)}
                >
                  {ROTULO_ACAO[a]}
                </Botao>
                {motivoBloqueio ? <p className="nota">{motivoBloqueio}</p> : null}
              </div>
            );
          })}
          {podeRetomarExecucao ? (
            <Botao
              variante="secundario"
              disabled={enviando || semDependencias}
              onClick={() => abrirConfirmacao('retomar_execucao')}
            >
              Retomar execução
            </Botao>
          ) : null}
          <div className="acao-item">
            <Botao variante="secundario" disabled title="Correção de entrada ainda não disponível">
              Corrigir (indisponível)
            </Botao>
            <p className="nota">
              Correção exige um formulário por tipo de proposta, ainda sem decisão de desenho.
            </p>
          </div>
        </div>
      ) : (
        <div className="confirmacao" role="group" aria-labelledby={`${idMotivo}-t`}>
          <div ref={painel} tabIndex={-1}>
            <h4 id={`${idMotivo}-t`}>
              Confirmar:{' '}
              {pendente === 'retomar_execucao' ? 'Retomar execução' : ROTULO_ACAO[pendente]}
            </h4>
            <p>{TEXTO_CONFIRMACAO[pendente]}</p>
          </div>
          {pendente !== 'retomar_execucao' ? (
            <div className="campo">
              <label htmlFor={idMotivo}>
                Motivo ({motivoObrigatorio ? 'obrigatório' : 'opcional'})
              </label>
              <textarea
                id={idMotivo}
                rows={2}
                maxLength={1000}
                required={motivoObrigatorio}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              />
              {motivoObrigatorio ? (
                <p className="campo-ajuda">
                  Exigido pela tela. O servidor ainda aceita rejeitar sem motivo (melhoria
                  proposta).
                </p>
              ) : null}
            </div>
          ) : null}
          <div className="linha-botoes">
            <Botao disabled={enviando || faltaMotivo} onClick={() => void confirmar()}>
              {enviando ? 'Enviando…' : 'Confirmar'}
            </Botao>
            <Botao variante="secundario" disabled={enviando} onClick={cancelar}>
              Cancelar
            </Botao>
          </div>
        </div>
      )}
    </div>
  );
}
