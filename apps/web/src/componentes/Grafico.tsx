import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Tabela } from './Tabela';

/**
 * Gráfico de barras (Recharts, MIT) nas cores da Encanta Doces. SÓ desenha números que a tela já
 * recebeu calculados pelo servidor: nada é somado, projetado ou estimado aqui. Todo gráfico tem uma
 * tabela equivalente (alternativa acessível) e um rótulo textual.
 */
export interface SerieDoGrafico {
  chave: string;
  rotulo: string;
  cor: string;
}
export type PontoDoGrafico = { nome: string } & Record<string, string | number>;

export const CORES_GRAFICO = {
  verde: 'var(--marca)',
  rosa: 'var(--g-vendas)',
  amarelo: 'var(--g-precificacao)',
  marrom: 'var(--tinta)',
} as const;

const formatarValor = (v: unknown, f: (n: number) => string): string =>
  typeof v === 'number' ? f(v) : String(v ?? '');

export function GraficoDeBarras({
  titulo,
  dados,
  series,
  formatar = (n) => String(n),
}: {
  titulo: string;
  dados: readonly PontoDoGrafico[];
  series: readonly SerieDoGrafico[];
  formatar?: (n: number) => string;
}) {
  return (
    <figure className="grafico">
      <figcaption>{titulo}</figcaption>
      <div
        role="img"
        aria-label={`${titulo}. A tabela abaixo traz os mesmos números.`}
        style={{ height: 240 }}
      >
        <ResponsiveContainer
          width="100%"
          height="100%"
          initialDimension={{ width: 480, height: 240 }}
        >
          <BarChart data={[...dados]} margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--contorno-sutil)" />
            <XAxis
              dataKey="nome"
              tick={{ fill: 'var(--tinta)', fontSize: 12 }}
              stroke="var(--contorno)"
            />
            <YAxis
              tick={{ fill: 'var(--tinta)', fontSize: 12 }}
              tickFormatter={(v) => formatarValor(v, formatar)}
              stroke="var(--contorno)"
              width={64}
            />
            <Tooltip
              formatter={(v) => formatarValor(v, formatar)}
              contentStyle={{
                background: 'var(--superficie)',
                border: '2px solid var(--contorno)',
                color: 'var(--tinta)',
              }}
              labelStyle={{ color: 'var(--tinta)', fontWeight: 700 }}
              itemStyle={{ color: 'var(--tinta)' }}
            />
            {/* Texto da legenda sempre na tinta do tema (a cor da série vai só no marcador). */}
            <Legend
              formatter={(valor) => <span style={{ color: 'var(--tinta)' }}>{String(valor)}</span>}
            />
            {series.map((s) => (
              <Bar
                key={s.chave}
                dataKey={s.chave}
                name={s.rotulo}
                fill={s.cor}
                stroke="var(--tinta)"
                strokeWidth={1}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details>
        <summary>Ver os números em tabela</summary>
        <Tabela
          legenda={`${titulo} (tabela)`}
          chave={(l) => l.nome}
          linhas={dados}
          colunas={[
            { id: 'nome', titulo: 'Item', celula: (l) => l.nome },
            ...series.map((s) => ({
              id: s.chave,
              titulo: s.rotulo,
              numerica: true,
              celula: (l: PontoDoGrafico) => formatarValor(l[s.chave], formatar),
            })),
          ]}
        />
      </details>
    </figure>
  );
}
