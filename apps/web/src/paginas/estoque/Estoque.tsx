import { useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { validarAlertasDeEstoque } from '../../api/validadores';
import { validarInventario, validarInventarios } from '../../api/validadoresConclusao';
import {
  validarLoteDetalhe,
  validarLotes,
  validarMovimentosEstoque,
  validarSaldos,
} from '../../api/validadores03c';
import { Link } from '../../app/roteador';
import { ResumoDaTela } from '../../componentes/ResumoDaTela';
import { CartaoEstoqueValidade } from '../minha-empresa/painel/Resumo';
import { useAlertasEstoque } from '../minha-empresa/painel/dados';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao, Campos } from '../../componentes/Secao';
import { EstadoVazio, SemInformacao } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { formatarMilesimos } from '../../formato/quantidade';
import { Abas } from '../comum/Abas';
import { AtalhosDeRegistro } from '../comum/AtalhosDeRegistro';
import {
  idCurto,
  rotuloEstadoLote,
  rotuloOrigemLote,
  rotuloTipoMovimentoEstoque,
  rotuloValidade,
} from '../comum/rotulos03c';
import { useNomes } from '../comum/useNomes';
import { Voltar } from '../comum/Voltar';
import { formatarData, formatarInstante } from '../minha-empresa/periodo';
import { useFuso, useSessaoAtiva } from '../../sessao/SessaoProvider';
import { pode } from '../../sessao/permissoes';
import { RastreioLote } from './RastreioLote';

function Saldos() {
  const { estado, recarregar } = useConsulta('/api/estoque', validarSaldos);
  const nomes = useNomes();
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando saldos">
      {(s) =>
        s.itens.length === 0 ? (
          <EstadoVazio>Nenhum item em estoque.</EstadoVazio>
        ) : (
          <>
            <p className="nota">
              Posição do servidor em {formatarData(s.hoje)}. Físico, reservado, liberado e bloqueado
              vêm prontos do servidor.
            </p>
            <Tabela
              legenda="Saldos de estoque"
              linhas={s.itens}
              chave={(i) => `${i.itemTipo}-${i.itemId}`}
              colunas={[
                { id: 'i', titulo: 'Item', celula: (i) => nomes.nomeItem(i.itemTipo, i.itemId) },
                {
                  id: 't',
                  titulo: 'Tipo',
                  celula: (i) => (i.itemTipo === 'insumo' ? 'Insumo' : 'Produto'),
                },
                {
                  id: 'f',
                  titulo: 'Físico',
                  numerica: true,
                  celula: (i) =>
                    formatarMilesimos(i.fisicoMilesimos, nomes.unidadeItem(i.itemTipo, i.itemId)),
                },
                {
                  id: 'r',
                  titulo: 'Reservado',
                  numerica: true,
                  celula: (i) =>
                    formatarMilesimos(
                      i.reservadoMilesimos,
                      nomes.unidadeItem(i.itemTipo, i.itemId),
                    ),
                },
                {
                  id: 'l',
                  titulo: 'Liberado',
                  numerica: true,
                  celula: (i) =>
                    formatarMilesimos(i.liberadoMilesimos, nomes.unidadeItem(i.itemTipo, i.itemId)),
                },
                {
                  id: 'x',
                  titulo: 'Comprometido em produções',
                  numerica: true,
                  celula: (i) =>
                    formatarMilesimos(
                      i.comprometidoMilesimos,
                      nomes.unidadeItem(i.itemTipo, i.itemId),
                    ),
                },
                {
                  id: 'd',
                  titulo: 'Disponível',
                  numerica: true,
                  celula: (i) =>
                    formatarMilesimos(
                      i.disponivelMilesimos,
                      nomes.unidadeItem(i.itemTipo, i.itemId),
                    ),
                },
                {
                  id: 'b',
                  titulo: 'Bloqueado',
                  numerica: true,
                  celula: (i) =>
                    formatarMilesimos(
                      i.bloqueadoMilesimos,
                      nomes.unidadeItem(i.itemTipo, i.itemId),
                    ),
                },
              ]}
            />
          </>
        )
      }
    </Carga>
  );
}

