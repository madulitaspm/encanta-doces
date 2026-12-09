import { useState } from 'react';
import { useAgora } from '../../../app/relogio';
import { pode } from '../../../sessao/permissoes';
import { useSessaoAtiva } from '../../../sessao/SessaoProvider';
import { veTextoLivre } from '../../../seguranca';
import { PortaoProtecao } from '../../comum/PortaoProtecao';
import { dataNoFuso, inicioDoMes, formatarData } from '../periodo';
import { AgendaSemana } from './Agenda';
import { Checklist } from './Checklist';
import { OlharDoDia } from './OlharDoDia';
import { ConselhoCartao } from './ConselhoCartao';
import type { IndicadoresPeriodo } from '../../../api/validadores';
import {
  useAlertasEstoque,
  useCompromissos,
  useFechamentos,
  useMetas,
  usePedidosAbertos,
  useProducoes,
  type Carga,
} from './dados';
import { Conquistas, Fechamentos, MetasDoMes } from './Demonstrativos';
import { FinanceiroDoMes } from './Financeiro';
import { PedidosDoDia, ProducaoDoDia } from './Operacao';
import {
  CartaoEstoqueValidade,
  CartaoFaturamentoMes,
  CartaoPedidosHoje,
  CartaoProducaoAndamento,
  ResumoDia,
} from './Resumo';

/**
 * Painel principal de Minha empresa. Cada bloco só é montado — e só faz requisição — se a sessão
 * tem a permissão correspondente. Tudo é leitura; nada aqui calcula regra de negócio, grava no
 * servidor ou cria dado fictício (Metas e Conquistas vêm do servidor, só para quem vê o financeiro).
 */
export function Painel({ indicadores }: { indicadores: Carga<IndicadoresPeriodo> }) {
  const { sessao } = useSessaoAtiva();
  const agora = useAgora();
  const [{ hoje, inicio }] = useState(() => {
    const h = dataNoFuso(agora(), sessao.fuso);
    return { hoje: h, inicio: inicioDoMes(h) };
  });
  const verPedidos = pode(sessao, 'pedidos:ler');
  const verProducao = pode(sessao, 'producao:ler');
  const verIndicadores = pode(sessao, 'indicadores:ler');
  const verFinanceiro = verIndicadores && pode(sessao, 'financeiro:ler');
  const verAgenda = pode(sessao, 'alertas:ler');
  const verConselho = pode(sessao, 'entradas:ler');

  const metas = useMetas(verFinanceiro);
  const fechamentos = useFechamentos(verFinanceiro);
  const pedidos = usePedidosAbertos(verPedidos);
  const producoes = useProducoes(verProducao);
  const alertas = useAlertasEstoque(verAgenda);
  // Compromissos têm texto livre (N6): perfis restritos não fazem a consulta (mesmo portão da Agenda).
  const compromissos = useCompromissos(verAgenda && veTextoLivre(sessao.perfil));

  return (
    <div className="painel">
      <div className="painel-principal">
        {verPedidos || verProducao || verIndicadores || verAgenda ? (
          <ResumoDia>
            {verPedidos ? <CartaoPedidosHoje carga={pedidos} hoje={hoje} /> : null}
            {verProducao ? <CartaoProducaoAndamento carga={producoes} /> : null}
            {verIndicadores ? (
              <CartaoFaturamentoMes
                carga={indicadores}
                periodo={`${formatarData(inicio)} a ${formatarData(hoje)}`}
              />
            ) : null}
            {verAgenda ? <CartaoEstoqueValidade carga={alertas} /> : null}
          </ResumoDia>
        ) : null}
        <OlharDoDia
          verAgenda={verAgenda}
          verAlertas={verAgenda}
          hoje={hoje}
          compromissos={compromissos}
          alertas={alertas}
        />
        <Checklist />
        {verPedidos ? <PedidosDoDia carga={pedidos} hoje={hoje} /> : null}
        {verProducao ? <ProducaoDoDia carga={producoes} hoje={hoje} /> : null}
        {verFinanceiro ? <FinanceiroDoMes carga={indicadores} /> : null}
        {verAgenda ? (
          <PortaoProtecao restrito={!veTextoLivre(sessao.perfil)}>
            <AgendaSemana hoje={hoje} />
          </PortaoProtecao>
        ) : null}
      </div>
      <aside className="painel-lateral" aria-label="Conselho, metas e conquistas">
        {verConselho ? <ConselhoCartao /> : null}
        {verFinanceiro ? (
          <>
            <MetasDoMes carga={metas} />
            <Conquistas carga={metas} />
            <Fechamentos carga={fechamentos} />
          </>
        ) : null}
      </aside>
    </div>
  );
}
