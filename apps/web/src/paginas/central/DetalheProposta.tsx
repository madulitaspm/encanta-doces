import { useConsulta } from '../../api/useConsulta';
import {
  validarDetalheProposta,
  validarGrupo,
  type DetalheProposta as Detalhe,
  type GrupoCompleto,
  type PropostaCompleta,
} from '../../api/validadores';
import { Link } from '../../app/roteador';
import { Botao } from '../../componentes/Botao';
import { Etiqueta } from '../../componentes/Etiqueta';
import { EstadoCarregando, EstadoErro, SemInformacao } from '../../componentes/estados';
import { Ativo } from '../../componentes/EspacoReservado';
import { formatarInstante } from '../minha-empresa/periodo';
import { useFuso } from '../../sessao/SessaoProvider';
import { AcoesProposta } from './AcoesProposta';
import { CorrecaoProposta } from './CorrecaoProposta';
import { EnvioMensagem } from './EnvioMensagem';
import {
  nomeDaAcao,
  nomeDoGuardiao,
  ROTULO_DECISAO,
  ROTULO_EFEITO_ESTADO,
  ROTULO_EXECUCAO,
  TOM_DECISAO,
  TOM_EXECUCAO,
  moduloDaAcao,
} from './rotulos';
import { useEnvio, type Coordenacao } from './useEnvio';
import { ValorJson } from './ValorJson';

const PREFIXO_DEPENDENCIA = 'DEPENDENCIA_INVALIDA: ';

function MotivoDoEstado({ p, grupo }: { p: PropostaCompleta; grupo: GrupoCompleto | null }) {
  if (!p.motivoEstado) return null;
  if (p.motivoEstado.startsWith(PREFIXO_DEPENDENCIA)) {
    const origem = p.motivoEstado.slice(PREFIXO_DEPENDENCIA.length);
    const alvo = grupo?.propostas.find((x) => x.id === origem);
    return (
      <p className="nota">
        Invalidada porque a proposta{' '}
        {alvo ? (
          <Link className="link-alvo" para={`/central/proposta/${origem}`}>
            {nomeDaAcao(alvo.tipoAcao)}
          </Link>
        ) : (
          origem
        )}{' '}
        da qual depende foi rejeitada ou invalidada. Nada foi executado.
      </p>
    );
  }
  return <p className="nota">Motivo registrado: {p.motivoEstado}</p>;
}

function Dependencias({ p, grupo }: { p: PropostaCompleta; grupo: GrupoCompleto }) {
  const nome = (id: string) => {
    const x = grupo.propostas.find((q) => q.id === id);
    return x ? nomeDaAcao(x.tipoAcao) : id;
  };
  const dependeDe = grupo.dependencias.filter((d) => d.propostaId === p.id);
  const dependentes = grupo.dependencias.filter((d) => d.dependeDeId === p.id);
  if (dependeDe.length === 0 && dependentes.length === 0)
    return <p className="nota">Sem dependências.</p>;
  return (
    <ul className="lista-simples">
      {dependeDe.map((d) => (
        <li key={`a-${d.dependeDeId}`}>
          Depende de{' '}
          <Link className="link-alvo" para={`/central/proposta/${d.dependeDeId}`}>
            {nome(d.dependeDeId)}
          </Link>{' '}
          {d.inseparavel ? <Etiqueta tom="atencao">Inseparável: aprovadas juntas</Etiqueta> : null}
        </li>
      ))}
      {dependentes.map((d) => (
        <li key={`b-${d.propostaId}`}>
          Necessária para{' '}
          <Link className="link-alvo" para={`/central/proposta/${d.propostaId}`}>
            {nome(d.propostaId)}
          </Link>{' '}
          {d.inseparavel ? <Etiqueta tom="atencao">Inseparável</Etiqueta> : null}
        </li>
      ))}
    </ul>
  );
}

