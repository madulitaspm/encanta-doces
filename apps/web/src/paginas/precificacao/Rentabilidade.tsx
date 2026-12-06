import { useState, type FormEvent } from 'react';
import { Link } from '../../app/roteador';
import { useConsulta } from '../../api/useConsulta';
import {
  validarLucro,
  validarMix,
  type LinhaRanking,
  type Lucro,
  type ProdutoLucro,
  type ResultadoMix,
} from '../../api/validadorLucro';
import { Botao } from '../../componentes/Botao';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao } from '../../componentes/Secao';
import { Tabela } from '../../componentes/Tabela';
import { EstadoVazio, SemInformacao } from '../../componentes/estados';
import { formatarCentavos, formatarPontosBase, inteiroDe } from '../../formato/centavos';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const valorOuSem = (n: number | null, f: (n: number) => string, motivo?: string) =>
  n === null ? <SemInformacao {...(motivo ? { motivo } : {})} /> : f(n);

/** D15.5 — o que já foi configurado e o que falta; nada é preenchido por padrão. */
function ParametrosFinanceiros({ l }: { l: Lucro }) {
  if (l.parametros.length === 0) return null;
  const faltam = l.parametros.filter((p) => !p.configurado);
  return (
    <Secao titulo="Configurações financeiras (Q7)">
      <p className="nota">
        Sem estas informações o sistema não calcula lucro líquido nem ponto de equilíbrio: o
        indicador fica indisponível, nunca com valor inventado. Quem decide e altera os valores é
        você, pela Central de aprovações.
      </p>
      <ul className="lista-simples">
        {l.parametros.map((p) => (
          <li key={p.id}>
            {p.rotulo}:{' '}
            {p.configurado ? (
              <Etiqueta tom="sucesso">configurado</Etiqueta>
            ) : (
              <Etiqueta tom="atencao">Não configurado</Etiqueta>
            )}
          </li>
        ))}
      </ul>
      <p>
        <Link para="/informar?form=parametros">
          {faltam.length > 0 ? 'Configurar parâmetros' : 'Alterar parâmetros'}
        </Link>
      </p>
    </Secao>
  );
}

/** D15.3 — ranking pelo custo histórico das entregas; cada indicador é distinto. */
function Ranking({ l }: { l: Lucro }) {
  return (
    <>
      <p className="nota">
        Base: entregas confirmadas, com o custo da época preservado. Lucro bruto e margem de
        contribuição <strong>não são lucro líquido</strong> (o líquido depende das despesas fixas
        por competência). Produto sem custo registrado fica “sem informação”, nunca com lucro zero.
      </p>
      {l.ranking.length === 0 ? (
        <EstadoVazio>Nenhuma entrega no período.</EstadoVazio>
      ) : (
        <Tabela<LinhaRanking>
          legenda="Rentabilidade por produto"
          linhas={l.ranking}
          chave={(r) => r.produtoId}
          colunas={[
            { id: 'p', titulo: 'Produto', celula: (r) => r.nome },
            { id: 'q', titulo: 'Quantidade vendida', numerica: true, celula: (r) => r.quantidade },
            {
              id: 'f',
              titulo: 'Faturamento',
              numerica: true,
              celula: (r) =>
                valorOuSem(r.receitaCentavos, formatarCentavos, r.semInformacao ?? undefined),
            },
            {
              id: 'c',
              titulo: 'Custo histórico',
              numerica: true,
              celula: (r) =>
                valorOuSem(r.custoCentavos, formatarCentavos, r.semInformacao ?? undefined),
            },
            {
              id: 'lb',
              titulo: 'Lucro bruto',
              numerica: true,
              celula: (r) => (
                <>
                  {valorOuSem(r.lucroBrutoCentavos, formatarCentavos)}
                  {r.margemBrutaPb !== null ? (
                    <span> ({formatarPontosBase(r.margemBrutaPb)})</span>
                  ) : null}
                </>
              ),
            },
            {
              id: 'mc',
              titulo: 'Margem de contribuição',
              numerica: true,
              celula: (r) =>
                valorOuSem(
                  r.margemContribuicaoCentavos,
                  formatarCentavos,
                  r.margemContribuicaoFaltantes.length
                    ? `falta: ${r.margemContribuicaoFaltantes.join(', ')}`
                    : undefined,
                ),
            },
            {
              id: 'v',
              titulo: 'Custo de hoje × histórico',
              numerica: true,
              celula: (r) => valorOuSem(r.variacaoCustoPb, formatarPontosBase),
            },
          ]}
        />
      )}
    </>
  );
}

