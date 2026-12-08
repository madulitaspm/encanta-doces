import { Ativo } from '../../componentes/EspacoReservado';
import { useMemo, useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import {
  criarValidadorCompromissos,
  validarAlertasCompromissos,
  type Compromisso,
} from '../../api/validadores';
import { useAgora } from '../../app/relogio';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { veTextoLivre } from '../../seguranca';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { PortaoProtecao } from '../comum/PortaoProtecao';
import { dataNoFuso, formatarData } from '../minha-empresa/periodo';
import { rotuloDoDia, somarDias } from '../minha-empresa/painel/datas';
import { AtalhosDeRegistro } from '../comum/AtalhosDeRegistro';
import { STATUS as ROTULO_CONTEUDO } from '../conteudo/Conteudo';
import {
  validarConteudos,
  validarHistoricoAutomacao,
  validarAtividades,
  validarRotinas,
} from '../../api/validadoresConclusao';
import { pode } from '../../sessao/permissoes';
import { CalendarioEditorial } from './CalendarioEditorial';
import { RedesESugestoes } from './RedesESugestoes';

const DIAS = 14;

/**
 * Planner: agenda de compromissos pendentes (atrasados, hoje e próximos dias). Só leitura —
 * registrar, concluir ou cancelar é feito por entrada (Informar) e decidido na Central. Nada é
 * inventado: sem prazo, o compromisso aparece em "Sem data" (a confirmar).
 */
export function Planner() {
  const { sessao } = useSessaoAtiva();
  const agora = useAgora();
  const [hoje] = useState(() => dataNoFuso(agora(), sessao.fuso));
  return (
    <PortaoProtecao restrito={!veTextoLivre(sessao.perfil)}>
      <div className="cabecalho-planner">
        <Ativo id="emblema-planner" tamanho={40} />
        <h1>Planner</h1>
      </div>
      <AtalhosDeRegistro rotulo="Registrar no planner" ids={['compromisso', 'rotina']} />
      <p className="nota">
        Seus compromissos pendentes, do que está atrasado ao que vem pela frente. Para registrar um
        novo compromisso use <Link para="/informar">Informar</Link>; para conversar sobre prazos e
        prioridades, fale com o <Link para="/conselho/planner">Sábio do Tempo e da Memória</Link>.
      </p>
      <Lembretes />
      {pode(sessao, 'conteudo:ler') ? <RedesESugestoes /> : null}
      {pode(sessao, 'conteudo:ler') ? <CalendarioEditorial /> : null}
      {pode(sessao, 'conteudo:ler') ? <PublicacoesPrevistas hoje={hoje} /> : null}
      <Rotinas hoje={hoje} />
      <Agenda hoje={hoje} />
      {pode(sessao, 'auditoria:ler') ? <ExecucoesAutomaticas /> : null}
      {pode(sessao, 'auditoria:ler') ? <HistoricoDeAtividades /> : null}
    </PortaoProtecao>
  );
}

/** Concluir e cancelar abrem o formulário do Informar já com o compromisso escolhido (a Central decide). */
function Acoes({ id }: { id: string }) {
  return (
    <>
      {' '}
      <Link para={`/informar?form=compromisso_conclusao&alvo=${id}`}>Concluir</Link>
      {' · '}
      <Link para={`/informar?form=compromisso_cancelamento&alvo=${id}`}>Cancelar</Link>
    </>
  );
}

function Linha({ c }: { c: Compromisso }) {
  return (
    <li>
      <strong>{c.tipo}</strong> · {c.responsavel}
      {c.descricao ? <> — {c.descricao}</> : null}
      <Acoes id={c.id} />
    </li>
  );
}

/** Lembretes: alertas de prazo já gerados pelo sistema (só leitura; nada é inventado). */
function Lembretes() {
  const { estado, recarregar } = useConsulta(
    '/api/alertas/prazos?dominio=compromisso&estado=aberto',
    validarAlertasCompromissos,
  );
  return (
    <Secao titulo="Lembretes">
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando lembretes">
        {(alertas) =>
          alertas.length === 0 ? (
            <EstadoVazio>Nenhum lembrete de prazo no momento.</EstadoVazio>
          ) : (
            <ul className="lista-simples" aria-label="Lembretes de prazo">
              {alertas.map((a) => (
                <li key={a.id}>
                  {a.rotulo} · {a.janela}
                </li>
              ))}
            </ul>
          )
        }
      </Carga>
    </Secao>
  );
}

/**
 * Publicações do calendário editorial com data prevista (próximos dias e as que passaram sem estar
 * publicadas nem canceladas). Só leitura; o sistema não publica em rede social: a publicação é
 * sempre feita e registrada por você.
 */
function PublicacoesPrevistas({ hoje }: { hoje: string }) {
  const { estado, recarregar } = useConsulta('/api/conteudos', validarConteudos);
  const limite = somarDias(hoje, DIAS - 1);
  return (
    <Secao titulo="Publicações previstas (calendário editorial)">
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando publicações">
        {(todos) => {
          const abertos = todos.filter(
            (c) =>
              c.dataPrevista !== null &&
              c.status !== 'publicado' &&
              c.status !== 'cancelado' &&
              c.dataPrevista <= limite,
          );
          return abertos.length === 0 ? (
            <EstadoVazio>
              Nenhuma publicação prevista para os próximos {DIAS} dias. Veja o{' '}
              <Link para="/conteudo">calendário completo</Link>.
            </EstadoVazio>
          ) : (
            <ul className="lista-simples" aria-label="Publicações previstas">
              {abertos.map((c) => (
                <li key={c.id}>
                  <strong>{formatarData(c.dataPrevista ?? hoje)}</strong> · {c.titulo} (
                  {c.plataforma}) · {ROTULO_CONTEUDO[c.status] ?? c.status}
                  {c.dataPrevista !== null && c.dataPrevista < hoje ? ' · data já passou' : ''}
                </li>
              ))}
            </ul>
          );
        }}
      </Carga>
      <p className="nota">
        Integrações com redes seguem desativadas: você publica à mão, a menos que agende uma versão
        aprovada no modo simulado. <Link para="/conteudo">Abrir Conteúdo</Link>
      </p>
    </Secao>
  );
}

function Agenda({ hoje }: { hoje: string }) {
  const { sessao } = useSessaoAtiva();
  const validar = useMemo(() => criarValidadorCompromissos(sessao.perfil), [sessao.perfil]);
  const { estado, recarregar } = useConsulta('/api/compromissos', validar);
  const dias = useMemo(() => Array.from({ length: DIAS }, (_, i) => somarDias(hoje, i)), [hoje]);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando compromissos">
      {(todos) => {
        const pendentes = todos.filter((c) => c.estado === 'pendente');
        const atrasados = pendentes.filter((c) => c.prazo !== null && c.prazo < hoje);
        const semData = pendentes.filter((c) => c.prazo === null);
        const depois = pendentes.filter(
          (c) => c.prazo !== null && c.prazo > (dias[DIAS - 1] ?? hoje),
        );
        return (
          <>
            <Secao titulo={`Atrasados (${atrasados.length})`}>
              {atrasados.length === 0 ? (
                <EstadoVazio>Nenhum compromisso atrasado.</EstadoVazio>
              ) : (
                <ul className="lista-simples">
                  {atrasados.map((c) => (
                    <li key={c.id}>
                      <strong>{c.tipo}</strong> · {c.responsavel} · prazo{' '}
                      {formatarData(c.prazo ?? hoje)}
                      {c.descricao ? <> — {c.descricao}</> : null}
                      <Acoes id={c.id} />
                    </li>
                  ))}
                </ul>
              )}
            </Secao>
            <Secao titulo={`Próximos ${DIAS} dias`}>
              <ol className="agenda">
                {dias.map((d) => {
                  const doDia = pendentes.filter((c) => c.prazo === d);
                  return (
                    <li key={d} className={d === hoje ? 'hoje' : undefined}>
                      <span className="agenda-dia">
                        {rotuloDoDia(d)}
                        {d === hoje ? ' (hoje)' : ''}
                      </span>
                      {doDia.length === 0 ? (
                        <span className="nota">sem compromissos</span>
                      ) : (
                        <ul>
                          {doDia.map((c) => (
                            <Linha key={c.id} c={c} />
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ol>
            </Secao>
            <Secao titulo={`Depois (${depois.length})`}>
              {depois.length === 0 ? (
                <EstadoVazio>Nada agendado além deste período.</EstadoVazio>
              ) : (
                <ul className="lista-simples">
                  {depois.map((c) => (
                    <li key={c.id}>
                      <strong>{c.tipo}</strong> · {c.responsavel} · {formatarData(c.prazo ?? hoje)}
                      {c.descricao ? <> — {c.descricao}</> : null}
                      <Acoes id={c.id} />
                    </li>
                  ))}
                </ul>
              )}
            </Secao>
            <Secao titulo={`Sem data (${semData.length})`}>
              {semData.length === 0 ? (
                <EstadoVazio>Todos os compromissos têm data.</EstadoVazio>
              ) : (
                <>
                  <p className="nota">Sem prazo informado: a confirmar. Nada foi presumido.</p>
                  <ul className="lista-simples">
                    {semData.map((c) => (
                      <Linha key={c.id} c={c} />
                    ))}
                  </ul>
                </>
              )}
            </Secao>
          </>
        );
      }}
    </Carga>
  );
}

const ROTULO_ATOR: Record<string, string> = {
  usuario: 'Pessoa',
  guardiao: 'Guardião',
  sistema: 'Sistema',
};

/**
 * Histórico de atividades: as 50 ações mais recentes da empresa (aprovações, registros, execuções).
 * Só leitura e só campos estruturais; nunca mostra textos livres, valores nem identificadores.
 */
function HistoricoDeAtividades() {
  const { sessao } = useSessaoAtiva();
  const { estado, recarregar } = useConsulta('/api/auditoria', validarAtividades);
  return (
    <Secao titulo="Histórico de atividades">
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando atividades">
        {(registros) =>
          registros.length === 0 ? (
            <EstadoVazio>Nenhuma atividade registrada ainda.</EstadoVazio>
          ) : (
            <ul className="lista-simples" aria-label="Histórico de atividades">
              {registros.map((r) => (
                <li key={r.id}>
                  {formatarData(dataNoFuso(new Date(r.ocorridoEm), sessao.fuso))} ·{' '}
                  {ROTULO_ATOR[r.ator] ?? r.ator} · <strong>{r.acao}</strong> · {r.entidade} (
                  {r.fonte})
                </li>
              ))}
            </ul>
          )
        }
      </Carga>
    </Secao>
  );
}

const ROTULO_EXECUCAO: Record<string, string> = {
  pendente: 'Na fila',
  executando: 'Em andamento',
  concluida: 'Concluída',
  falhou: 'Falhou',
  cancelada: 'Cancelada',
};

/**
 * F06: histórico das execuções automáticas (fila + Cron). Só leitura, sem payload nem texto de erro.
 * Tarefa interrompida é retomada sozinha pelo Cron (efeitos idempotentes); aqui só se mostra.
 */
function ExecucoesAutomaticas() {
  const { sessao } = useSessaoAtiva();
  const { estado, recarregar } = useConsulta('/api/automacao/historico', validarHistoricoAutomacao);
  return (
    <Secao titulo="Execuções automáticas (histórico)">
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando execuções">
        {(h) =>
          h.tarefas.length === 0 ? (
            <EstadoVazio>Nenhuma execução automática registrada ainda.</EstadoVazio>
          ) : (
            <>
              {h.interrompidas > 0 ? (
                <p className="nota" role="status">
                  {h.interrompidas} tarefa(s) foram interrompidas e serão retomadas automaticamente;
                  nada é executado duas vezes.
                </p>
              ) : null}
              <ul className="lista-simples" aria-label="Execuções automáticas">
                {h.tarefas.slice(0, 20).map((t) => (
                  <li key={t.id}>
                    <strong>{t.tipo}</strong> · {ROTULO_EXECUCAO[t.status] ?? t.status} ·{' '}
                    {formatarData(dataNoFuso(new Date(t.atualizadoEm), sessao.fuso))} · tentativa{' '}
                    {t.tentativas} de {t.maxTentativas}
                    {t.interrompida ? ' · interrompida (será retomada)' : ''}
                    {t.comErro ? ' · houve erro (detalhes só na auditoria)' : ''}
                  </li>
                ))}
              </ul>
            </>
          )
        }
      </Carga>
    </Secao>
  );
}

const FREQUENCIA: Record<string, string> = {
  diaria: 'Diária',
  semanal: 'Semanal',
  mensal: 'Mensal',
  personalizada: 'Personalizada',
};
const SITUACAO: Record<string, string> = {
  atrasada: 'Atrasada',
  hoje: 'Hoje',
  prevista: 'Prevista',
  concluida: 'Concluída',
  dispensada: 'Dispensada',
};

/**
 * F06: rotinas recorrentes (tarefas e lembretes) e as ocorrências dos próximos dias, calculadas pelo
 * servidor a partir do que a proprietária definiu (nada é presumido). Concluir, dispensar, pausar e
 * encerrar abrem o formulário do Informar; a decisão é da Central.
 */
function Rotinas({ hoje }: { hoje: string }) {
  const { estado, recarregar } = useConsulta(
    `/api/rotinas?data=${hoje}&dias=${DIAS}`,
    validarRotinas,
  );
  const alvo = (r: { id: string; versao: number }, data?: string) =>
    `/informar?form=rotina_acao&alvo=${r.id}&versao=${r.versao}${data ? `&data=${data}` : ''}`;
  return (
    <Secao titulo="Rotinas e lembretes">
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando rotinas">
        {(rotinas) =>
          rotinas.length === 0 ? (
            <EstadoVazio>
              Nenhuma rotina criada. Use “Registrar no planner” para criar uma tarefa ou lembrete
              recorrente: frequência, dias, início e fim são você quem escolhe.
            </EstadoVazio>
          ) : (
            <ul className="lista-simples" aria-label="Rotinas">
              {rotinas.map((r) => (
                <li key={r.id}>
                  <strong>{r.titulo}</strong> · {r.tipo === 'lembrete' ? 'Lembrete' : 'Tarefa'} ·{' '}
                  {FREQUENCIA[r.frequencia] ?? r.frequencia} · de {formatarData(r.inicio)}
                  {r.fim ? ` até ${formatarData(r.fim)}` : ' (sem data de encerramento)'} ·{' '}
                  {r.estado === 'ativa'
                    ? 'Ativa'
                    : r.estado === 'pausada'
                      ? 'Pausada'
                      : 'Encerrada'}
                  {r.estado !== 'encerrada' ? (
                    <>
                      {' '}
                      ·{' '}
                      <Link para={alvo(r)}>
                        {r.estado === 'ativa' ? 'Pausar ou encerrar' : 'Retomar ou encerrar'}
                      </Link>
                    </>
                  ) : null}
                  {r.ocorrencias.length > 0 ? (
                    <ul aria-label={`Ocorrências de ${r.titulo}`}>
                      {r.ocorrencias
                        .filter((o) => o.situacao !== 'concluida' && o.situacao !== 'dispensada')
                        .map((o) => (
                          <li key={o.data}>
                            {formatarData(o.data)} · {SITUACAO[o.situacao] ?? o.situacao}
                            {o.lembrarEm && o.lembrarEm !== o.data
                              ? ` · avisar em ${formatarData(o.lembrarEm)}`
                              : ''}{' '}
                            · <Link para={alvo(r, o.data)}>Concluir ou dispensar</Link>
                          </li>
                        ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          )
        }
      </Carga>
    </Secao>
  );
}
