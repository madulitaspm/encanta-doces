import { AtalhosDeRegistro } from '../comum/AtalhosDeRegistro';
import { useState } from 'react';
import { useAgora } from '../../app/relogio';
import { useConsulta } from '../../api/useConsulta';
import { validarProducaoDetalhe, validarProducoes, type Producao } from '../../api/validadores03c';
import { Link } from '../../app/roteador';
import { CartaoIndicador } from '../../componentes/CartaoIndicador';
import { ResumoDaTela } from '../../componentes/ResumoDaTela';
import { CartaoProducaoAndamento } from '../minha-empresa/painel/Resumo';
import { useProducoes } from '../minha-empresa/painel/dados';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao, Campos } from '../../componentes/Secao';
import { EstadoVazio, SemInformacao } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { formatarMilesimos } from '../../formato/quantidade';
import { pode } from '../../sessao/permissoes';
import { useFuso, useSessaoAtiva } from '../../sessao/SessaoProvider';
import { idCurto, rotuloEstadoProducao } from '../comum/rotulos03c';
import { useNomes } from '../comum/useNomes';
import { Voltar } from '../comum/Voltar';
import { dataNoFuso, formatarData, formatarInstante } from '../minha-empresa/periodo';
import { rotuloDoDia, somarDias } from '../minha-empresa/painel/datas';

const unid = (v: number | null) => (v === null ? <SemInformacao /> : `${v} un`);

