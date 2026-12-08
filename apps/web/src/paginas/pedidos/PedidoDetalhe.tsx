import { useMemo, useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { criarValidadorPedido, type PedidoDetalhe as Detalhe } from '../../api/validadores03c';
import { criarValidadorEntrega } from '../../api/validadoresConclusao';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao, Campos } from '../../componentes/Secao';
import { SemInformacao } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { formatarCentavos } from '../../formato/centavos';
import { formatarMilesimos } from '../../formato/quantidade';
import { veDadosDeCliente, veTextoLivre } from '../../seguranca';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { PortaoProtecao } from '../comum/PortaoProtecao';
import {
  idCurto,
  rotuloEstadoPedido,
  rotuloModalidade,
  rotuloOrigemPedido,
  rotuloSituacaoEntrega,
  rotuloSituacaoPagamento,
} from '../comum/rotulos03c';
import { Voltar } from '../comum/Voltar';
import { formatarData } from '../minha-empresa/periodo';

const dinheiro = (v: number | null) => (v === null ? <SemInformacao /> : formatarCentavos(v));

const ROTULO_FATO: Record<string, string> = {
  reconhecimento: 'Reconhecimento',
  devolucao: 'Devolução',
};

/** Detalhe de uma entrega, buscado só quando pedido (`/api/entregas/:id`); o servidor também filtra por perfil. */
function DetalheDaEntrega({
  id,
  nomeDoItem,
  valores,
}: {
  id: string;
  nomeDoItem: (id: string) => string;
  valores: boolean;
}) {
  const { sessao } = useSessaoAtiva();
  const [aberto, setAberto] = useState(false);
  const validar = useMemo(
    () => criarValidadorEntrega({ texto: veTextoLivre(sessao.perfil), valores }),
    [sessao.perfil, valores],
  );
  const { estado, recarregar } = useConsulta(aberto ? `/api/entregas/${id}` : null, validar);
  return (
    <div>
      <button
        type="button"
        className="botao-link"
        aria-expanded={aberto}
        onClick={() => setAberto(!aberto)}
      >
        {aberto ? 'Ocultar detalhes da entrega' : 'Ver detalhes da entrega'}
      </button>
      {aberto ? (
        <Carga estado={estado} recarregar={recarregar} rotulo="Carregando entrega">
          {(e) => (
            <div role="region" aria-label={`Entrega de ${formatarData(e.dataEfetiva)}`}>
              <p className="nota">
                Entrega de {formatarData(e.dataEfetiva)}
                {e.regularizacao
                  ? ' · regularização de uma ocorrência (data efetiva preservada)'
                  : ''}
              </p>
              <ul className="lista-simples" aria-label="Itens da entrega">
                {e.itens.map((i) => (
                  <li key={i.id}>
                    {nomeDoItem(i.pedidoItemId)} · {i.quantidade}
                    {i.loteId ? ` · lote #${idCurto(i.loteId)}` : ''}
                    {i.valorCentavos !== null ? ` · ${formatarCentavos(i.valorCentavos)}` : ''}
                  </li>
                ))}
              </ul>
              {e.faturamento ? (
                <ul className="lista-simples" aria-label="Faturamento da entrega">
                  {e.faturamento.length === 0 ? (
                    <li>Sem fato de faturamento.</li>
                  ) : (
                    e.faturamento.map((f) => (
                      <li key={f.id}>
                        {ROTULO_FATO[f.tipo] ?? f.tipo} · competência {formatarData(f.competencia)}{' '}
                        · {formatarCentavos(f.valorCentavos)}
                      </li>
                    ))
                  )}
                </ul>
              ) : null}
              {e.evidencia ? <p>Evidência: {e.evidencia}</p> : null}
            </div>
          )}
        </Carga>
      ) : null}
    </div>
  );
}

