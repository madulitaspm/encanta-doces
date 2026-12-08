import { useId, useState } from 'react';
import { useConsulta } from '../api/useConsulta';
import {
  validarAlertasOperacionais,
  validarDetalheProposta,
  validarGrupo,
  type PropostaResumo,
} from '../api/validadores';
import { Botao } from '../componentes/Botao';
import { Etiqueta } from '../componentes/Etiqueta';
import { Ativo } from '../componentes/EspacoReservado';
import { EstadoCarregando, EstadoErro } from '../componentes/estados';
import { rotuloContagem } from '../formato/contagem';
import { AcoesProposta } from '../paginas/central/AcoesProposta';
import { EnvioMensagem } from '../paginas/central/EnvioMensagem';
import { ValorJson } from '../paginas/central/ValorJson';
import { nomeDaAcao, nomeDoGuardiao } from '../paginas/central/rotulos';
import { useCoordenacao, useEnvio, type Coordenacao } from '../paginas/central/useEnvio';
import { formatarInstante } from '../paginas/minha-empresa/periodo';
import { pode } from '../sessao/permissoes';
import { useFuso, useSessaoAtiva } from '../sessao/SessaoProvider';
import { contagemDe, usePendencias } from './Pendencias';
import { Link } from './roteador';

type Aba = 'todas' | 'aprovacoes' | 'alertas';
const ABAS: readonly { id: Aba; rotulo: string }[] = [
  { id: 'todas', rotulo: 'Todas' },
  { id: 'aprovacoes', rotulo: 'Aprovações' },
  { id: 'alertas', rotulo: 'Alertas' },
];

/**
 * "Lida" é só uma conveniência desta sessão do navegador: não grava nada no servidor, não usa
 * armazenamento do aparelho e não cria fila nova. Ao recarregar a página, volta a "não lida".
 */
const lidasDaSessao = new Set<string>();
const chaveDe = (p: PropostaResumo) => `${p.id}:${p.versao}`;

function DetalheRapido({
  proposta,
  coordenacao,
  envio,
  fechar,
}: {
  proposta: PropostaResumo;
  coordenacao: Coordenacao;
  envio: ReturnType<typeof useEnvio>;
  fechar: () => void;
}) {
  const fuso = useFuso();
  const detalhe = useConsulta(`/api/aprovacoes/propostas/${proposta.id}`, validarDetalheProposta);
  const grupoId = detalhe.estado.tipo === 'ok' ? detalhe.estado.dados.proposta.grupoId : null;
  const grupo = useConsulta(grupoId ? `/api/aprovacoes/grupos/${grupoId}` : null, validarGrupo);
  const pendencias = usePendencias();
  const { sessao } = useSessaoAtiva();
  const dependencias: 'ok' | 'carregando' | 'erro' =
    grupo.estado.tipo === 'ok' ? 'ok' : grupo.estado.tipo === 'erro' ? 'erro' : 'carregando';

  const recarregar = () => {
    detalhe.recarregar();
    grupo.recarregar();
    pendencias.recarregar();
  };

  if (detalhe.estado.tipo === 'erro')
    return <EstadoErro erro={detalhe.estado.erro} aoTentarDeNovo={detalhe.recarregar} />;
  if (detalhe.estado.tipo !== 'ok') return <EstadoCarregando rotulo="Carregando a proposta" />;
  const { proposta: p, efeitos } = detalhe.estado.dados;
  return (
    <div className="central-rapida-detalhe">
      <p className="nota">
        Criada em {formatarInstante(p.criadoEm, fuso)} (fuso da empresa) · versão {p.versao}
      </p>
      <section aria-label="Comparação antes e depois">
        <h4>Antes e depois</h4>
        <div className="antes-depois">
          <div>
            <h5>Antes</h5>
            <ValorJson valor={p.antes} />
          </div>
          <div>
            <h5>Depois</h5>
            <ValorJson valor={p.depois} />
          </div>
        </div>
      </section>
      {p.bloqueios.length > 0 || p.faltantes.length > 0 || p.nivel === 'sensivel' ? (
        <section aria-label="Bloqueios e pendências" className="central-rapida-bloqueios">
          <h4>Bloqueios e pendências</h4>
          <ul className="lista-simples">
            {p.nivel === 'sensivel' ? <li>Ação sensível: ainda não habilitada.</li> : null}
            {p.bloqueios.map((b, i) => (
              <li key={`b${i}`}>{b}</li>
            ))}
            {p.faltantes.map((f, i) => (
              <li key={`f${i}`}>Falta: {f}</li>
            ))}
          </ul>
          <p className="linha-botoes">
            {pode(sessao, 'entradas:criar') && p.faltantes.length > 0 ? (
              <Link className="botao botao-secundario" para="/informar" onClick={fechar}>
                Informar o que falta
              </Link>
            ) : null}
            <Link
              className="botao botao-secundario"
              para={`/central/proposta/${p.id}`}
              onClick={fechar}
            >
              Corrigir e recalcular na Central
            </Link>
          </p>
        </section>
      ) : null}
      <AcoesProposta
        proposta={p}
        efeitos={efeitos}
        envio={envio}
        aoRegistrar={recarregar}
        ocupado={coordenacao.ocupado}
        dependencias={dependencias}
        aoTentarDependencias={grupo.recarregar}
        rotulos={{ revisar: 'Pedir ajustes', rejeitar: 'Recusar' }}
        somente={['aprovar', 'revisar', 'rejeitar', 'retomar']}
      />
      <p>
        <Link className="link-alvo" para={`/central/proposta/${p.id}`} onClick={fechar}>
          Abrir a proposta completa na Central
        </Link>
      </p>
    </div>
  );
}