/** Lucro estimado por unidade (custos de HOJE): aparece à parte, para não se confundir com o histórico. */
function LucroPorUnidade({ produtos }: { produtos: readonly ProdutoLucro[] }) {
  if (produtos.length === 0) return null;
  return (
    <Tabela<ProdutoLucro>
      legenda="Lucro estimado por unidade (custos de hoje)"
      linhas={produtos}
      chave={(p) => p.id}
      colunas={[
        { id: 'p', titulo: 'Produto', celula: (p) => p.nome },
        {
          id: 'l',
          titulo: 'Lucro estimado por unidade (custos de hoje)',
          numerica: true,
          celula: (p) =>
            p.lucroEstimado.valor === null ? (
              <SemInformacao
                {...(p.lucroEstimado.faltantes.length
                  ? { motivo: `falta: ${p.lucroEstimado.faltantes.join(', ')}` }
                  : {})}
              />
            ) : (
              formatarCentavos(p.lucroEstimado.valor)
            ),
        },
        {
          id: 'e',
          titulo: 'Equilíbrio hipotético (só este produto)',
          numerica: true,
          celula: (p) =>
            p.equilibrio.disponivel ? (
              `${p.equilibrio.unidades} un. · ${formatarCentavos(p.equilibrio.faturamentoCentavos)}`
            ) : (
              <SemInformacao motivo={p.equilibrio.motivo} />
            ),
        },
      ]}
    />
  );
}

