import { useConsulta } from '../../api/useConsulta';
import { validarContaDetalhe, validarTituloDetalhe } from '../../api/validadores03c';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao, Campos } from '../../componentes/Secao';
import { SemInformacao } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { formatarCentavos } from '../../formato/centavos';
import {
  idCurto,
  rotuloEstadoTitulo,
  rotuloNaturezaTitulo,
  rotuloTipoConta,
  rotuloTipoMovimento,
} from '../comum/rotulos03c';
import { Voltar } from '../comum/Voltar';
import { formatarData } from '../minha-empresa/periodo';
import { SaldoTexto } from './Financeiro';

const dinheiro = (v: number | null) => (v === null ? <SemInformacao /> : formatarCentavos(v));

export function ContaDetalhe({ id }: { id: string }) {
  const { estado, recarregar } = useConsulta(`/api/financeiro/contas/${id}`, validarContaDetalhe);
  return (
    <>
      <Voltar para="/financeiro" rotulo="Voltar ao financeiro" />
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando a conta">
        {(d) => (
          <>
            <h1>{d.conta.nome}</h1>
            <p>
              <Etiqueta>{rotuloTipoConta(d.conta.tipo)}</Etiqueta>{' '}
              <Etiqueta tom={d.conta.ativa ? 'sucesso' : 'neutro'}>
                {d.conta.ativa ? 'Ativa' : 'Inativa'}
              </Etiqueta>
            </p>
            <Secao titulo="Saldo">
              <p className="cartao-valor">
                <SaldoTexto s={d.saldo} />
              </p>
              {d.saldo.conhecido ? (
                <Campos
                  itens={[
                    ['Fronteira (saldo inicial)', formatarData(d.saldo.fronteira)],
                    ['Movimentos somados', d.saldo.movimentosSomados ?? '—'],
                    ['Anteriores à fronteira (ignorados)', d.saldo.anterioresIgnorados ?? '—'],
                  ]}
                />
              ) : (
                <p className="nota">
                  Sem um saldo inicial confirmado, o servidor não afirma o saldo. Não é zero.
                </p>
              )}
            </Secao>
            <Secao titulo="Saldos iniciais (histórico)">
              {d.saldosIniciais.length === 0 ? (
                <p className="nota">Nenhum saldo inicial registrado.</p>
              ) : (
                <Tabela
                  legenda="Saldos iniciais"
                  linhas={d.saldosIniciais}
                  chave={(s) => s.id}
                  colunas={[
                    { id: 'n', titulo: 'Versão', numerica: true, celula: (s) => s.numero },
                    {
                      id: 'd',
                      titulo: 'Referência',
                      celula: (s) => formatarData(s.dataReferencia),
                    },
                    {
                      id: 'v',
                      titulo: 'Valor',
                      numerica: true,
                      celula: (s) => formatarCentavos(s.valorCentavos),
                    },
                    {
                      id: 'g',
                      titulo: 'Situação',
                      celula: (s) =>
                        s.vigente ? (
                          <Etiqueta tom="sucesso">Vigente</Etiqueta>
                        ) : (
                          <Etiqueta>Substituído</Etiqueta>
                        ),
                    },
                    { id: 'e', titulo: 'Evidência', celula: (s) => s.evidencia },
                  ]}
                />
              )}
            </Secao>
            <Secao titulo="Movimentos">
              {d.movimentos.length === 0 ? (
                <p className="nota">Nenhum movimento.</p>
              ) : (
                <Tabela
                  legenda="Movimentos da conta"
                  linhas={d.movimentos}
                  chave={(m) => m.id}
                  colunas={[
                    { id: 'd', titulo: 'Data', celula: (m) => formatarData(m.dataCaixa) },
                    { id: 't', titulo: 'Tipo', celula: (m) => rotuloTipoMovimento(m.tipo) },
                    {
                      id: 'v',
                      titulo: 'Valor',
                      numerica: true,
                      celula: (m) => formatarCentavos(m.valorCentavos),
                    },
                    {
                      id: 'x',
                      titulo: 'Efeito no saldo',
                      numerica: true,
                      celula: (m) => formatarCentavos(m.deltaCentavos),
                    },
                    {
                      id: 'i',
                      titulo: 'No saldo?',
                      celula: (m) =>
                        m.incluidoNoSaldoInicial ? 'Anterior ao saldo inicial' : 'Soma',
                    },
                  ]}
                />
              )}
            </Secao>
          </>
        )}
      </Carga>
    </>
  );
}