function Lotes() {
  const { estado, recarregar } = useConsulta('/api/estoque/lotes', validarLotes);
  const nomes = useNomes();
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando lotes">
      {(l) =>
        l.lotes.length === 0 ? (
          <EstadoVazio>Nenhum lote registrado.</EstadoVazio>
        ) : (
          <>
            <p className="nota">
              Validade e estado vêm do servidor (data de hoje no servidor: {formatarData(l.hoje)});
              a tela não decide o que está vencido.
            </p>
            <Tabela
              legenda="Lotes"
              linhas={l.lotes}
              limiteDoServidor={500}
              chave={(x) => x.id}
              colunas={[
                {
                  id: 'l',
                  titulo: 'Lote',
                  celula: (x) => (
                    <Link className="link-alvo" para={`/estoque/lote/${x.id}`}>
                      #{idCurto(x.id)} ·{' '}
                      {x.itemTipo === 'insumo'
                        ? nomes.nomeInsumo(x.insumoId ?? '')
                        : nomes.nomeProduto(x.produtoId ?? '')}
                    </Link>
                  ),
                },
                { id: 'o', titulo: 'Origem', celula: (x) => rotuloOrigemLote(x.origemTipo) },
                {
                  id: 'v',
                  titulo: 'Validade',
                  celula: (x) =>
                    x.validade ? (
                      <>
                        {formatarData(x.validade)}{' '}
                        <Etiqueta tom={x.validadeStatus === 'confirmada' ? 'sucesso' : 'atencao'}>
                          {rotuloValidade(x.validadeStatus)}
                        </Etiqueta>
                      </>
                    ) : (
                      <SemInformacao />
                    ),
                },
                {
                  id: 'e',
                  titulo: 'Estado',
                  celula: (x) => <Etiqueta>{rotuloEstadoLote(x.estado)}</Etiqueta>,
                },
                {
                  id: 's',
                  titulo: 'Saldo',
                  numerica: true,
                  celula: (x) =>
                    formatarMilesimos(
                      x.saldoMilesimos,
                      x.itemTipo === 'insumo' ? nomes.unidadeInsumo(x.insumoId ?? '') : 'un',
                    ),
                },
                {
                  id: 'r',
                  titulo: 'Reservado',
                  numerica: true,
                  celula: (x) =>
                    formatarMilesimos(
                      x.reservadoMilesimos,
                      x.itemTipo === 'insumo' ? nomes.unidadeInsumo(x.insumoId ?? '') : 'un',
                    ),
                },
              ]}
            />
          </>
        )
      }
    </Carga>
  );
}

function Movimentos() {
  const fuso = useFuso();
  const { estado, recarregar } = useConsulta('/api/estoque/movimentos', validarMovimentosEstoque);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando movimentos">
      {(m) =>
        m.length === 0 ? (
          <EstadoVazio>Nenhum movimento de estoque.</EstadoVazio>
        ) : (
          <Tabela
            legenda="Movimentos de estoque"
            linhas={m}
            limiteDoServidor={500}
            chave={(x) => x.id}
            colunas={[
              { id: 'd', titulo: 'Quando', celula: (x) => formatarInstante(x.criadoEm, fuso) },
              { id: 't', titulo: 'Tipo', celula: (x) => rotuloTipoMovimentoEstoque(x.tipo) },
              {
                id: 'l',
                titulo: 'Lote',
                celula: (x) => (
                  <Link className="link-alvo" para={`/estoque/lote/${x.loteId}`}>
                    #{idCurto(x.loteId)}
                  </Link>
                ),
              },
              {
                id: 'f',
                titulo: 'Efeito no físico',
                numerica: true,
                celula: (x) => formatarMilesimos(x.deltaFisico),
              },
              {
                id: 'r',
                titulo: 'Efeito no reservado',
                numerica: true,
                celula: (x) => formatarMilesimos(x.deltaReservado),
              },
              {
                id: 'o',
                titulo: 'Origem',
                celula: (x) =>
                  x.referenciaTipo ? `${x.referenciaTipo} #${idCurto(x.referenciaId ?? '')}` : '—',
              },
            ]}
          />
        )
      }
    </Carga>
  );
}

