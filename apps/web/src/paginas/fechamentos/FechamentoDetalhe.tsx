import { useConsulta } from '../../api/useConsulta';
import {
  validarComplementoOperacional,
  validarFechamentoDetalhe,
  validarFechamentos,
  type ComplementoOperacional,
  type FechamentoDetalhe as Detalhe,
} from '../../api/validadoresConclusao';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao, Campos } from '../../componentes/Secao';
import { SemInformacao } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { formatarCentavos } from '../../formato/centavos';
import { Voltar } from '../comum/Voltar';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { descreverPendencia, formatarData, formatarInstante } from '../minha-empresa/periodo';
import { valorDaMeta } from '../metas/Metas';
import { rotuloPeriodicidade } from './Fechamentos';

const STATUS_META: Record<string, string> = {
  ativa: 'em andamento',
  encerrada: 'encerrada',
  cancelada: 'cancelada',
};

const din = (v: number | null) => (v === null ? <SemInformacao /> : formatarCentavos(v));

function Pendencias({ codigos }: { codigos: string[] }) {
  return codigos.length === 0 ? (
    <p className="nota">Nenhuma pendência registrada.</p>
  ) : (
    <ul className="lista-simples" aria-label="Pendências">
      {codigos.map((c) => (
        <li key={c}>{descreverPendencia(c)}</li>
      ))}
    </ul>
  );
}

function Operacao({ d }: { d: Detalhe }) {
  const { estado, recarregar } = useConsulta(
    `/api/fechamentos/${d.id}/operacao`,
    validarComplementoOperacional,
  );
  return (
    <Secao titulo="Produção, estoque e compras do período">
      <p className="nota">
        Calculado agora, sem IA, sobre os registros aprovados do período. Não faz parte do
        fechamento aprovado e não o altera. Compras registradas não são despesa nem caixa.
      </p>
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando produção e estoque">
        {(o: ComplementoOperacional) =>
          o.producao === null && o.estoque === null && o.compras === null ? (
            <p className="nota">Seu perfil não tem acesso a estes módulos.</p>
          ) : (
            <>
              {o.producao ? (
                <Campos
                  itens={[
                    ['Produções realizadas', String(o.producao.realizadas)],
                    ['Unidades produzidas', String(o.producao.unidadesProduzidas)],
                    [
                      'Perdas informadas (unidades)',
                      o.producao.semPerdasInformadas > 0
                        ? `${o.producao.perdasUnidades} (${o.producao.semPerdasInformadas} produção(ões) sem perdas informadas)`
                        : String(o.producao.perdasUnidades),
                    ],
                    ['Planejadas sem desfecho', String(o.producao.planejadasSemDesfecho)],
                    ['Canceladas', String(o.producao.canceladas)],
                  ]}
                />
              ) : null}
              {o.estoque ? (
                <Campos
                  itens={[
                    ['Perdas registradas', String(o.estoque.perdas)],
                    ['Descartes registrados', String(o.estoque.descartes)],
                    ['Ajustes de saldo', String(o.estoque.ajustes)],
                    ['Lotes com validade a confirmar (hoje)', String(o.estoque.validadeAConfirmar)],
                    ['Lotes vencidos com saldo (hoje)', String(o.estoque.vencidosComSaldo)],
                  ]}
                />
              ) : null}
              {o.compras ? (
                <Campos
                  itens={[
                    ['Compras registradas', String(o.compras.quantidade)],
                    ['Total das compras', formatarCentavos(o.compras.totalCentavos)],
                  ]}
                />
              ) : null}
              {o.pendencias.length > 0 ? (
                <>
                  <h3>Pendências operacionais</h3>
                  <Pendencias codigos={o.pendencias} />
                </>
              ) : null}
            </>
          )
        }
      </Carga>
    </Secao>
  );
}

function Versoes({ d }: { d: Detalhe }) {
  const { estado, recarregar } = useConsulta('/api/fechamentos', validarFechamentos);
  return (
    <Secao titulo="Histórico deste período">
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando versões">
        {(lista) => {
          const v = lista
            .filter((f) => f.periodicidade === d.periodicidade && f.inicio === d.inicio)
            .sort((a, b) => b.numero - a.numero);
          return (
            <ul className="lista-simples" aria-label="Versões do fechamento">
              {v.map((f) => (
                <li key={f.id}>
                  {f.id === d.id ? (
                    <strong>Versão {f.numero} (esta)</strong>
                  ) : (
                    <Link className="link-alvo" para={`/fechamentos/detalhe/${f.id}`}>
                      Versão {f.numero}
                    </Link>
                  )}{' '}
                  · aprovada em {formatarInstante(f.criadoEm, f.fuso)} ·{' '}
                  {f.completo ? 'completa' : `incompleta (${f.pendencias})`}
                  {f.numero === (v[0]?.numero ?? 0) ? ' · vigente' : ''}
                </li>
              ))}
            </ul>
          );
        }}
      </Carga>
    </Secao>
  );
}

