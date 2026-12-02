import { Link } from '../../../app/roteador';
import { CartaoIndicador } from '../../../componentes/CartaoIndicador';
import { SemInformacao } from '../../../componentes/estados';
import { formatarCentavos } from '../../../formato/centavos';
import type { IndicadoresPeriodo } from '../../../api/validadores';
import type { Carga } from './dados';
import { ComCarga, SecaoPainel } from './SecaoPainel';

/**
 * Financeiro do mês: três leituras, cada uma com a sua honestidade.
 *  - Receitas: faturamento líquido do servidor.
 *  - Despesas: a tela ainda não tem a apuração de despesas do mês; mostra só as contas a pagar.
 *  - Resultado: depende da regra de custo (Q7), pendente de decisão — nunca calculado aqui.
 */
export function FinanceiroDoMes({ carga }: { carga: Carga<IndicadoresPeriodo> }) {
  return (
    <SecaoPainel
      titulo="Financeiro do mês"
      fonte="Indicadores (/api/indicadores), calculados sem IA"
    >
      <ComCarga carga={carga} rotulo="Carregando financeiro" erroEm="Indicadores do período">
        {(d) => (
          <>
            <div className="grade-financeiro">
              <CartaoIndicador
                titulo="Receitas"
                valor={formatarCentavos(d.faturamento.liquidoCentavos)}
                fonte="Indicadores (/api/indicadores)"
              >
                <p className="nota">Faturamento líquido do mês.</p>
              </CartaoIndicador>
              <CartaoIndicador
                titulo="Despesas"
                valor={<SemInformacao motivo="apuração do mês ainda não disponível aqui" />}
                fonte="Indicadores (/api/indicadores)"
              >
                <dl className="linhas">
                  <div className="linha">
                    <dt>A pagar em aberto</dt>
                    <dd>
                      {d.contasAPagar.abertoCentavos === null ? (
                        <SemInformacao />
                      ) : (
                        formatarCentavos(d.contasAPagar.abertoCentavos)
                      )}
                    </dd>
                  </div>
                </dl>
              </CartaoIndicador>
              <CartaoIndicador
                titulo="Resultado"
                valor={
                  <SemInformacao
                    motivo={
                      d.resultado.motivo === 'Q7_PENDENTE'
                        ? 'regra de custo pendente de decisão (Q7)'
                        : d.resultado.motivo
                    }
                  />
                }
                fonte="Indicadores (/api/indicadores)"
              >
                <p className="nota">Não é calculado nem estimado nesta tela.</p>
              </CartaoIndicador>
            </div>
            <p className="nota">
              Detalhes em <Link para="/financeiro">Financeiro</Link>.
            </p>
          </>
        )}
      </ComCarga>
    </SecaoPainel>
  );
}