type Aba = 'saldos' | 'lotes' | 'alertas' | 'movimentos' | 'inventario';

/** Estoque (03C): saldos, lotes e movimentos. Somente leitura; escritas pela Central. */
const ROTULO_JANELA: Readonly<Record<string, string>> = {
  '7d': 'vence em até 7 dias',
  '2d': 'vence em até 2 dias',
  '1d': 'vence amanhã',
  hoje: 'vence hoje',
  vencido: 'já venceu',
};

/** Alertas de validade abertos (calculados pelo servidor). Só leitura; cada um leva ao lote. */
function Alertas() {
  const { estado, recarregar } = useConsulta('/api/alertas', validarAlertasDeEstoque);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando alertas de validade">
      {(lista) =>
        lista.length === 0 ? (
          <EstadoVazio>Nenhum alerta de validade aberto.</EstadoVazio>
        ) : (
          <>
            <p className="nota">
              Avisos de validade calculados pelo servidor pelo dia local da empresa. Para agir,
              registre pelo Informar (movimento de lote); a decisão passa pela Central.
            </p>
            <ul className="lista-simples" aria-label="Alertas de validade">
              {lista.map((a) => (
                <li key={a.id}>
                  {a.itemTipo === 'lote' ? (
                    <Link className="link-alvo" para={`/estoque/lote/${a.itemId}`}>
                      Lote #{idCurto(a.itemId)}
                    </Link>
                  ) : (
                    `${a.itemTipo} #${idCurto(a.itemId)}`
                  )}{' '}
                  · <span className="nota">{ROTULO_JANELA[a.janela] ?? `janela ${a.janela}`}</span>
                </li>
              ))}
            </ul>
          </>
        )
      }
    </Carga>
  );
}

const ROTULO_SITUACAO = {
  nao_contado: 'Ainda não contado (continua como registrado)',
  movimentado_apos_abertura: 'Contagem desatualizada: recontar',
  sem_divergencia: 'Confere',
  divergente: 'Divergente',
} as const;

function DetalheDoInventario({ id }: { id: string }) {
  const { estado, recarregar } = useConsulta(`/api/estoque/inventarios/${id}`, validarInventario);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando inventário">
      {(d) => (
        <>
          <p className="nota">
            Ordem sugerida de contagem: o que vence primeiro. {d.divergencias} divergência(s)
            apurada(s); {d.ajustesAplicados} de {d.divergenciasRegistradas} ajuste(s) aplicado(s).
            Lote não contado não é zero.
          </p>
          <Tabela
            legenda="Lotes do inventário"
            linhas={d.lotes}
            chave={(l) => l.loteId}
            colunas={[
              { id: 'i', titulo: 'Item', celula: (l) => l.item ?? idCurto(l.loteId) },
              {
                id: 'v',
                titulo: 'Validade',
                celula: (l) => l.validade ?? 'Sem validade informada',
              },
              {
                id: 'r',
                titulo: 'Saldo de referência',
                celula: (l) => formatarMilesimos(l.referenciaMilesimos),
              },
              {
                id: 'c',
                titulo: 'Contado',
                celula: (l) =>
                  l.contadoMilesimos === null
                    ? 'Não contado'
                    : formatarMilesimos(l.contadoMilesimos),
              },
              {
                id: 's',
                titulo: 'Situação',
                celula: (l) => (
                  <Etiqueta
                    tom={
                      l.situacao === 'divergente'
                        ? 'atencao'
                        : l.situacao === 'sem_divergencia'
                          ? 'sucesso'
                          : 'neutro'
                    }
                  >
                    {ROTULO_SITUACAO[l.situacao]}
                  </Etiqueta>
                ),
              },
              { id: 'j', titulo: 'Justificativa', celula: (l) => l.justificativa ?? '—' },
            ]}
          />
        </>
      )}
    </Carga>
  );
}