function Corpo({ d }: { d: Detalhe }) {
  const s = d.snapshot;
  const { sessao } = useSessaoAtiva();
  return (
    <>
      <h1>
        Fechamento {rotuloPeriodicidade(d.periodicidade).toLowerCase()} {formatarData(d.inicio)} a{' '}
        {formatarData(d.fim)}
      </h1>
      <p>
        {d.completo ? <Etiqueta>Completo</Etiqueta> : <Etiqueta tom="neutro">Incompleto</Etiqueta>}{' '}
        <Etiqueta tom="neutro">Versão {d.numero}</Etiqueta>
      </p>
      <p className="nota">
        Resultado aprovado e imutável, calculado pelo servidor sem IA. Dado ausente aparece como
        pendência, nunca como zero. Lucro e margem não são calculados enquanto os parâmetros
        financeiros não estiverem configurados.
      </p>
      <Secao titulo="Faturamento e caixa">
        <Campos
          itens={[
            ['Faturamento reconhecido', formatarCentavos(s.faturamento.reconhecidoCentavos)],
            ['Devoluções', formatarCentavos(s.faturamento.devolucoesCentavos)],
            ['Faturamento líquido', formatarCentavos(s.faturamento.liquidoCentavos)],
            ['Variação do caixa', formatarCentavos(s.caixa.variacaoCentavos)],
            [
              'Qualidade do caixa',
              s.caixa.qualidade === 'confirmado' ? 'Confirmado' : 'Incompleto',
            ],
          ]}
        />
        <Tabela
          legenda="Saldo final por conta"
          linhas={s.caixa.contas}
          chave={(c) => c.id}
          colunas={[
            { id: 'n', titulo: 'Conta', celula: (c) => c.nome },
            {
              id: 's',
              titulo: 'Saldo final',
              numerica: true,
              celula: (c) => din(c.saldoFinalCentavos),
            },
          ]}
        />
      </Secao>
      <Secao titulo="Contas a receber e a pagar (no corte)">
        <Campos
          itens={[
            ['A receber em aberto', formatarCentavos(s.contasAReceber.abertoCentavos)],
            ['A receber vencido', formatarCentavos(s.contasAReceber.vencidoCentavos)],
            ['A pagar em aberto', formatarCentavos(s.contasAPagar.abertoCentavos)],
            ['A pagar vencido', formatarCentavos(s.contasAPagar.vencidoCentavos)],
          ]}
        />
      </Secao>
      <Secao titulo="Resultado (lucro e margem)">
        <p className="nota">
          Indisponível: parâmetros financeiros não configurados. Nada foi estimado nem apresentado
          como zero.
        </p>
      </Secao>
      <Secao titulo="Pendências do fechamento">
        <Pendencias codigos={d.codigosPendencia} />
      </Secao>
      <Operacao d={d} />
      {pode(sessao, 'financeiro:ler') ? (
        <Secao titulo="Metas">
          {d.metasNoCorte === null ? (
            <p className="nota">
              Este fechamento foi aprovado antes de as metas entrarem no registro; o progresso atual
              fica na página de metas e não faz parte dele.
            </p>
          ) : (
            <>
              <p className="nota">
                Metas do período registradas no corte (último dia do período). O que está aqui não
                muda; se um resultado mudar depois, nasce uma nova revisão.
              </p>
              <ul className="lista-simples" aria-label="Metas no corte do fechamento">
                {d.metasNoCorte.map((m) => (
                  <li key={m.id}>
                    <strong>{m.nome}</strong> ({STATUS_META[m.status] ?? m.status}):{' '}
                    {m.progresso === null
                      ? 'sem resultado registrado até o corte'
                      : `${valorDaMeta(m, m.progresso)} de ${valorDaMeta(m, m.alvo)}${m.atingida ? ' — atingida' : ''}`}
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="nota">O progresso atual das metas fica na página de metas.</p>
          <Link className="link-alvo" para="/metas">
            Consultar progresso atual das metas
          </Link>
        </Secao>
      ) : null}
      <Versoes d={d} />
      <Secao titulo="Análise pelo Conselho dos Guardiões">
        <p className="nota">
          Para analisar este fechamento, abra o <Link para="/conselho">Conselho</Link> e pergunte
          sobre o período de {formatarData(d.inicio)} a {formatarData(d.fim)}. Cada Guardião lê os
          números do período só dentro das permissões do seu perfil, e quem calcula é o sistema, não
          a IA. Nada é proposto ou alterado sem a sua aprovação.
        </p>
      </Secao>
    </>
  );
}

/** Detalhe de um fechamento aprovado (somente leitura). */
export function FechamentoDetalhe({ id }: { id: string }) {
  const { estado, recarregar } = useConsulta(`/api/fechamentos/${id}`, validarFechamentoDetalhe);
  return (
    <>
      <Voltar para="/fechamentos" rotulo="Voltar aos fechamentos" />
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando o fechamento">
        {(d) => <Corpo d={d} />}
      </Carga>
    </>
  );
}