function ItemAprovacao({
  p,
  lida,
  aberto,
  alternar,
  marcarLida,
  coordenacao,
  envio,
  fechar,
}: {
  p: PropostaResumo;
  lida: boolean;
  aberto: boolean;
  alternar: () => void;
  marcarLida: () => void;
  coordenacao: Coordenacao;
  envio: ReturnType<typeof useEnvio>;
  fechar: () => void;
}) {
  const id = useId();
  return (
    <li className={`central-rapida-item${lida ? '' : ' nao-lida'}`}>
      <div className="central-rapida-topo">
        <Ativo id={`guardiao-${p.agenteId}`} tamanho={44} />
        <div className="central-rapida-texto">
          <p className="central-rapida-guardiao">
            {nomeDoGuardiao(p.agenteId)} propõe
            {lida ? null : <span className="so-leitor"> (não lida)</span>}
          </p>
          <p className="central-rapida-titulo">{p.titulo || nomeDaAcao(p.tipoAcao)}</p>
          <p className="nota">
            <Etiqueta tom="atencao">Aguardando decisão</Etiqueta>
            {p.bloqueios.length > 0 ? (
              <>
                {' '}
                <Etiqueta tom="critico">
                  {p.bloqueios.length === 1 ? '1 bloqueio' : `${p.bloqueios.length} bloqueios`}
                </Etiqueta>
              </>
            ) : null}
          </p>
        </div>
      </div>
      <div className="linha-botoes">
        <Botao variante="secundario" aria-expanded={aberto} aria-controls={id} onClick={alternar}>
          {aberto ? 'Recolher' : 'Ver detalhes'}
        </Botao>
        {lida ? null : (
          <Botao variante="secundario" onClick={marcarLida}>
            Marcar como lida
          </Botao>
        )}
      </div>
      <div id={id} hidden={!aberto}>
        {aberto ? (
          <DetalheRapido proposta={p} coordenacao={coordenacao} envio={envio} fechar={fechar} />
        ) : null}
      </div>
    </li>
  );
}

/**
 * Central rápida do sininho: as MESMAS propostas, rotas, validadores, ações e confirmações da
 * Central de Aprovações, numa janela que não tira a pessoa da página. Não há fila, banco nem regra
 * de autorização novos: guardiões só propõem; quem decide é a pessoa, e o servidor valida.
 */