/** D11: inventário físico guiado. Contagem e ajuste só por proposta aprovada; aqui é leitura. */
function Inventario() {
  const fuso = useFuso();
  const { estado, recarregar } = useConsulta('/api/estoque/inventarios', validarInventarios);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando inventários">
      {(lista) => {
        const atual = lista[0];
        return lista.length === 0 ? (
          <EstadoVazio>Nenhum inventário aberto ainda. Abra um pelo Informar.</EstadoVazio>
        ) : (
          <>
            <Tabela
              legenda="Inventários"
              linhas={lista}
              chave={(i) => i.id}
              colunas={[
                {
                  id: 'e',
                  titulo: 'Situação',
                  celula: (i) => (i.estado === 'aberto' ? 'Aberto' : 'Encerrado'),
                },
                { id: 'a', titulo: 'Aberto em', celula: (i) => formatarInstante(i.abertoEm, fuso) },
                { id: 'l', titulo: 'Lotes contados', celula: (i) => `${i.contados} de ${i.lotes}` },
                { id: 'o', titulo: 'Observação', celula: (i) => i.observacao ?? '—' },
              ]}
            />
            {atual ? <DetalheDoInventario key={atual.id} id={atual.id} /> : null}
          </>
        );
      }}
    </Carga>
  );
}

function ResumoEstoque() {
  const alertas = useAlertasEstoque(true);
  return (
    <ResumoDaTela rotulo="Resumo do estoque">
      <CartaoEstoqueValidade carga={alertas} />
    </ResumoDaTela>
  );
}

export function Estoque() {
  const [aba, setAba] = useState<Aba>('saldos');
  const { sessao } = useSessaoAtiva();
  const verAlertas = pode(sessao, 'alertas:ler');
  return (
    <>
      <h1>Estoque</h1>
      <p className="nota">
        Quantidades em unidades do item (gramas, mililitros ou unidades). Movimentos entram pela
        Central de aprovações.
      </p>
      {verAlertas ? <ResumoEstoque /> : null}
      <AtalhosDeRegistro
        rotulo="Registrar no estoque"
        ids={[
          'estoque_inicial',
          'movimento_lote',
          'recebimento',
          'inventario_abertura',
          'inventario_contagem',
          'inventario_encerramento',
        ]}
      />
      <Abas
        rotulo="Áreas do estoque"
        ativa={aba}
        aoMudar={setAba}
        abas={[
          { id: 'saldos', titulo: 'Saldos' },
          { id: 'lotes', titulo: 'Lotes' },
          ...(verAlertas ? [{ id: 'alertas' as const, titulo: 'Alertas de validade' }] : []),
          { id: 'movimentos', titulo: 'Movimentos' },
          { id: 'inventario' as const, titulo: 'Inventário' },
        ]}
      />
      {aba === 'saldos' ? (
        <Saldos />
      ) : aba === 'lotes' ? (
        <Lotes />
      ) : aba === 'alertas' && verAlertas ? (
        <Alertas />
      ) : aba === 'inventario' ? (
        <Inventario />
      ) : (
        <Movimentos />
      )}
    </>
  );
}

