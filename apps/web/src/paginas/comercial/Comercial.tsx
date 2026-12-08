import { useConsulta } from '../../api/useConsulta';
import { validarInteligenciaComercial } from '../../api/validadoresConclusao';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { CORES_GRAFICO, GraficoDeBarras } from '../../componentes/Grafico';
import { formatarCentavos, formatarPontosBase } from '../../formato/centavos';

const SITUACAO: Readonly<Record<string, { texto: string; tom: 'sucesso' | 'atencao' | 'neutro' }>> =
  {
    atingida: { texto: 'Meta atingida', tom: 'sucesso' },
    no_ritmo: { texto: 'No ritmo', tom: 'sucesso' },
    abaixo_do_ritmo: { texto: 'Abaixo do ritmo', tom: 'atencao' },
    nao_iniciada: { texto: 'Ainda não começou', tom: 'neutro' },
  };

/**
 * Inteligência comercial (só a proprietária / quem lê financeiro). Todos os números vêm calculados
 * pelo servidor por contagem e soma dos registros — sem IA. Cada bloco diz se é contagem direta,
 * estimativa ou apenas coincidência de datas; campanhas nunca recebem venda "atribuída" sem prova.
 */
export function Comercial() {
  const { estado, recarregar } = useConsulta(
    '/api/comercial/inteligencia',
    validarInteligenciaComercial,
  );
  return (
    <>
      <h1>Inteligência comercial</h1>
      <p className="nota">
        Contas feitas pelo sistema a partir dos pedidos, metas e estoque já registrados (sem IA).
        Para agir, use o <Link para="/informar">Informar</Link> ou converse com o{' '}
        <Link para="/conselho/vendas">Estrategista</Link>: tudo passa pela Central de Aprovações.
      </p>
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando inteligência comercial">
        {(d) => (
          <>
            <Secao titulo="Produtos que saem juntos (contagem direta)">
              {d.vendas.aviso ? <p className="nota">{d.vendas.aviso}</p> : null}
              {d.vendas.combos.length === 0 ? (
                <EstadoVazio>Ainda não há pedidos suficientes para sugerir combos.</EstadoVazio>
              ) : (
                <ul aria-label="Combos sugeridos" className="lista-simples">
                  {d.vendas.combos.map((c) => (
                    <li key={c.nomes.join('+')}>
                      {c.nomes.join(' + ')}: juntos em {c.pedidosJuntos} pedidos
                    </li>
                  ))}
                </ul>
              )}
              {d.vendas.vendaCruzada.length > 0 ? (
                <ul aria-label="Venda cruzada" className="lista-simples">
                  {d.vendas.vendaCruzada.slice(0, 5).map((c) => (
                    <li key={`${c.nome}>${c.nomeOferta}`}>
                      Quem leva {c.nome} costuma levar {c.nomeOferta} (
                      {c.confiancaPb === null ? '—' : formatarPontosBase(c.confiancaPb)} dos
                      pedidos)
                    </li>
                  ))}
                </ul>
              ) : null}
              {d.vendas.upsell.length > 0 ? (
                <>
                  <p className="nota">
                    <Etiqueta tom="neutro">Estimativa</Etiqueta> Sugestões de produto da mesma
                    categoria com preço maior; não é garantia de aceitação.
                  </p>
                  <ul aria-label="Upsell" className="lista-simples">
                    {d.vendas.upsell.map((c) => (
                      <li key={`${c.nome}>${c.nomeOferta}`}>
                        De {c.nome} para {c.nomeOferta} (+{formatarCentavos(c.diferencaCentavos)})
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </Secao>

            <Secao titulo="Recompra e retenção (contagem direta)">
              <p>
                {d.recompra.clientesRecorrentes} de {d.recompra.clientesComPedido} clientes com
                pedido voltaram a comprar
                {d.recompra.retencaoPb === null
                  ? '.'
                  : ` (${formatarPontosBase(d.recompra.retencaoPb)}).`}{' '}
                {d.recompra.intervaloMedioDias === null
                  ? 'Ainda não há intervalo médio entre pedidos.'
                  : `Intervalo médio entre pedidos: ${d.recompra.intervaloMedioDias} dias.`}{' '}
                {d.recompra.emAtraso} cliente(s) passaram da data esperada de recompra.
              </p>
            </Secao>

            <Secao titulo="Ritmo de vendas × meta">
              {d.ritmoMeta.length === 0 ? (
                <EstadoVazio>Nenhuma meta de faturamento ou vendas em andamento.</EstadoVazio>
              ) : (
                <>
                  <GraficoDeBarras
                    titulo="Realizado, previsto até hoje e projeção"
                    dados={d.ritmoMeta.map((m) => ({
                      nome: m.nome,
                      realizado: m.realizado,
                      previsto: m.previstoAteHoje,
                      projecao: m.projecaoLinear ?? 0,
                    }))}
                    series={[
                      { chave: 'realizado', rotulo: 'Realizado', cor: CORES_GRAFICO.verde },
                      {
                        chave: 'previsto',
                        rotulo: 'Previsto até hoje',
                        cor: CORES_GRAFICO.amarelo,
                      },
                      {
                        chave: 'projecao',
                        rotulo: 'Projeção (estimativa)',
                        cor: CORES_GRAFICO.rosa,
                      },
                    ]}
                  />
                  <ul aria-label="Situação das metas" className="lista-simples">
                    {d.ritmoMeta.map((m) => (
                      <li key={m.metaId}>
                        {m.nome}:{' '}
                        <Etiqueta tom={SITUACAO[m.situacao]?.tom ?? 'neutro'}>
                          {SITUACAO[m.situacao]?.texto ?? m.situacao}
                        </Etiqueta>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Secao>

            <Secao titulo="Estoque pronto com margem conhecida">
              {d.oportunidades.length === 0 ? (
                <EstadoVazio>Nenhum produto pronto disponível no estoque.</EstadoVazio>
              ) : (
                <ul aria-label="Oportunidades de estoque" className="lista-simples">
                  {d.oportunidades.map((o) => (
                    <li key={o.produtoId}>
                      {o.nome}: {o.livreUnidades} unidades livres,{' '}
                      {o.margemBrutaPb === null
                        ? 'margem ainda desconhecida'
                        : `margem bruta ${formatarPontosBase(o.margemBrutaPb)}`}
                    </li>
                  ))}
                </ul>
              )}
            </Secao>

            <Secao titulo="Campanhas (coincidência de datas, não prova)">
              {d.campanhas.length === 0 ? (
                <EstadoVazio>Nenhuma campanha com data prevista.</EstadoVazio>
              ) : (
                <>
                  <GraficoDeBarras
                    titulo="Pedidos antes e depois de cada campanha"
                    dados={d.campanhas.map((c) => ({
                      nome: c.titulo,
                      antes: c.pedidosAntes,
                      depois: c.pedidosDepois,
                    }))}
                    series={[
                      { chave: 'antes', rotulo: 'Antes', cor: CORES_GRAFICO.marrom },
                      { chave: 'depois', rotulo: 'Depois', cor: CORES_GRAFICO.verde },
                    ]}
                  />
                  <ul aria-label="Vendas comprovadas por campanha" className="lista-simples">
                    {d.campanhas.map((c) => (
                      <li key={c.id}>
                        {c.titulo}:{' '}
                        {c.pedidosComEvidencia > 0
                          ? `${c.pedidosComEvidencia} pedido(s) com origem comprovada, ${formatarCentavos(c.vendasAtribuidasCentavos)}`
                          : 'nenhuma venda comprovada (sem cupom, referência ou link registrado)'}
                      </li>
                    ))}
                  </ul>
                  <p className="nota">
                    {d.campanhas[0]!.leitura} Para comprovar, use{' '}
                    <Link para="/informar?form=pedido_origem">Registrar a origem de um pedido</Link>
                    .
                  </p>
                </>
              )}
            </Secao>
          </>
        )}
      </Carga>
    </>
  );
}