/** Agenda dos próximos 7 dias: só produções PLANEJADAS e ainda não realizadas, por data planejada. */
function AgendaDaSemana({
  lista,
  nomeProduto,
}: {
  lista: readonly Producao[];
  nomeProduto: (id: string) => string;
}) {
  const { sessao } = useSessaoAtiva();
  const agora = useAgora();
  const [hoje] = useState(() => dataNoFuso(agora(), sessao.fuso));
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(hoje, i));
  const planejadas = lista.filter((p) => p.estado === 'planejada' && p.dataPlanejada !== null);
  const atrasadas = planejadas.filter((p) => (p.dataPlanejada ?? hoje) < hoje);
  return (
    <Secao titulo="Agenda da semana">
      {atrasadas.length > 0 ? (
        <p role="status">
          <Etiqueta tom="critico">Atrasada</Etiqueta> {atrasadas.length} produção(ões) planejada(s)
          com data anterior a hoje e ainda não realizada(s).
        </p>
      ) : null}
      <ol className="agenda" aria-label="Produções planejadas nos próximos 7 dias">
        {dias.map((d) => {
          const doDia = planejadas.filter((p) => p.dataPlanejada === d);
          return (
            <li key={d}>
              <strong>{rotuloDoDia(d)}</strong>
              {doDia.length === 0 ? (
                <span className="nota"> — nada planejado</span>
              ) : (
                <ul className="lista-simples">
                  {doDia.map((p) => (
                    <li key={p.id}>
                      <Link className="link-alvo" para={`/producao/${p.id}`}>
                        {nomeProduto(p.produtoId)}
                      </Link>{' '}
                      · {unid(p.unidadesPlanejadas)}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </Secao>
  );
}

/** Faixa de indicadores: reaproveita a consulta e o cartão da Visão geral; o prazo vem da mesma lista. */
function ResumoProducao() {
  const carga = useProducoes(true);
  const { sessao } = useSessaoAtiva();
  const agora = useAgora();
  const [hoje] = useState(() => dataNoFuso(agora(), sessao.fuso));
  const proximo =
    carga.tipo === 'ok'
      ? carga.dados.itens
          .filter((p) => p.estado === 'planejada' && p.dataPlanejada !== null)
          .map((p) => p.dataPlanejada as string)
          .filter((d) => d >= hoje)
          .sort()[0]
      : undefined;
  return (
    <ResumoDaTela rotulo="Resumo da produção">
      <CartaoProducaoAndamento carga={carga} />
      <CartaoIndicador titulo="Próximo prazo" icone="calendario" fonte="Produções (/api/producoes)">
        {carga.tipo === 'ok' ? (
          <>
            <p className="cartao-valor">{proximo ? formatarData(proximo) : <SemInformacao />}</p>
            <p className="nota">
              {proximo
                ? 'Data da próxima produção planejada.'
                : 'Nenhuma produção planejada daqui para frente.'}
            </p>
          </>
        ) : (
          <p className="nota">
            {carga.tipo === 'erro' ? 'Não foi possível carregar.' : 'Carregando…'}
          </p>
        )}
      </CartaoIndicador>
    </ResumoDaTela>
  );
}

export function Producoes() {
  const fuso = useFuso();
  const { estado, recarregar } = useConsulta('/api/producoes', validarProducoes);
  const nomes = useNomes();
  return (
    <>
      <h1>Produção</h1>
      <p className="nota">
        Produções planejadas e realizadas. Novos registros entram pela Central de aprovações.
      </p>
      <ResumoProducao />
      <AtalhosDeRegistro
        rotulo="Registrar na produção"
        ids={['producao_planejada', 'producao_realizada', 'receita']}
      />
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando produções">
        {(lista) =>
          lista.length === 0 ? (
            <EstadoVazio>Nenhuma produção registrada.</EstadoVazio>
          ) : (
            <>
              <AgendaDaSemana lista={lista} nomeProduto={nomes.nomeProduto} />
              <Tabela
                legenda="Produções"
                linhas={lista}
                limiteDoServidor={200}
                chave={(p) => p.id}
                colunas={[
                  {
                    id: 'p',
                    titulo: 'Produção',
                    celula: (p) => (
                      <Link className="link-alvo" para={`/producao/${p.id}`}>
                        #{idCurto(p.id)} · {nomes.nomeProduto(p.produtoId)}
                      </Link>
                    ),
                  },
                  {
                    id: 'e',
                    titulo: 'Estado',
                    celula: (p) => (
                      <Etiqueta tom={p.estado === 'realizada' ? 'sucesso' : 'neutro'}>
                        {rotuloEstadoProducao(p.estado)}
                      </Etiqueta>
                    ),
                  },
                  {
                    id: 'pl',
                    titulo: 'Planejadas',
                    numerica: true,
                    celula: (p) => unid(p.unidadesPlanejadas),
                  },
                  {
                    id: 'pd',
                    titulo: 'Produzidas',
                    numerica: true,
                    celula: (p) => unid(p.unidadesProduzidas),
                  },
                  {
                    id: 'd',
                    titulo: 'Data',
                    celula: (p) =>
                      p.realizadaEm ? (
                        formatarInstante(p.realizadaEm, fuso)
                      ) : p.dataPlanejada ? (
                        formatarData(p.dataPlanejada)
                      ) : (
                        <SemInformacao />
                      ),
                  },
                ]}
              />
            </>
          )
        }
      </Carga>
    </>
  );
}

export function ProducaoDetalhe({ id }: { id: string }) {
  const { sessao } = useSessaoAtiva();
  const fuso = sessao.fuso;
  const { estado, recarregar } = useConsulta(`/api/producoes/${id}`, validarProducaoDetalhe);
  const nomes = useNomes();
  const estoque = pode(sessao, 'estoque:ler');
  return (
    <>
      <Voltar para="/producao" rotulo="Voltar à produção" />
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando a produção">
        {(d) => (
          <>
            <h1>Produção #{idCurto(d.producao.id)}</h1>
            <p>
              <Etiqueta tom={d.producao.estado === 'realizada' ? 'sucesso' : 'neutro'}>
                {rotuloEstadoProducao(d.producao.estado)}
              </Etiqueta>
            </p>
            <Secao titulo="Dados">
              <Campos
                itens={[
                  ['Produto', nomes.nomeProduto(d.producao.produtoId)],
                  ['Unidades planejadas', unid(d.producao.unidadesPlanejadas)],
                  ['Unidades produzidas', unid(d.producao.unidadesProduzidas)],
                  ['Perdas', unid(d.producao.perdasUnidades)],
                  [
                    'Data planejada',
                    d.producao.dataPlanejada ? (
                      formatarData(d.producao.dataPlanejada)
                    ) : (
                      <SemInformacao />
                    ),
                  ],
                  [
                    'Realizada em',
                    d.producao.realizadaEm ? (
                      formatarInstante(d.producao.realizadaEm, fuso)
                    ) : (
                      <SemInformacao />
                    ),
                  ],
                  ['Evidência', d.producao.evidencia ?? <SemInformacao />],
                  [
                    'Lote gerado',
                    d.producao.loteProdutoId === null ? (
                      '—'
                    ) : estoque ? (
                      <Link
                        className="link-alvo"
                        para={`/estoque/lote/${d.producao.loteProdutoId}`}
                      >
                        Lote #{idCurto(d.producao.loteProdutoId)}
                      </Link>
                    ) : (
                      `Lote #${idCurto(d.producao.loteProdutoId)}`
                    ),
                  ],
                ]}
              />
            </Secao>
            <Secao titulo="Insumos consumidos">
              {d.consumos.length === 0 ? (
                <p className="nota">Nenhum consumo registrado.</p>
              ) : (
                <Tabela
                  legenda="Consumo de insumos"
                  linhas={d.consumos}
                  chave={(c) => c.id}
                  colunas={[
                    { id: 'i', titulo: 'Insumo', celula: (c) => nomes.nomeInsumo(c.insumoId) },
                    {
                      id: 'q',
                      titulo: 'Quantidade',
                      numerica: true,
                      celula: (c) =>
                        formatarMilesimos(c.quantidadeMilesimos, nomes.unidadeInsumo(c.insumoId)),
                    },
                    {
                      id: 'l',
                      titulo: 'Lote de origem',
                      celula: (c) =>
                        estoque ? (
                          <Link className="link-alvo" para={`/estoque/lote/${c.loteId}`}>
                            #{idCurto(c.loteId)}
                          </Link>
                        ) : (
                          `#${idCurto(c.loteId)}`
                        ),
                    },
                  ]}
                />
              )}
              {d.reservas > 0 ? (
                <p className="nota">{d.reservas} reserva(s) de insumo ligada(s) a esta produção.</p>
              ) : null}
            </Secao>
          </>
        )}
      </Carga>
    </>
  );
}