export function LoteDetalhe({ id }: { id: string }) {
  const fuso = useFuso();
  const { estado, recarregar } = useConsulta(`/api/estoque/lotes/${id}`, validarLoteDetalhe);
  const nomes = useNomes();
  return (
    <>
      <Voltar para="/estoque" rotulo="Voltar ao estoque" />
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando o lote">
        {(d) => {
          const l = d.lote;
          const ehInsumo = l.itemTipo === 'insumo';
          const unidade = ehInsumo ? nomes.unidadeInsumo(l.insumoId ?? '') : 'un';
          const al = l.alergenicos;
          return (
            <>
              <h1>Lote #{idCurto(l.id)}</h1>
              <p>
                <Etiqueta>{rotuloEstadoLote(l.estado)}</Etiqueta>
              </p>
              <Secao titulo="Dados">
                <Campos
                  itens={[
                    [
                      'Item',
                      ehInsumo
                        ? nomes.nomeInsumo(l.insumoId ?? '')
                        : nomes.nomeProduto(l.produtoId ?? ''),
                    ],
                    ['Origem', rotuloOrigemLote(l.origemTipo)],
                    [
                      'Fabricado em',
                      l.fabricadoEm ? formatarData(l.fabricadoEm) : <SemInformacao />,
                    ],
                    [
                      'Validade',
                      l.validade ? (
                        <>
                          {formatarData(l.validade)} ({rotuloValidade(l.validadeStatus)})
                        </>
                      ) : (
                        <SemInformacao />
                      ),
                    ],
                    ['Conservação', l.conservacaoStatus],
                    ['Saldo', formatarMilesimos(l.saldoMilesimos, unidade)],
                    ['Reservado', formatarMilesimos(l.reservadoMilesimos, unidade)],
                  ]}
                />
              </Secao>
              <Secao titulo="Alergênicos">
                <Campos
                  itens={[
                    [
                      'Declarados',
                      al.declarados.length ? al.declarados.join(', ') : 'Nenhum declarado',
                    ],
                    [
                      'Incertos (a confirmar)',
                      al.incertos.length
                        ? `${al.incertos.length} ingrediente(s) sem informação`
                        : 'Nenhum',
                    ],
                    [
                      'Contaminação cruzada',
                      al.contaminacaoCruzada === 'nao_avaliada'
                        ? 'Não avaliada'
                        : al.contaminacaoCruzada,
                    ],
                    ['Ausência de alergênicos comprovada', al.ausenciaComprovada ? 'Sim' : 'Não'],
                  ]}
                />
                <p className="nota">
                  Informação incerta nunca é apresentada como ausência de alergênico.
                </p>
              </Secao>
              <RastreioLote id={l.id} />
              <Secao titulo="Movimentos do lote">
                {d.movimentos.length === 0 ? (
                  <p className="nota">Nenhum movimento.</p>
                ) : (
                  <Tabela
                    legenda="Movimentos do lote"
                    linhas={d.movimentos}
                    chave={(m) => m.id}
                    colunas={[
                      {
                        id: 'd',
                        titulo: 'Quando',
                        celula: (m) => formatarInstante(m.criadoEm, fuso),
                      },
                      {
                        id: 't',
                        titulo: 'Tipo',
                        celula: (m) => rotuloTipoMovimentoEstoque(m.tipo),
                      },
                      {
                        id: 'f',
                        titulo: 'Efeito no físico',
                        numerica: true,
                        celula: (m) => formatarMilesimos(m.deltaFisico, unidade),
                      },
                      {
                        id: 'r',
                        titulo: 'Efeito no reservado',
                        numerica: true,
                        celula: (m) => formatarMilesimos(m.deltaReservado, unidade),
                      },
                    ]}
                  />
                )}
              </Secao>
              {d.consumosDeOrigem.length > 0 ? (
                <Secao titulo="Insumos consumidos para produzir este lote">
                  <Tabela
                    legenda="Consumos de origem"
                    linhas={d.consumosDeOrigem}
                    chave={(c) => c.id}
                    colunas={[
                      { id: 'i', titulo: 'Insumo', celula: (c) => nomes.nomeInsumo(c.insumoId) },
                      {
                        id: 'q',
                        titulo: 'Quantidade',
                        numerica: true,
                        celula: (c) =>
                          formatarMilesimos(c.quantidadeMilesimos, nomes.unidadeInsumo(c.insumoId)),
                      },
                      {
                        id: 'l',
                        titulo: 'Lote de origem',
                        celula: (c) => (
                          <Link className="link-alvo" para={`/estoque/lote/${c.loteId}`}>
                            #{idCurto(c.loteId)}
                          </Link>
                        ),
                      },
                    ]}
                  />
                </Secao>
              ) : null}
            </>
          );
        }}
      </Carga>
    </>
  );
}