export function CentralRapida({ fechar }: { fechar: () => void }) {
  const { sessao } = useSessaoAtiva();
  const pend = usePendencias();
  const coordenacao = useCoordenacao();
  const [aba, setAba] = useState<Aba>('todas');
  const [abertaId, setAbertaId] = useState<string | null>(null);
  const [lidas, setLidas] = useState<ReadonlySet<string>>(() => new Set(lidasDaSessao));
  const envio = useEnvio(coordenacao);
  const idAbas = useId();
  const alertas = useConsulta(
    pode(sessao, 'alertas:ler') ? '/api/alertas?estado=aberto' : null,
    validarAlertasOperacionais,
  );

  const pendentes = pend.permitido ? contagemDe(pend.estado) : null;
  const itens = pendentes?.itens ?? [];
  const naoLidas = itens.filter((p) => !lidas.has(chaveDe(p))).length;
  const rotulo = pendentes ? rotuloContagem(pendentes.contagem) : null;

  const marcar = (p: PropostaResumo) => {
    lidasDaSessao.add(chaveDe(p));
    setLidas(new Set(lidasDaSessao));
  };
  const marcarTodas = () => {
    for (const p of itens) lidasDaSessao.add(chaveDe(p));
    setLidas(new Set(lidasDaSessao));
  };

  const mostrarAprovacoes = aba !== 'alertas';
  const mostrarAlertas = aba !== 'aprovacoes';
  const alertasLista = alertas.estado.tipo === 'ok' ? alertas.estado.dados : [];

  return (
    <div className="central-rapida" role="region" aria-label="Central rápida de notificações">
      <div className="central-rapida-cabecalho">
        <p className="popover-titulo">
          Notificações{' '}
          <span className="nota" role="status">
            {naoLidas === 1 ? '1 não lida' : `${naoLidas} não lidas`}
          </span>
        </p>
        {naoLidas > 0 ? (
          <Botao variante="secundario" onClick={marcarTodas}>
            Marcar todas como lidas
          </Botao>
        ) : null}
      </div>
      <div role="tablist" aria-label="Tipo de notificação" className="central-rapida-abas">
        {ABAS.map((a) => (
          <button
            key={a.id}
            type="button"
            role="tab"
            id={`${idAbas}-${a.id}`}
            aria-selected={aba === a.id}
            aria-controls={`${idAbas}-painel`}
            className="central-rapida-aba"
            onClick={() => setAba(a.id)}
          >
            {a.rotulo}
          </button>
        ))}
      </div>
      <div
        id={`${idAbas}-painel`}
        role="tabpanel"
        aria-labelledby={`${idAbas}-${aba}`}
        className="central-rapida-corpo"
      >
        <EnvioMensagem
          estado={envio.estado}
          aoVerificar={pend.recarregar}
          titulosPorId={Object.fromEntries(itens.map((x) => [x.id, x.titulo]))}
        />
        {mostrarAprovacoes ? (
          !pend.permitido ? (
            <p className="nota">Nenhuma aprovação para o seu perfil.</p>
          ) : pend.estado.tipo === 'erro' ? (
            <p className="nota">Não foi possível consultar as aprovações agora.</p>
          ) : pendentes === null ? (
            <p className="nota">Consultando…</p>
          ) : pendentes.contagem.tipo === 'indeterminada' ? (
            <p className="nota">Contagem de aprovações indisponível (limite da consulta).</p>
          ) : itens.length === 0 ? (
            <p className="nota">Nenhuma aprovação pendente.</p>
          ) : (
            <>
              <p className="nota">
                {rotulo} {itens.length === 1 ? 'aprovação pendente' : 'aprovações pendentes'}
              </p>
              <ul className="central-rapida-lista" aria-label="Aprovações pendentes">
                {itens.map((p) => (
                  <ItemAprovacao
                    key={p.id}
                    p={p}
                    lida={lidas.has(chaveDe(p))}
                    aberto={abertaId === p.id}
                    alternar={() => {
                      setAbertaId(abertaId === p.id ? null : p.id);
                      envio.limpar();
                    }}
                    marcarLida={() => marcar(p)}
                    coordenacao={coordenacao}
                    envio={envio}
                    fechar={fechar}
                  />
                ))}
              </ul>
            </>
          )
        ) : null}
        {mostrarAlertas ? (
          <section aria-label="Alertas abertos" className="central-rapida-alertas">
            {aba === 'alertas' || alertasLista.length > 0 ? <h4>Alertas</h4> : null}
            {!pode(sessao, 'alertas:ler') ? (
              aba === 'alertas' ? (
                <p className="nota">Nenhum alerta para o seu perfil.</p>
              ) : null
            ) : alertas.estado.tipo === 'erro' ? (
              <p className="nota">Não foi possível consultar os alertas agora.</p>
            ) : alertas.estado.tipo !== 'ok' ? (
              <p className="nota">Consultando alertas…</p>
            ) : alertasLista.length === 0 ? (
              <p className="nota">Nenhum alerta aberto.</p>
            ) : (
              <ul className="lista-simples">
                {alertasLista.map((a) => (
                  <li key={a.id}>
                    {a.rotulo} <span className="nota">({a.janela})</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </div>
      <p className="central-rapida-rodape">
        <Link className="botao botao-primario" para="/central" onClick={fechar}>
          Ver todas as notificações e aprovações
        </Link>
      </p>
    </div>
  );
}
