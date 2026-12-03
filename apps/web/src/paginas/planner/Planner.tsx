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
      <h1>Planner</h1>
      <AtalhosDeRegistro rotulo="Registrar no planner" ids={['compromisso']} />
      <p className="nota">
        Seus compromissos pendentes, do que está atrasado ao que vem pela frente. Para registrar um
        novo compromisso use <Link para="/informar">Informar</Link>; para conversar sobre prazos e
        prioridades, fale com o <Link para="/conselho/planner">Sábio do Tempo e da Memória</Link>.
      </p>
      <Lembretes />
      <Agenda hoje={hoje} />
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