export function TituloDetalhe({ id }: { id: string }) {
  const { estado, recarregar } = useConsulta(`/api/financeiro/titulos/${id}`, validarTituloDetalhe);
  return (
    <>
      <Voltar para="/financeiro" rotulo="Voltar ao financeiro" />
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando o título">
        {(d) => (
          <>
            <h1>Título #{idCurto(d.titulo.id)}</h1>
            <p>
              <Etiqueta>{rotuloNaturezaTitulo(d.titulo.natureza)}</Etiqueta>{' '}
              <Etiqueta>{rotuloEstadoTitulo(d.titulo.estado)}</Etiqueta>
            </p>
            <Secao titulo="Dados">
              <Campos
                itens={[
                  ['Descrição', d.titulo.descricao],
                  [
                    'Origem',
                    d.titulo.origemTipo === 'pedido' ? (
                      <Link className="link-alvo" para={`/pedidos/${d.titulo.origemId}`}>
                        Pedido #{idCurto(d.titulo.origemId)}
                      </Link>
                    ) : (
                      `${d.titulo.origemTipo} #${idCurto(d.titulo.origemId)}`
                    ),
                  ],
                  ['Competência', formatarData(d.titulo.competencia)],
                  ['Categoria', d.titulo.categoria ?? '—'],
                  ['Contraparte', d.titulo.contraparte ?? '—'],
                  ['Valor original', formatarCentavos(d.titulo.valorOriginalCentavos)],
                  ['Devido (servidor)', dinheiro(d.titulo.devidoCentavos)],
                  ['Pago/recebido (servidor)', dinheiro(d.titulo.alocadoCentavos)],
                ]}
              />
            </Secao>
            <Secao titulo="Parcelas">
              <Tabela
                legenda="Parcelas do título"
                linhas={d.parcelas}
                chave={(p) => p.id}
                colunas={[
                  { id: 'n', titulo: 'Parcela', numerica: true, celula: (p) => p.numero },
                  { id: 'v', titulo: 'Vencimento', celula: (p) => formatarData(p.vencimento) },
                  {
                    id: 'vl',
                    titulo: 'Valor',
                    numerica: true,
                    celula: (p) => formatarCentavos(p.valorCentavos),
                  },
                  {
                    id: 'l',
                    titulo: 'Líquido',
                    numerica: true,
                    celula: (p) => dinheiro(p.liquidoCentavos),
                  },
                  {
                    id: 'a',
                    titulo: 'Alocado',
                    numerica: true,
                    celula: (p) => dinheiro(p.alocadoCentavos),
                  },
                  {
                    id: 'c',
                    titulo: 'Ação',
                    celula: (p) => (
                      <Link className="link-alvo" para={`/informar?form=conciliacao&alvo=${p.id}`}>
                        Conciliar
                      </Link>
                    ),
                  },
                ]}
              />
              {d.ajustes > 0 ? (
                <p className="nota">{d.ajustes} ajuste(s) de parcela registrado(s).</p>
              ) : null}
            </Secao>
            <Secao titulo="Alocações de pagamento">
              {d.alocacoes.length === 0 ? (
                <p className="nota">Nenhum pagamento alocado.</p>
              ) : (
                <Tabela
                  legenda="Alocações"
                  linhas={d.alocacoes}
                  chave={(a) => a.id}
                  colunas={[
                    { id: 'd', titulo: 'Data', celula: (a) => formatarData(a.dataEfetiva) },
                    { id: 'm', titulo: 'Movimento', celula: (a) => `#${idCurto(a.movimentoId)}` },
                    {
                      id: 'v',
                      titulo: 'Valor',
                      numerica: true,
                      celula: (a) => formatarCentavos(a.valorCentavos),
                    },
                    { id: 'e', titulo: 'Estorno', celula: (a) => (a.estornoDe ? 'Sim' : 'Não') },
                  ]}
                />
              )}
            </Secao>
          </>
        )}
      </Carga>
    </>
  );
}
