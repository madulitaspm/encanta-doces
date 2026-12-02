import { useConsulta } from '../../api/useConsulta';
import { validarLucro, type MedidaLucro, type ProdutoLucro } from '../../api/validadorLucro';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio, SemInformacao } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { formatarCentavos } from '../../formato/centavos';

const pct = (pb: number) => `${(pb / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

/** Medida do servidor: indisponível mostra o que falta; nunca zero. */
function Valor({ m, formatar }: { m: MedidaLucro; formatar: (n: number) => string }) {
  if (m.valor === null)
    return m.faltantes.length ? (
      <SemInformacao motivo={`falta: ${m.faltantes.join(', ')}`} />
    ) : (
      <SemInformacao />
    );
  return (
    <>
      {formatar(m.valor)}
      {m.disponibilidade === 'estimado' ? <Etiqueta tom="atencao">estimado</Etiqueta> : null}
    </>
  );
}

/**
 * Precificação (Q7): custo de produção, margem de contribuição, lucro estimado e markup são
 * medidas DISTINTAS, calculadas no servidor (custo médio ponderado; reposição como complemento).
 * A tela só apresenta; não calcula nem altera preço (preço muda por proposta individual na Central).
 */
export function Precificacao() {
  const { estado, recarregar } = useConsulta('/api/precificacao/lucro', validarLucro);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando precificação">
      {(l) => (
        <>
          <h1>Precificação</h1>
          <p className="nota">
            Referência de custo: média ponderada do estoque; o custo de reposição é mostrado ao
            lado. Valor desconhecido aparece como “Sem informação” e nunca é tratado como zero.
            Faturamento, caixa, margem, markup e lucro são coisas diferentes.
          </p>
          <Secao titulo={`Aumentos de custo acima de ${pct(l.limiteAlertaPb)}`}>
            {l.alertas.length === 0 ? (
              <EstadoVazio>Nenhum insumo com custo de reposição acima do limite.</EstadoVazio>
            ) : (
              <ul className="lista-simples">
                {l.alertas.map((a) => (
                  <li key={a.insumoId}>
                    <strong>{a.nome}</strong>: reposição {pct(a.variacaoPb)} acima do custo médio.
                    Considere propor novo preço dos produtos que usam este insumo (a decisão é sua,
                    na Central de aprovações).
                  </li>
                ))}
              </ul>
            )}
          </Secao>
          <Secao titulo="Produtos">
            {l.produtos.length === 0 ? (
              <EstadoVazio>Nenhum produto com receita vigente.</EstadoVazio>
            ) : (
              <Tabela<ProdutoLucro>
                legenda="Custo, margem e lucro por unidade"
                linhas={l.produtos}
                chave={(p) => p.id}
                colunas={[
                  { id: 'n', titulo: 'Produto', celula: (p) => p.nome },
                  {
                    id: 'p',
                    titulo: 'Preço',
                    numerica: true,
                    celula: (p) => formatarCentavos(p.precoCentavos),
                  },
                  {
                    id: 'c',
                    titulo: 'Custo de produção (médio)',
                    numerica: true,
                    celula: (p) => <Valor m={p.custoProducao} formatar={formatarCentavos} />,
                  },
                  {
                    id: 'r',
                    titulo: 'Custo de reposição',
                    numerica: true,
                    celula: (p) =>
                      p.custoReposicaoCentavos === null ? (
                        <SemInformacao />
                      ) : (
                        formatarCentavos(p.custoReposicaoCentavos)
                      ),
                  },
                  {
                    id: 'mc',
                    titulo: 'Margem de contribuição',
                    numerica: true,
                    celula: (p) => (
                      <>
                        <Valor m={p.margemContribuicao} formatar={formatarCentavos} />{' '}
                        {p.margemContribuicaoPb.valor !== null ? (
                          <span>({pct(p.margemContribuicaoPb.valor)})</span>
                        ) : null}
                      </>
                    ),
                  },
                  {
                    id: 'l',
                    titulo: 'Lucro estimado',
                    numerica: true,
                    celula: (p) => <Valor m={p.lucroEstimado} formatar={formatarCentavos} />,
                  },
                  {
                    id: 'ml',
                    titulo: 'Margem de lucro estimada',
                    numerica: true,
                    celula: (p) => <Valor m={p.margemLucroPb} formatar={pct} />,
                  },
                  {
                    id: 'mk',
                    titulo: 'Markup',
                    numerica: true,
                    celula: (p) => <Valor m={p.markupPb} formatar={pct} />,
                  },
                ]}
              />
            )}
          </Secao>
        </>
      )}
    </Carga>
  );
}
