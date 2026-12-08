import { useFuso } from '../../sessao/SessaoProvider';
import { useEffect, useMemo, useState } from 'react';
import { criarValidadorIndicadores, type IndicadoresPeriodo } from '../../api/validadores';
import { useConsulta } from '../../api/useConsulta';
import type { Carga } from './painel/dados';
import { useAgora } from '../../app/relogio';
import { Botao } from '../../componentes/Botao';
import { CartaoIndicador } from '../../componentes/CartaoIndicador';
import { Campo } from '../../componentes/Campo';
import { Etiqueta } from '../../componentes/Etiqueta';
import { EstadoCarregando, EstadoErro, SemInformacao } from '../../componentes/estados';
import { formatarCentavos } from '../../formato/centavos';
import { MotivoResultado } from './ParametrosFinanceiros';
import {
  dataNoFuso,
  descreverPendencia,
  formatarData,
  inicioDoMes,
  validarPeriodo,
} from './periodo';

const FONTE = 'Indicadores do período (/api/indicadores), calculados sem IA';

const Linha = ({ rotulo, valor }: { rotulo: string; valor: number | null }) => (
  <div className="linha">
    <dt>{rotulo}</dt>
    <dd>{valor === null ? <SemInformacao /> : formatarCentavos(valor)}</dd>
  </div>
);

/**
 * `aoLerMes` repassa ao painel o resultado do PERÍODO INICIAL (mês corrente até hoje), para que o
 * painel e estes cartões compartilhem UMA só consulta. Enquanto outro período estiver aplicado, o
 * painel mantém o estado do mês; o seletor de período continua só aqui.
 */
