import { useConsulta } from '../../api/useConsulta';
import { validarProducaoDetalhe, validarProducoes } from '../../api/validadores03c';
import { Link } from '../../app/roteador';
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
import { formatarData, formatarInstante } from '../minha-empresa/periodo';

const unid = (v: number | null) => (v === null ? <SemInformacao /> : `${v} un`);

export function Producoes() {
  const fuso = useFuso();
  const { estado, recarregar } = useConsulta('/api/producoes', validarProducoes);
  const nomes = useNomes();
  return (
    <>
      <h1>Produção</h1>
      <p className="nota">
        Produções planejadas e realizadas. Somente leitura: o registro nasce pela Central de
        aprovações.
      </p>
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando produções">
        {(lista) =>
          lista.length === 0 ? (
            <EstadoVazio>Nenhuma produção registrada.</EstadoVazio>
          ) : (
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
