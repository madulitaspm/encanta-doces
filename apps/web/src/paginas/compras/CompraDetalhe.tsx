import { useConsulta } from '../../api/useConsulta';
import { validarCompraDetalhe, validarFornecedoresFicha } from '../../api/validadoresCompras';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Secao, Campos } from '../../componentes/Secao';
import { Tabela } from '../../componentes/Tabela';
import { formatarCentavos } from '../../formato/centavos';
import { formatarMilesimos } from '../../formato/quantidade';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { idCurto } from '../comum/rotulos03c';
import { useNomes } from '../comum/useNomes';
import { Voltar } from '../comum/Voltar';
import { formatarData } from '../minha-empresa/periodo';

/** Detalhe de uma compra registrada: somente leitura, valores e vínculos vêm do servidor. */
export function CompraDetalhe({ id }: { id: string }) {
  const { sessao } = useSessaoAtiva();
  const { estado, recarregar } = useConsulta(`/api/compras/${id}`, validarCompraDetalhe);
  const forn = useConsulta('/api/fornecedores', validarFornecedoresFicha);
  const nomes = useNomes();
  const verEstoque = pode(sessao, 'estoque:ler');
  return (
    <>
      <Voltar para="/compras" rotulo="Voltar às compras" />
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando a compra">
        {(c) => {
          const fornecedor =
            (forn.estado.tipo === 'ok' ? forn.estado.dados : []).find(
              (f) => f.id === c.fornecedorId,
            )?.nome ?? 'Fornecedor não encontrado';
          return (
            <>
              <h1>Compra #{idCurto(c.id)}</h1>
              <Secao titulo="Dados">
                <Campos
                  itens={[
                    ['Fornecedor', fornecedor],
                    ['Data', formatarData(c.dataCompra)],
                    ['Nota', c.numero ?? 'Sem número'],
                    ...(c.serie ? ([['Série', c.serie]] as [string, string][]) : []),
                    ['Total', formatarCentavos(c.totalCentavos)],
                  ]}
                />
              </Secao>
              <Secao titulo="Itens">
                <Tabela
                  legenda="Itens da compra"
                  linhas={c.itens}
                  chave={(i) => i.id}
                  colunas={[
                    { id: 'o', titulo: 'Insumo', celula: (i) => nomes.nomeInsumo(i.insumoId) },
                    {
                      id: 'q',
                      titulo: 'Quantidade',
                      numerica: true,
                      celula: (i) =>
                        formatarMilesimos(i.quantidadeMilesimos, nomes.unidadeInsumo(i.insumoId)),
                    },
                    {
                      id: 'p',
                      titulo: 'Preço total',
                      numerica: true,
                      celula: (i) => formatarCentavos(i.precoTotalCentavos),
                    },
                    {
                      id: 'l',
                      titulo: 'Lote',
                      celula: (i) =>
                        i.loteId === null ? (
                          '—'
                        ) : verEstoque ? (
                          <Link className="link-alvo" para={`/estoque/lote/${i.loteId}`}>
                            #{idCurto(i.loteId)}
                          </Link>
                        ) : (
                          `#${idCurto(i.loteId)}`
                        ),
                    },
                  ]}
                />
              </Secao>
            </>
          );
        }}
      </Carga>
    </>
  );
}