export function CartoesIndicadores({
  aoLerMes,
}: {
  aoLerMes?: (c: Carga<IndicadoresPeriodo>) => void;
}) {
  const agora = useAgora();
  const fuso = useFuso();
  const [inicial] = useState(() => {
    const d = agora();
    const hoje = dataNoFuso(d, fuso);
    return { inicio: inicioDoMes(hoje), fim: hoje };
  });
  const [inicio, setInicio] = useState(inicial.inicio);
  const [fim, setFim] = useState(inicial.fim);
  const [aplicado, setAplicado] = useState(inicial);
  const [erroPeriodo, setErroPeriodo] = useState<string | null>(null);

  const caminho = `/api/indicadores?inicio=${aplicado.inicio}&fim=${aplicado.fim}`;
  const validar = useMemo(
    () => criarValidadorIndicadores(aplicado.inicio, aplicado.fim),
    [aplicado.inicio, aplicado.fim],
  );
  const { estado, recarregar } = useConsulta(caminho, validar);

  const noMes = aplicado.inicio === inicial.inicio && aplicado.fim === inicial.fim;
  // `estado` pode ser um objeto novo a cada renderização (carregando): só o conteúdo importa.
  const dadosDoMes = estado.tipo === 'ok' ? estado.dados : null;
  const erroDoMes = estado.tipo === 'erro' ? estado.erro : null;
  useEffect(() => {
    if (!aoLerMes || !noMes) return;
    if (dadosDoMes) aoLerMes({ tipo: 'ok', dados: dadosDoMes });
    else if (erroDoMes) aoLerMes({ tipo: 'erro', erro: erroDoMes, recarregar });
    else aoLerMes({ tipo: 'carregando' });
  }, [aoLerMes, noMes, dadosDoMes, erroDoMes, recarregar]);

  const aplicar = () => {
    const erro = validarPeriodo(inicio, fim);
    setErroPeriodo(erro);
    if (erro === null) setAplicado({ inicio, fim });
  };

  const corpo = useMemo(() => {
    if (estado.tipo === 'carregando' || estado.tipo === 'desativada')
      return <EstadoCarregando rotulo="Carregando indicadores" />;
    if (estado.tipo === 'erro')
      return <EstadoErro erro={estado.erro} aoTentarDeNovo={recarregar} />;
    const d = estado.dados;
    return (
      <>
        {!d.completo ? (
          <div className="aviso-apuracao">
            <Etiqueta tom="atencao">Apuração incompleta</Etiqueta>
            <ul>
              {d.pendencias.map((p) => (
                <li key={p}>{descreverPendencia(p)}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="grade-cartoes">
          <CartaoIndicador
            titulo="Faturamento líquido"
            valor={formatarCentavos(d.faturamento.liquidoCentavos)}
            fonte={FONTE}
          >
            <dl className="linhas">
              <Linha rotulo="Reconhecido" valor={d.faturamento.reconhecidoCentavos} />
              <Linha rotulo="Devoluções" valor={d.faturamento.devolucoesCentavos} />
            </dl>
          </CartaoIndicador>
          <CartaoIndicador titulo="Contas a receber" fonte={FONTE}>
            <dl className="linhas">
              <Linha rotulo="Em aberto" valor={d.contasAReceber.abertoCentavos} />
              <Linha rotulo="Vencido" valor={d.contasAReceber.vencidoCentavos} />
            </dl>
          </CartaoIndicador>
          <CartaoIndicador titulo="Contas a pagar" fonte={FONTE}>
            <dl className="linhas">
              <Linha rotulo="Em aberto" valor={d.contasAPagar.abertoCentavos} />
              <Linha rotulo="Vencido" valor={d.contasAPagar.vencidoCentavos} />
            </dl>
          </CartaoIndicador>
          <CartaoIndicador
            titulo="Despesas do período"
            valor={
              d.despesasCentavos === null ? (
                <SemInformacao motivo="o servidor não informou as despesas" />
              ) : (
                formatarCentavos(d.despesasCentavos)
              )
            }
            fonte={FONTE}
          >
            <p className="nota">Despesas registradas no Financeiro, por competência no período.</p>
          </CartaoIndicador>
          <CartaoIndicador
            titulo="Caixa no período"
            valor={formatarCentavos(d.caixa.variacaoCentavos)}
            selo={
              <Etiqueta tom={d.caixa.qualidade === 'confirmado' ? 'sucesso' : 'atencao'}>
                {d.caixa.qualidade === 'confirmado' ? 'Confirmado' : 'Incompleto'}
              </Etiqueta>
            }
            fonte={FONTE}
          >
            <p className="nota">Variação do caixa. Saldo de caixa não é lucro.</p>
            <dl className="linhas">
              {d.caixa.contas.map((c) => (
                <Linha key={c.id} rotulo={`Saldo final · ${c.nome}`} valor={c.saldoFinalCentavos} />
              ))}
            </dl>
          </CartaoIndicador>
          <CartaoIndicador
            titulo="Lucro e margem"
            valor={<MotivoResultado motivo={d.resultado.motivo} />}
            fonte={FONTE}
          >
            <p className="nota">Não é calculado nem estimado nesta tela.</p>
          </CartaoIndicador>
        </div>
      </>
    );
  }, [estado, recarregar]);

  return (
    <section className="grupo" aria-labelledby="g-indicadores">
      <h2 id="g-indicadores">Indicadores do período</h2>
      <form
        className="periodo"
        onSubmit={(e) => {
          e.preventDefault();
          aplicar();
        }}
      >
        <Campo rotulo="De" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
        <Campo rotulo="Até" type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
        <Botao variante="secundario" type="submit">
          Atualizar período
        </Botao>
      </form>
      {erroPeriodo ? (
        <p className="campo-erro" role="alert">
          {erroPeriodo}
        </p>
      ) : null}
      <p className="nota">
        Período consultado: {formatarData(aplicado.inicio)} a {formatarData(aplicado.fim)}. Hoje, no
        fuso {fuso} (o cadastrado da empresa). O servidor calcula todos os valores.
      </p>
      {corpo}
    </section>
  );
}
