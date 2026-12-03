import { useConsulta } from '../../api/useConsulta';
import { inteiro, lista, obj, texto, textoOuNulo } from '../../api/validadores';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Secao } from '../../componentes/Secao';
import { Tabela } from '../../componentes/Tabela';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { idCurto } from '../comum/rotulos03c';
import { formatarData } from '../minha-empresa/periodo';

export function validarRastreio(bruto: unknown) {
  const o = obj(bruto);
  return {
    aviso: texto(o.aviso),
    producoes: lista(o.producoes).map((p) => {
      const r = obj(p);
      return { id: texto(r.id), loteProduto: textoOuNulo(r.lote_produto_id) };
    }),
    entregas: lista(o.entregas).map((e, ordem) => {
      const r = obj(e);
      return {
        ordem,
        lote: texto(r.lote_produto_id),
        id: texto(r.entrega_id),
        data: texto(r.data_efetiva),
        quantidade: inteiro(r.quantidade),
        pedido: textoOuNulo(r.pedido_id),
      };
    }),
    pedidosOcultos: o.pedidos_ocultos === true,
  };
}

export function RastreioLote({ id }: { id: string }) {
  const { sessao } = useSessaoAtiva();
  const veEstoque = pode(sessao, 'estoque:ler');
  const veProducao = pode(sessao, 'producao:ler');
  const vePedidos = pode(sessao, 'pedidos:ler');
  const { estado, recarregar } = useConsulta(
    veEstoque ? `/api/estoque/lotes/${encodeURIComponent(id)}/rastreio` : null,
    validarRastreio,
  );
  if (!veEstoque) return null;
  return (
    <Secao titulo="Rastreio do lote">
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando rastreio do lote">
        {(d) => (
          <>
            <p className="nota">{d.aviso}</p>
            {d.producoes.length === 0 && d.entregas.length === 0 ? (
              <p className="nota">Nenhuma produção ou entrega vinculada a este lote.</p>
            ) : null}
            {d.producoes.length ? (
              <Tabela
                legenda="Produções que consumiram o lote"
                linhas={d.producoes}
                chave={(p) => p.id}
                colunas={[
                  {
                    id: 'p',
                    titulo: 'Produção',
                    celula: (p) =>
                      veProducao ? (
                        <Link className="link-alvo" para={`/producao/${encodeURIComponent(p.id)}`}>
                          #{idCurto(p.id)}
                        </Link>
                      ) : (
                        `#${idCurto(p.id)}`
                      ),
                  },
                  {
                    id: 'l',
                    titulo: 'Lote produzido',
                    celula: (p) =>
                      p.loteProduto ? (
                        <Link
                          className="link-alvo"
                          para={`/estoque/lote/${encodeURIComponent(p.loteProduto)}`}
                        >
                          #{idCurto(p.loteProduto)}
                        </Link>
                      ) : (
                        'Não vinculado'
                      ),
                  },
                ]}
              />
            ) : null}
            {d.entregas.length ? (
              <Tabela
                legenda="Entregas feitas com o lote"
                linhas={d.entregas}
                chave={(e) => `${e.id}:${e.lote}:${e.ordem}`}
                colunas={[
                  { id: 'data', titulo: 'Entrega', celula: (e) => formatarData(e.data) },
                  { id: 'lote', titulo: 'Lote', celula: (e) => `#${idCurto(e.lote)}` },
                  {
                    id: 'q',
                    titulo: 'Unidades',
                    numerica: true,
                    celula: (e) => e.quantidade.toLocaleString('pt-BR'),
                  },
                  ...(vePedidos && !d.pedidosOcultos
                    ? [
                        {
                          id: 'pedido',
                          titulo: 'Pedido',
                          celula: (e: (typeof d.entregas)[number]) =>
                            e.pedido ? (
                              <Link
                                className="link-alvo"
                                para={`/pedidos/${encodeURIComponent(e.pedido)}`}
                              >
                                #{idCurto(e.pedido)}
                              </Link>
                            ) : (
                              'Não vinculado'
                            ),
                        },
                      ]
                    : []),
                ]}
              />
            ) : null}
          </>
        )}
      </Carga>
    </Secao>
  );
}
