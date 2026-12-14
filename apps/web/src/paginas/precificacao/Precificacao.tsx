import { useState, type FormEvent } from 'react';
import { Botao } from '../../componentes/Botao';
import { Link } from '../../app/roteador';
import { obj, inteiro, textoOuNulo } from '../../api/validadores';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { centavosDeReais, inteiroDe } from '../../formato/centavos';
import { useConsulta } from '../../api/useConsulta';
import { validarLucro, type MedidaLucro, type ProdutoLucro } from '../../api/validadorLucro';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio, SemInformacao } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { formatarCentavos, formatarPontosBase as pct } from '../../formato/centavos';
import { HistoricoPrecosInsumo } from './HistoricoPrecosInsumo';
import { Rentabilidade } from './Rentabilidade';
import { Receitas } from '../receitas/Receitas';
import { Subabas } from '../../componentes/Subabas';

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

interface Simulacao {
  bloqueada: boolean;
  motivo: string | null;
  contribuicaoTotal: number | null;
  perda: number | null;
  decisao: string | null;
}
const validarSimulacao = (b: unknown): Simulacao => {
  const o = obj(b);
  const bloqueada = o.oferta_definitiva === 'bloqueada';
  return {
    bloqueada,
    motivo: textoOuNulo(o.motivo ?? null),
    contribuicaoTotal: bloqueada ? null : inteiro(o.contribuicaoTotalCentavos),
    perda: bloqueada ? null : inteiro(o.perdaEstimadaCentavos),
    decisao: textoOuNulo(o.decisao ?? null),
  };
};

/** Simulação de promoção (sem gravação): o cálculo é do servidor; esta tela só pergunta e mostra. */
function SimuladorDePromocao({ produtos }: { produtos: readonly ProdutoLucro[] }) {
  const { cliente } = useSessaoAtiva();
  const [produto, setProduto] = useState('');
  const [preco, setPreco] = useState('');
  const [quantidade, setQuantidade] = useState('');
  const [resultado, setResultado] = useState<Simulacao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  async function simular(e: FormEvent) {
    e.preventDefault();
    setResultado(null);
    const centavos = centavosDeReais(preco);
    const q = inteiroDe(quantidade);
    if (!produto || centavos === null || !Number.isInteger(q) || q <= 0)
      return setErro('Escolha o produto, informe o preço promocional e a quantidade (inteira).');
    setErro(null);
    try {
      setResultado(
        await cliente.enviar(
          '/api/simulacoes/promocao',
          { produto_id: produto, preco_promocional_centavos: centavos, quantidade: q },
          validarSimulacao,
        ),
      );
    } catch {
      setErro('Não foi possível simular agora.');
    }
  }
  return (
    <Secao titulo="Simular promoção (nada é gravado)">
      <form noValidate onSubmit={simular} aria-label="Simular promoção">
        <div className="campo">
          <label htmlFor="sim-produto">Produto</label>
          <select id="sim-produto" value={produto} onChange={(e) => setProduto(e.target.value)}>
            <option value="">Selecione…</option>
            {produtos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="sim-preco">Preço promocional (R$)</label>
          <input
            id="sim-preco"
            value={preco}
            onChange={(e) => setPreco(e.target.value)}
            inputMode="decimal"
          />
        </div>
        <div className="campo">
          <label htmlFor="sim-qtd">Quantidade de unidades</label>
          <input
            id="sim-qtd"
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
            inputMode="numeric"
          />
        </div>
        {erro ? (
          <p className="campo-erro" role="alert">
            {erro}
          </p>
        ) : null}
        <Botao type="submit">Simular</Botao>
      </form>
      {resultado ? (
        <div role="status">
          {resultado.bloqueada ? (
            <p>
              Sem dados suficientes para simular:{' '}
              {resultado.motivo ?? 'custo ou parâmetros desconhecidos'}.
            </p>
          ) : (
            <>
              <p>Contribuição total estimada: {formatarCentavos(resultado.contribuicaoTotal)}</p>
              {resultado.perda ? <p>Perda estimada: {formatarCentavos(resultado.perda)}</p> : null}
              <p>{resultado.decisao}</p>
            </>
          )}
          <p className="nota">Simulação: nada foi gravado nem executado.</p>
        </div>
      ) : null}
    </Secao>
  );
}

/**
 * Precificação (Q7): custo de produção, margem de contribuição, lucro estimado e markup são
 * medidas DISTINTAS, calculadas no servidor (custo médio ponderado; reposição como complemento).
 * A tela só apresenta; não calcula nem altera preço (preço muda por proposta individual na Central).
 */
function VisaoGeral({ l }: { l: ReturnType<typeof validarLucro> }) {
  return (
    <>
      <Secao titulo={`Aumentos de custo acima de ${pct(l.limiteAlertaPb)}`}>
        {l.alertas.length === 0 ? (
          <EstadoVazio>Nenhum insumo com custo de reposição acima do limite.</EstadoVazio>
        ) : (
          <ul className="lista-simples">
            {l.alertas.map((a) => (
              <li key={a.insumoId}>
                <strong>{a.nome}</strong>: reposição {pct(a.variacaoPb)} acima do custo médio.
                Considere propor novo preço dos produtos que usam este insumo (a decisão é sua, na
                Central de aprovações).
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
                id: 'a',
                titulo: 'Ação',
                celula: (p) => (
                  <Link para={`/informar?form=preco_produto&alvo=${p.id}`}>Propor novo preço</Link>
                ),
              },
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
  );
}

export function Precificacao() {
  const [aba, setAba] = useState('visao');
  const { estado, recarregar } = useConsulta('/api/precificacao/lucro', validarLucro);
  return (
    <>
      <h1>Precificação</h1>
      <p className="nota">
        Referência de custo: média ponderada do estoque; o custo de reposição é mostrado ao lado.
        Valor desconhecido aparece como “Sem informação” e nunca é tratado como zero. Faturamento,
        caixa, margem, markup e lucro são coisas diferentes.
      </p>
      <Subabas
        rotulo="Áreas da precificação"
        ativa={aba}
        aoMudar={setAba}
        abas={[
          {
            id: 'visao',
            titulo: 'Visão geral',
            conteudo: (
              <Carga estado={estado} recarregar={recarregar} rotulo="Carregando precificação">
                {(l) => <VisaoGeral l={l} />}
              </Carga>
            ),
          },
          {
            id: 'calculadora',
            titulo: 'Calculadora de preços',
            conteudo: (
              <Carga estado={estado} recarregar={recarregar} rotulo="Carregando a calculadora">
                {(l) => (
                  <>
                    <Rentabilidade />
                    <SimuladorDePromocao produtos={l.produtos} />
                  </>
                )}
              </Carga>
            ),
          },
          {
            id: 'fichas',
            titulo: 'Processos e fichas',
            conteudo: (
              <>
                <Receitas embutida="Processos e fichas" />
                <HistoricoPrecosInsumo />
              </>
            ),
          },
        ]}
      />
    </>
  );
}