function Corpo({ d, valores, estoque }: { d: Detalhe; valores: boolean; estoque: boolean }) {
  const p = d.pedido;
  const nomeDoItem = (id: string) =>
    d.itens.find((i) => i.id === id)?.produtoNome ?? `item ${idCurto(id)}`;
  return (
    <>
      <p>
        <Etiqueta>{rotuloEstadoPedido(p.estado)}</Etiqueta>{' '}
        <Etiqueta tom="neutro">{rotuloSituacaoEntrega(d.situacaoEntrega)}</Etiqueta>{' '}
        {d.situacaoPagamento ? (
          <Etiqueta tom="neutro">{rotuloSituacaoPagamento(d.situacaoPagamento)}</Etiqueta>
        ) : null}
      </p>
      <p className="nota">
        As situações de entrega e de pagamento vêm do servidor; a tela não as calcula.
      </p>
      <Secao titulo="Dados do pedido">
        <Campos
          itens={[
            ['Origem', rotuloOrigemPedido(p.origem)],
            ['Pedido em', formatarData(p.dataPedido)],
            ['Entrega prevista', formatarData(p.dataEntregaPrevista)],
            ['Modalidade', rotuloModalidade(p.modalidade)],
            ...(p.canal ? ([['Canal', p.canal]] as [string, string][]) : []),
            ...(p.clienteNome !== null || p.clienteContato !== null || p.observacoes !== null
              ? ([
                  ['Cliente', p.clienteNome ?? 'Não informado'],
                  ['Contato', p.clienteContato ?? 'Não informado'],
                  ['Observações', p.observacoes ?? 'Sem observações'],
                ] as [string, string][])
              : []),
          ]}
        />
      </Secao>
      <Secao titulo="Itens">
        <Tabela
          legenda="Itens do pedido"
          linhas={d.itens}
          chave={(i) => i.id}
          colunas={[
            { id: 'prod', titulo: 'Produto', celula: (i) => i.produtoNome },
            { id: 'q', titulo: 'Quantidade', numerica: true, celula: (i) => i.quantidade },
            { id: 'e', titulo: 'Entregue', numerica: true, celula: (i) => i.entregue },
            { id: 'c', titulo: 'Cancelado', numerica: true, celula: (i) => i.cancelado },
            { id: 'd', titulo: 'Devolvido', numerica: true, celula: (i) => i.devolvido },
            ...(valores
              ? [
                  {
                    id: 'pu',
                    titulo: 'Preço unitário',
                    numerica: true,
                    celula: (i: (typeof d.itens)[number]) => dinheiro(i.precoUnitarioCentavos),
                  },
                  {
                    id: 'tt',
                    titulo: 'Total',
                    numerica: true,
                    celula: (i: (typeof d.itens)[number]) => dinheiro(i.totalCentavos),
                  },
                ]
              : []),
          ]}
        />
        {valores ? (
          <p className="nota">
            Faturamento líquido do pedido (servidor): {dinheiro(d.faturamentoLiquidoCentavos)}
            {d.excedenteCentavos ? ` · pago a mais: ${formatarCentavos(d.excedenteCentavos)}` : ''}
          </p>
        ) : null}
      </Secao>
      <Secao titulo="Entregas">
        {d.entregas.length === 0 ? (
          <p className="nota">Nenhuma entrega registrada.</p>
        ) : (
          <Tabela
            legenda="Itens entregues"
            linhas={d.itensEntregues}
            chave={(e) => e.id}
            colunas={[
              {
                id: 'data',
                titulo: 'Data',
                celula: (e) =>
                  formatarData(d.entregas.find((x) => x.id === e.entregaId)?.dataEfetiva),
              },
              { id: 'item', titulo: 'Item', celula: (e) => nomeDoItem(e.pedidoItemId) },
              { id: 'q', titulo: 'Quantidade', numerica: true, celula: (e) => e.quantidade },
              {
                id: 'lote',
                titulo: 'Lote',
                celula: (e) =>
                  e.loteId === null ? (
                    '—'
                  ) : estoque ? (
                    <Link className="link-alvo" para={`/estoque/lote/${e.loteId}`}>
                      #{idCurto(e.loteId)}
                    </Link>
                  ) : (
                    `#${idCurto(e.loteId)}`
                  ),
              },
              ...(valores
                ? [
                    {
                      id: 'v',
                      titulo: 'Valor',
                      numerica: true,
                      celula: (e: (typeof d.itensEntregues)[number]) => dinheiro(e.valorCentavos),
                    },
                  ]
                : []),
            ]}
          />
        )}
        {d.entregas.map((e) => (
          <DetalheDaEntrega key={e.id} id={e.id} nomeDoItem={nomeDoItem} valores={valores} />
        ))}
        {d.entregas.some((e) => e.evidencia) ? (
          <ul className="lista-simples">
            {d.entregas
              .filter((e) => e.evidencia)
              .map((e) => (
                <li key={e.id}>
                  Evidência de {formatarData(e.dataEfetiva)}: {e.evidencia}
                </li>
              ))}
          </ul>
        ) : null}
      </Secao>
      <Secao titulo="Reservas de estoque">
        {d.reservas.length === 0 ? (
          <p className="nota">Nenhuma reserva.</p>
        ) : (
          <Tabela
            legenda="Reservas do pedido"
            linhas={d.reservas}
            chave={(r) => r.id}
            colunas={[
              { id: 'i', titulo: 'Item', celula: (r) => nomeDoItem(r.pedidoItemId) },
              {
                id: 'q',
                titulo: 'Reservado',
                numerica: true,
                celula: (r) => formatarMilesimos(r.quantidadeMilesimos, 'un'),
              },
              {
                id: 'r',
                titulo: 'Restante',
                numerica: true,
                celula: (r) => formatarMilesimos(r.restanteMilesimos, 'un'),
              },
              { id: 'e', titulo: 'Estado', celula: (r) => r.estado },
            ]}
          />
        )}
      </Secao>
      <Secao titulo="Devoluções e ocorrências de entrega">
        {d.devolucoes.length === 0 && d.ocorrencias.length === 0 ? (
          <p className="nota">Nenhuma devolução nem ocorrência.</p>
        ) : (
          <ul className="lista-simples">
            {d.devolucoes.map((x) => (
              <li key={x.id}>
                Devolução de {x.quantidade} un em {formatarData(x.dataEfetiva)} ({x.tipo}, destino{' '}
                {x.destinoFisico}){x.motivo ? ` — ${x.motivo}` : ''}
              </li>
            ))}
            {d.ocorrencias.map((x) => (
              <li key={x.id}>
                Ocorrência de {formatarData(x.dataEfetiva)} ({x.estado})
                {valores
                  ? ` · valor relatado (não confirmado): ${dinheiro(x.valorRelatadoCentavos) as string}`
                  : ''}
                {x.motivo ? ` — ${x.motivo}` : ''}
              </li>
            ))}
          </ul>
        )}
      </Secao>
      <Secao titulo="Compromissos do pedido">
        {d.compromissos.length === 0 ? (
          <p className="nota">Nenhum compromisso.</p>
        ) : (
          <ul className="lista-simples">
            {d.compromissos.map((c) => (
              <li key={c.id}>
                <strong>{c.tipo}</strong> · {c.responsavel} ·{' '}
                {c.prazo ? `prazo ${formatarData(c.prazo)}` : 'sem prazo definido'} · {c.estado}
                {c.descricao ? <span className="nota"> — {c.descricao}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </Secao>
    </>
  );
}

function Conteudo({ id }: { id: string }) {
  const { sessao } = useSessaoAtiva();
  const validar = useMemo(() => criarValidadorPedido(sessao.perfil), [sessao.perfil]);
  const { estado, recarregar } = useConsulta(`/api/pedidos/${id}`, validar);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando o pedido">
      {(d) => (
        <Corpo
          d={d}
          valores={pode(sessao, 'pedidos:valores')}
          estoque={pode(sessao, 'estoque:ler')}
        />
      )}
    </Carga>
  );
}

export function PedidoDetalhe({ id }: { id: string }) {
  const { sessao } = useSessaoAtiva();
  return (
    <>
      <Voltar para="/pedidos" rotulo="Voltar aos pedidos" />
      <h1>Pedido #{idCurto(id)}</h1>
      <PortaoProtecao restrito={!veDadosDeCliente(sessao.perfil)}>
        <Conteudo id={id} />
      </PortaoProtecao>
    </>
  );
}
