import { DetalheTecnico } from '../../componentes/DetalheTecnico';
import {
  validarAlertasCompromissos,
  validarAlertasFinanceiros,
  validarAlertasOperacionais,
} from '../../api/validadores';
import { EstadoSemPermissao } from '../../componentes/estados';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { CartaoAlertas } from './CartaoAlertas';
import { CartaoAprovacoes } from './CartaoAprovacoes';
import { CartaoCompromissos } from './CartaoCompromissos';
import { veTextoLivre } from '../../seguranca';
import { PortaoProtecao } from '../comum/PortaoProtecao';
import { CartoesIndicadores } from './CartoesIndicadores';
import { Painel } from './painel/Painel';
import type { Carga } from './painel/dados';
import type { IndicadoresPeriodo } from '../../api/validadores';
import { useState } from 'react';

/**
 * Minha empresa (03A-7), SOMENTE LEITURA, só com rotas reais da API. Cada seção só é montada (e
 * só faz requisição) se o perfil tiver a permissão correspondente; sem nenhuma, a página inteira
 * mostra "Sem permissão". Nenhum cálculo de negócio acontece aqui.
 */
export function MinhaEmpresa() {
  const { sessao } = useSessaoAtiva();
  const indicadores = pode(sessao, 'indicadores:ler');
  const aprovacoes = pode(sessao, 'aprovacoes:ler');
  const alertas = pode(sessao, 'alertas:ler');
  const financeiro = alertas && pode(sessao, 'financeiro:ler');
  const [indicadoresDoMes, setIndicadoresDoMes] = useState<Carga<IndicadoresPeriodo>>(
    indicadores ? { tipo: 'carregando' } : { tipo: 'desativada' },
  );
  const painel =
    pode(sessao, 'pedidos:ler') || pode(sessao, 'producao:ler') || pode(sessao, 'entradas:ler');

  if (!indicadores && !aprovacoes && !alertas && !painel) {
    return (
      <>
        <h1>Visão geral</h1>
        <EstadoSemPermissao>
          Seu perfil não tem indicadores, aprovações nem alertas para mostrar aqui.
        </EstadoSemPermissao>
      </>
    );
  }

  const ocultas = [
    !indicadores ? 'indicadores' : null,
    !aprovacoes ? 'aprovações' : null,
    !alertas ? 'alertas e compromissos' : null,
  ].filter((x): x is string => x !== null);

  return (
    <>
      <h1>Visão geral</h1>
      <DetalheTecnico>
        Somente leitura. Cada valor vem do servidor; esta tela não calcula nada.
      </DetalheTecnico>
      {ocultas.length > 0 ? (
        <p className="nota">Não aparecem para o seu perfil: {ocultas.join(', ')}.</p>
      ) : null}
      <Painel indicadores={indicadoresDoMes} />
      <div className="painel-detalhes">
        <p className="nota-mao">Indicadores do período, aprovações, alertas e compromissos</p>
        {indicadores ? <CartoesIndicadores aoLerMes={setIndicadoresDoMes} /> : null}
        {aprovacoes ? (
          <section className="grupo" aria-labelledby="g-aprovacoes">
            <h2 id="g-aprovacoes">Aprovações</h2>
            <div className="grade-cartoes">
              <CartaoAprovacoes />
            </div>
          </section>
        ) : null}
        {alertas ? (
          <>
            <section className="grupo" aria-labelledby="g-alertas">
              <h2 id="g-alertas">Alertas (um cartão por domínio)</h2>
              <div className="grade-cartoes">
                <CartaoAlertas
                  titulo="Alertas de estoque e validade"
                  caminho="/api/alertas?estado=aberto"
                  validar={validarAlertasOperacionais}
                  fonte="Alertas operacionais (/api/alertas)"
                />
                {financeiro ? (
                  <CartaoAlertas
                    titulo="Vencimentos financeiros"
                    caminho="/api/alertas/prazos?dominio=vencimento_financeiro&estado=aberto"
                    validar={validarAlertasFinanceiros}
                    fonte="Alertas financeiros (/api/alertas/prazos)"
                  />
                ) : null}
              </div>
            </section>
            <section className="grupo" aria-labelledby="g-compromissos">
              <h2 id="g-compromissos">Compromissos</h2>
              {/* Compromissos carregam textos livres (N6): para perfis restritos o servidor ainda os envia,
                então a tela só abre em ambiente de dados fictícios (fail-closed). */}
              <PortaoProtecao restrito={!veTextoLivre(sessao.perfil)}>
                <div className="grade-cartoes">
                  <CartaoAlertas
                    titulo="Prazos de compromissos"
                    caminho="/api/alertas/prazos?dominio=compromisso&estado=aberto"
                    validar={validarAlertasCompromissos}
                    fonte="Alertas de compromissos (/api/alertas/prazos)"
                  />
                  <CartaoCompromissos />
                </div>
              </PortaoProtecao>
            </section>
          </>
        ) : null}
      </div>
    </>
  );
}
