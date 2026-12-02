import { useMemo } from 'react';
import { useConsulta } from '../../../api/useConsulta';
import { criarValidadorCompromissos } from '../../../api/validadores';
import { EstadoCarregando, EstadoVazio } from '../../../componentes/estados';
import { useSessaoAtiva } from '../../../sessao/SessaoProvider';
import { rotuloDoDia, somarDias } from './datas';
import { ErroNoPainel, SecaoPainel } from './SecaoPainel';

/**
 * Agenda da semana: compromissos PENDENTES com prazo nos próximos 7 dias (a partir de hoje, no fuso
 * da empresa). Mostra tipo, responsável e prazo — nunca o texto livre (N6). O portão de textos
 * livres do perfil continua sendo aplicado por quem monta esta seção.
 */
export function AgendaSemana({ hoje }: { hoje: string }) {
  const { sessao } = useSessaoAtiva();
  const validar = useMemo(() => criarValidadorCompromissos(sessao.perfil), [sessao.perfil]);
  const { estado } = useConsulta('/api/compromissos', validar);
  const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => somarDias(hoje, i)), [hoje]);
  return (
    <SecaoPainel titulo="Agenda da semana" fonte="Compromissos (/api/compromissos)">
      {estado.tipo === 'erro' ? (
        <ErroNoPainel onde="Compromissos" />
      ) : estado.tipo !== 'ok' ? (
        <EstadoCarregando rotulo="Carregando a agenda" />
      ) : (
        (() => {
          const pendentes = estado.dados.filter((c) => c.estado === 'pendente');
          const naSemana = pendentes.filter((c) => c.prazo !== null && dias.includes(c.prazo));
          const vencidos = pendentes.filter((c) => c.prazo !== null && c.prazo < hoje).length;
          return (
            <>
              {naSemana.length === 0 ? (
                <EstadoVazio>Nenhum compromisso pendente nos próximos 7 dias.</EstadoVazio>
              ) : (
                <ol className="agenda">
                  {dias.map((d) => {
                    const doDia = naSemana.filter((c) => c.prazo === d);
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
                              <li key={c.id}>
                                <strong>{c.tipo}</strong> · {c.responsavel}
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
              {vencidos > 0 ? (
                <p className="nota">
                  {vencidos} {vencidos === 1 ? 'compromisso pendente' : 'compromissos pendentes'}{' '}
                  com prazo vencido (veja “Compromissos” abaixo).
                </p>
              ) : null}
            </>
          );
        })()
      )}
    </SecaoPainel>
  );
}