/** D15.2 — equilíbrio empresarial por mix (histórico real ou cenário informado agora; nada é gravado). */
function EquilibrioPorMix({
  produtos,
  periodo,
}: {
  produtos: readonly ProdutoLucro[];
  periodo: { inicio: string | null; fim: string | null };
}) {
  const { cliente } = useSessaoAtiva();
  const [origem, setOrigem] = useState<'historico' | 'cenario'>('historico');
  const [pesos, setPesos] = useState<Record<string, string>>({});
  const [resultado, setResultado] = useState<ResultadoMix | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function calcular(e: FormEvent) {
    e.preventDefault();
    setResultado(null);
    let corpo: Record<string, unknown>;
    if (origem === 'historico') {
      corpo = {
        origem,
        ...(periodo.inicio ? { inicio: periodo.inicio } : {}),
        ...(periodo.fim ? { fim: periodo.fim } : {}),
      };
    } else {
      const itens = Object.entries(pesos)
        .filter(([, v]) => v.trim() !== '')
        .map(([produto_id, v]) => ({ produto_id, peso: inteiroDe(v) }));
      if (itens.length === 0 || itens.some((i) => !Number.isInteger(i.peso) || i.peso <= 0))
        return setErro('Informe a proporção (número inteiro positivo) de ao menos um produto.');
      corpo = { origem, itens };
    }
    setErro(null);
    try {
      setResultado(await cliente.enviar('/api/simulacoes/equilibrio-mix', corpo, validarMix));
    } catch {
      setErro('Não foi possível calcular agora.');
    }
  }

  return (
    <Secao titulo="Ponto de equilíbrio da empresa (por mix de produtos)">
      <p className="nota">
        Diferente do equilíbrio hipotético de um produto: aqui as despesas fixas do mês entram{' '}
        <strong>uma só vez</strong> e o mix vem das suas vendas reais no período ou de um cenário
        que você informar. Nada é gravado e nenhuma proporção é inventada.
      </p>
      <form noValidate onSubmit={calcular} aria-label="Equilíbrio por mix">
        <div className="campo">
          <label htmlFor="mix-origem">Composição das vendas</label>
          <select
            id="mix-origem"
            value={origem}
            onChange={(e) => setOrigem(e.target.value === 'cenario' ? 'cenario' : 'historico')}
          >
            <option value="historico">Vendas reais do período filtrado acima</option>
            <option value="cenario">Cenário informado por mim</option>
          </select>
        </div>
        {origem === 'cenario' ? (
          <fieldset>
            <legend>Proporção de cada produto (número inteiro; em branco = fora do mix)</legend>
            {produtos.map((p) => (
              <div className="campo" key={p.id}>
                <label htmlFor={`mix-${p.id}`}>{p.nome}</label>
                <input
                  id={`mix-${p.id}`}
                  inputMode="numeric"
                  value={pesos[p.id] ?? ''}
                  onChange={(e) => setPesos({ ...pesos, [p.id]: e.target.value })}
                />
              </div>
            ))}
          </fieldset>
        ) : null}
        {erro ? (
          <p className="campo-erro" role="alert">
            {erro}
          </p>
        ) : null}
        <Botao type="submit">Calcular equilíbrio da empresa</Botao>
      </form>
      {resultado ? (
        <div role="status">
          {!resultado.disponivel ? (
            <>
              <p>Indisponível por enquanto:</p>
              <ul className="lista-simples">
                {resultado.motivos.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <p>
                Para cobrir {formatarCentavos(resultado.despesasFixasCentavos)} de despesas fixas
                por mês: <strong>{resultado.unidadesTotais} unidades</strong> e{' '}
                <strong>{formatarCentavos(resultado.faturamentoCentavos)}</strong> de faturamento.
              </p>
              <Tabela
                legenda="Equilíbrio por produto no mix"
                linhas={resultado.porProduto}
                chave={(p) => p.produtoId}
                colunas={[
                  { id: 'n', titulo: 'Produto', celula: (p) => p.nome },
                  { id: 'w', titulo: 'Proporção', numerica: true, celula: (p) => p.peso },
                  { id: 'u', titulo: 'Unidades', numerica: true, celula: (p) => p.unidades },
                  {
                    id: 'f',
                    titulo: 'Faturamento',
                    numerica: true,
                    celula: (p) => formatarCentavos(p.faturamentoCentavos),
                  },
                ]}
              />
            </>
          )}
          <p className="nota">Simulação: nada foi gravado.</p>
        </div>
      ) : null}
    </Secao>
  );
}

/** Rentabilidade e equilíbrio (D15): tudo calculado no servidor; a tela só filtra e apresenta. */
export function Rentabilidade() {
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [aplicado, setAplicado] = useState({ inicio: '', fim: '' });
  const [erro, setErro] = useState<string | null>(null);
  const params = new URLSearchParams();
  if (aplicado.inicio) params.set('inicio', aplicado.inicio);
  if (aplicado.fim) params.set('fim', aplicado.fim);
  const caminho = `/api/precificacao/lucro${params.size ? `?${params}` : ''}`;
  const { estado, recarregar } = useConsulta(caminho, validarLucro);

  function aplicar(e: FormEvent) {
    e.preventDefault();
    if ((inicio && !DATA.test(inicio)) || (fim && !DATA.test(fim)))
      return setErro('Use datas completas (AAAA-MM-DD).');
    if (inicio && fim && inicio > fim)
      return setErro('A data inicial não pode ser depois da final.');
    setErro(null);
    setAplicado({ inicio, fim });
  }

  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando rentabilidade">
      {(l) => (
        <>
          <ParametrosFinanceiros l={l} />
          <Secao titulo="Ranking de rentabilidade (histórico das entregas)">
            <form
              noValidate
              onSubmit={aplicar}
              aria-label="Período do ranking"
              className="grupo-filtros"
            >
              <label htmlFor="rank-inicio">Entregas de</label>
              <input
                id="rank-inicio"
                type="date"
                value={inicio}
                onChange={(e) => setInicio(e.target.value)}
              />
              <label htmlFor="rank-fim">até</label>
              <input
                id="rank-fim"
                type="date"
                value={fim}
                onChange={(e) => setFim(e.target.value)}
              />
              <Botao type="submit">Filtrar período</Botao>
            </form>
            {erro ? (
              <p className="campo-erro" role="alert">
                {erro}
              </p>
            ) : null}
            <Ranking l={l} />
            <LucroPorUnidade produtos={l.produtos} />
          </Secao>
          <EquilibrioPorMix produtos={l.produtos} periodo={l.periodo} />
        </>
      )}
    </Carga>
  );
}