function Corpo({
  d,
  grupo,
  envio,
  aoRegistrar,
  ocupado,
  dependencias,
  aoTentarDependencias,
}: {
  d: Detalhe;
  grupo: GrupoCompleto | null;
  envio: ReturnType<typeof useEnvio>;
  aoRegistrar: () => void;
  ocupado: boolean;
  dependencias: 'ok' | 'carregando' | 'erro';
  aoTentarDependencias: () => void;
}) {
  const p = d.proposta;
  const fuso = useFuso();
  return (
    <>
      <header className="detalhe-topo">
        <Ativo id={`guardiao-${p.agenteId}`} tamanho={56} />
        <div>
          <p className="nota">Proposta de {nomeDoGuardiao(p.agenteId)} (guardiões só propõem)</p>
          <h2>{nomeDaAcao(p.tipoAcao)}</h2>
          <p className="nota">
            <code>{p.tipoAcao}</code> · {p.objetoTipo} <code>{p.objetoId}</code>
          </p>
        </div>
      </header>

      <dl className="estados-duplos">
        <div>
          <dt>Decisão</dt>
          <dd>
            <Etiqueta tom={TOM_DECISAO[p.estadoDecisao]}>
              {ROTULO_DECISAO[p.estadoDecisao]}
            </Etiqueta>
          </dd>
        </div>
        <div>
          <dt>Execução</dt>
          <dd>
            <Etiqueta tom={TOM_EXECUCAO[p.estadoExecucao]}>
              {ROTULO_EXECUCAO[p.estadoExecucao]}
            </Etiqueta>
          </dd>
        </div>
        <div>
          <dt>Versão</dt>
          <dd>{p.versao}</dd>
        </div>
      </dl>
      <p className="nota">
        Aprovar não é executar: a execução é um estado à parte, feito pelo servidor depois da
        decisão.
      </p>
      {p.estadoExecucao === 'concluida' && moduloDaAcao(p.tipoAcao) ? (
        <p>
          <Link className="link-alvo" para={moduloDaAcao(p.tipoAcao)!.caminho}>
            Ver o resultado em {moduloDaAcao(p.tipoAcao)!.nome}
          </Link>
        </p>
      ) : null}
      <MotivoDoEstado p={p} grupo={grupo} />
      {p.revisaoDe ? (
        <p className="nota">
          Revisão da proposta{' '}
          <Link className="link-alvo" para={`/central/proposta/${p.revisaoDe}`}>
            anterior
          </Link>
          .
        </p>
      ) : null}
      {p.nivel === 'sensivel' ? (
        <p>
          <Etiqueta tom="critico">Ação sensível</Etiqueta>{' '}
          <span className="nota">Exige autorização específica; hoje não é habilitada.</span>
        </p>
      ) : null}

      {d.consultasAnteriores.length > 0 ? (
        <section className="secao" aria-labelledby="sec-consultas-proposta">
          <h3 id="sec-consultas-proposta">Consultas registradas antes da proposta</h3>
          <ul className="lista-simples">
            {d.consultasAnteriores.map((c) => (
              <li key={`${c.tipo}:${c.nome}`}>{c.nome.replaceAll('_', ' ')}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <section aria-labelledby="sec-antes-depois" className="secao">
        <h3 id="sec-antes-depois">Antes e depois</h3>
        <div className="antes-depois">
          <div>
            <h4>Antes</h4>
            <ValorJson valor={p.antes} />
          </div>
          <div>
            <h4>Depois</h4>
            <ValorJson valor={p.depois} />
          </div>
        </div>
      </section>

      <section aria-labelledby="sec-bloqueios" className="secao">
        <h3 id="sec-bloqueios">Bloqueios</h3>
        {p.bloqueios.length === 0 ? (
          <p className="nota">Nenhum bloqueio informado.</p>
        ) : (
          <ul className="lista-simples bloqueios">
            {p.bloqueios.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="sec-faltantes" className="secao">
        <h3 id="sec-faltantes">Informações que faltam</h3>
        {p.faltantes.length === 0 ? (
          <p className="nota">Nada faltando.</p>
        ) : (
          <ul className="lista-simples">
            {p.faltantes.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        )}
      </section>

      {p.premissas.length > 0 || Object.keys(p.calculos).length > 0 || p.confianca !== null ? (
        <section aria-labelledby="sec-base" className="secao">
          <h3 id="sec-base">Base da proposta</h3>
          {p.premissas.length > 0 ? (
            <>
              <h4>Premissas</h4>
              <ul className="lista-simples">
                {p.premissas.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </>
          ) : null}
          {Object.keys(p.calculos).length > 0 ? (
            <>
              <h4>Cálculos feitos pelo servidor</h4>
              <ValorJson valor={p.calculos} />
            </>
          ) : null}
          {p.confianca !== null ? (
            <p className="nota">
              Confiança informada pelo guardião: {p.confianca} (escala de 0 a 1).
            </p>
          ) : null}
        </section>
      ) : null}

      <section aria-labelledby="sec-dep" className="secao">
        <h3 id="sec-dep">Dependências</h3>
        {grupo ? (
          <Dependencias p={p} grupo={grupo} />
        ) : (
          <EstadoCarregando rotulo="Carregando dependências" />
        )}
      </section>

      {grupo && grupo.grupo.perguntas.length > 0 ? (
        <section aria-labelledby="sec-perg" className="secao">
          <h3 id="sec-perg">Perguntas do grupo</h3>
          <ul className="lista-simples">
            {grupo.grupo.perguntas.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="sec-efeitos" className="secao">
        <h3 id="sec-efeitos">Efeitos (o que o servidor grava depois da aprovação)</h3>
        {d.efeitos.length === 0 ? (
          <p className="nota">Nenhum efeito registrado.</p>
        ) : (
          <ol className="lista-simples">
            {d.efeitos.map((e) => (
              <li key={e.id}>
                <code>{e.tipo}</code> · etapa {e.etapa} ·{' '}
                {e.obrigatorio ? 'obrigatório' : 'opcional'}
                {e.excluivel ? ' · pode ser excluído (manter preço)' : ''} ·{' '}
                <Etiqueta tom={e.estado === 'concluido' ? 'sucesso' : 'neutro'}>
                  {ROTULO_EFEITO_ESTADO[e.estado]}
                </Etiqueta>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="sec-hist" className="secao">
        <h3 id="sec-hist">Histórico de decisões</h3>
        {d.decisoes.length === 0 ? (
          <p className="nota">Nenhuma decisão humana registrada ainda.</p>
        ) : (
          <div className="tab">
            <table>
              <thead>
                <tr>
                  <th scope="col">Quando</th>
                  <th scope="col">Decisão</th>
                  <th scope="col">Usuário (id)</th>
                  <th scope="col">Versão</th>
                  <th scope="col">Motivo</th>
                  <th scope="col">Lote</th>
                </tr>
              </thead>
              <tbody>
                {d.decisoes.map((x, i) => (
                  <tr key={i}>
                    <td>{formatarInstante(x.criadoEm, fuso)}</td>
                    <td>{x.acao}</td>
                    <td>
                      <code>{x.usuarioId}</code>
                    </td>
                    <td>{x.versaoProposta}</td>
                    <td>{x.motivo ?? <SemInformacao />}</td>
                    <td>{x.loteId ? <code>{x.loteId}</code> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="nota">
          Criada em {formatarInstante(p.criadoEm, fuso)}; atualizada em{' '}
          {formatarInstante(p.atualizadoEm, fuso)} (fuso da empresa).
        </p>
      </section>

      <section aria-labelledby="sec-acoes" className="secao">
        <h3 id="sec-acoes">Decidir</h3>
        <AcoesProposta
          proposta={p}
          efeitos={d.efeitos}
          envio={envio}
          aoRegistrar={aoRegistrar}
          ocupado={ocupado}
          dependencias={dependencias}
          aoTentarDependencias={aoTentarDependencias}
        />
      </section>

      <section aria-labelledby="sec-correcao" className="secao">
        <h3 id="sec-correcao">Corrigir e recalcular</h3>
        <CorrecaoProposta
          proposta={p}
          grupo={dependencias === 'ok' ? grupo : null}
          ocupado={ocupado}
          aoCorrigir={aoRegistrar}
        />
      </section>
    </>
  );
}

/** Painel de uma proposta: dados, dependências, efeitos, histórico e (com permissão) ações. */
export function DetalheProposta({
  id,
  aoMudar,
  coordenacao,
}: {
  id: string;
  aoMudar: () => void;
  coordenacao: Coordenacao;
}) {
  const detalhe = useConsulta(`/api/aprovacoes/propostas/${id}`, validarDetalheProposta);
  const grupoId = detalhe.estado.tipo === 'ok' ? detalhe.estado.dados.proposta.grupoId : null;
  const grupo = useConsulta(grupoId ? `/api/aprovacoes/grupos/${grupoId}` : null, validarGrupo);
  const envio = useEnvio(coordenacao);
  const dependencias: 'ok' | 'carregando' | 'erro' =
    grupo.estado.tipo === 'ok' ? 'ok' : grupo.estado.tipo === 'erro' ? 'erro' : 'carregando';

  const recarregar = () => {
    detalhe.recarregar();
    grupo.recarregar();
    aoMudar();
  };

  const titulos: Record<string, string> = {};
  if (grupo.estado.tipo === 'ok')
    for (const p of grupo.estado.dados.propostas) titulos[p.id] = nomeDaAcao(p.tipoAcao);

  return (
    <article className="detalhe" aria-label="Detalhe da proposta">
      <p>
        <Link para="/central" className="link-alvo voltar">
          ← Voltar à lista
        </Link>{' '}
        <Botao variante="secundario" onClick={recarregar}>
          Atualizar
        </Botao>
      </p>
      {grupo.estado.tipo === 'ok' ? (
        <p className="nota">Grupo de origem: {grupo.estado.dados.grupo.titulo}</p>
      ) : null}
      <EnvioMensagem estado={envio.estado} aoVerificar={recarregar} titulosPorId={titulos} />
      {detalhe.estado.tipo === 'erro' ? (
        <EstadoErro erro={detalhe.estado.erro} aoTentarDeNovo={detalhe.recarregar} />
      ) : detalhe.estado.tipo !== 'ok' ? (
        <EstadoCarregando rotulo="Carregando a proposta" />
      ) : (
        <>
          {grupo.estado.tipo === 'erro' ? (
            <EstadoErro erro={grupo.estado.erro} aoTentarDeNovo={grupo.recarregar} />
          ) : null}
          <Corpo
            d={detalhe.estado.dados}
            grupo={grupo.estado.tipo === 'ok' ? grupo.estado.dados : null}
            envio={envio}
            aoRegistrar={recarregar}
            ocupado={coordenacao.ocupado}
            dependencias={dependencias}
            aoTentarDependencias={grupo.recarregar}
          />
        </>
      )}
    </article>
  );
}
