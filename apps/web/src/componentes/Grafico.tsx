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
  verde: '#2f6b57',
  rosa: '#c8475f',
  amarelo: '#d9a441',
  marrom: '#4b2e1f',
} as const;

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
            <CartesianGrid strokeDasharray="3 3" stroke="#e7cdb3" />
            <XAxis dataKey="nome" tick={{ fill: '#4b2e1f', fontSize: 12 }} />
            <YAxis
              tick={{ fill: '#4b2e1f', fontSize: 12 }}
              tickFormatter={(v) => formatar(Number(v))}
              width={64}
            />
            <Tooltip formatter={(v) => formatar(Number(v))} />
            <Legend />
            {series.map((s) => (
              <Bar
                key={s.chave}
                dataKey={s.chave}
                name={s.rotulo}
                fill={s.cor}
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
              celula: (l: PontoDoGrafico) => formatar(Number(l[s.chave] ?? 0)),
            })),
          ]}
        />
      </details>
    </figure>
  );
}
