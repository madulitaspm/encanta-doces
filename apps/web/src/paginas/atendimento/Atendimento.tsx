import { useMemo, useRef, useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { CartaoIndicador } from '../../componentes/CartaoIndicador';
import { ResumoDaTela } from '../../componentes/ResumoDaTela';
import {
  validarAnaliseClientes,
  validarAtendimentos,
  validarCanais,
  validarClientes,
  validarRespostasRapidas,
  validarResumoWhatsapp,
  validarLimitesAutomaticos,
  ROTULO_CANAL,
  ROTULO_SEGMENTO,
} from '../../api/validadoresConclusao';
import { criarValidadorOcorrencias } from '../../api/validadoresCompras';
import { criarValidadorPaginaPedidos } from '../../api/validadores03c';
import { Link } from '../../app/roteador';
import { Botao } from '../../componentes/Botao';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { veDadosDeCliente, veTextoLivre } from '../../seguranca';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { PortaoProtecao } from '../comum/PortaoProtecao';
import { idCurto, rotuloEstadoPedido, rotuloModalidade } from '../comum/rotulos03c';
import { formatarCentavos } from '../../formato/centavos';
import { formatarData } from '../minha-empresa/periodo';
import { AtalhosDeRegistro } from '../comum/AtalhosDeRegistro';
import { CaixaUnificada } from './CaixaUnificada';
import { HistoricoCliente } from './HistoricoCliente';
import { RascunhoRespostaRapida } from './RascunhoRespostaRapida';

/** Pedidos que ainda pedem contato com o cliente (confirmar, avisar que ficou pronto, combinar entrega). */
const EM_ANDAMENTO = ['confirmado', 'em_producao', 'pronto'];

function PedidosEmAndamento() {
  const { sessao } = useSessaoAtiva();
  const cliente = veDadosDeCliente(sessao.perfil);
  const validar = useMemo(() => criarValidadorPaginaPedidos(sessao.perfil), [sessao.perfil]);
  const { estado, recarregar } = useConsulta('/api/pedidos?limite=200', validar);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando pedidos">
      {(pagina) => {
        const lista = pagina.itens
          .filter((p) => EM_ANDAMENTO.includes(p.estado))
          .sort((a, b) => a.dataEntregaPrevista.localeCompare(b.dataEntregaPrevista));
        return lista.length === 0 ? (
          <EstadoVazio>Nenhum pedido em andamento para acompanhar.</EstadoVazio>
        ) : (
          <Tabela
            legenda="Pedidos em andamento"
            linhas={lista}
            chave={(p) => p.id}
            colunas={[
              {
                id: 'p',
                titulo: 'Pedido',
                celula: (p) => (
                  <Link className="link-alvo" para={`/pedidos/${p.id}`}>
                    #{idCurto(p.id)}
                  </Link>
                ),
              },
              {
                id: 'e',
                titulo: 'Situação',
                celula: (p) => <Etiqueta>{rotuloEstadoPedido(p.estado)}</Etiqueta>,
              },
              {
                id: 'd',
                titulo: 'Entrega prevista',
                celula: (p) => formatarData(p.dataEntregaPrevista),
              },
              { id: 'm', titulo: 'Modalidade', celula: (p) => rotuloModalidade(p.modalidade) },
              ...(cliente
                ? [
                    {
                      id: 'c',
                      titulo: 'Cliente',
                      celula: (p: (typeof lista)[number]) => p.clienteNome ?? 'Não informado',
                    },
                    {
                      id: 'k',
                      titulo: 'Contato',
                      celula: (p: (typeof lista)[number]) => p.clienteContato ?? 'Não informado',
                    },
                  ]
                : []),
            ]}
          />
        );
      }}
    </Carga>
  );
}

function Ocorrencias() {
  const { sessao } = useSessaoAtiva();
  const livre = veTextoLivre(sessao.perfil);
  const validar = useMemo(() => criarValidadorOcorrencias(livre), [livre]);
  const { estado, recarregar } = useConsulta('/api/ocorrencias-entrega', validar);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando ocorrências">
      {(lista) =>
        lista.length === 0 ? (
          <EstadoVazio>Nenhuma ocorrência de entrega pendente.</EstadoVazio>
        ) : (
          <Tabela
            legenda="Ocorrências de entrega pendentes"
            linhas={lista}
            chave={(o) => o.id}
            colunas={[
              {
                id: 'p',
                titulo: 'Pedido',
                celula: (o) => (
                  <Link className="link-alvo" para={`/pedidos/${o.pedidoId}`}>
                    #{idCurto(o.pedidoId)}
                  </Link>
                ),
              },
              { id: 'd', titulo: 'Data', celula: (o) => formatarData(o.dataEfetiva) },
              ...(livre
                ? [
                    {
                      id: 'm',
                      titulo: 'Motivo',
                      celula: (o: (typeof lista)[number]) => o.motivo ?? '—',
                    },
                  ]
                : []),
            ]}
          />
        )
      }
    </Carga>
  );
}

const CANAL: Readonly<Record<string, string>> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  telefone: 'Telefone',
  presencial: 'Presencial',
  email: 'E-mail',
  outro: 'Outro',
};

function Clientes() {
  const { estado, recarregar } = useConsulta('/api/clientes', validarClientes);
  const [clienteId, selecionarCliente] = useState<string | null>(null);
  const botaoDeOrigem = useRef<HTMLButtonElement | null>(null);
  const fechar = () => {
    selecionarCliente(null);
    botaoDeOrigem.current?.focus();
  };
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando clientes">
      {(lista) =>
        lista.length === 0 ? (
          <EstadoVazio>
            Nenhum cliente cadastrado. Cadastre pelo <Link para="/informar">Informar</Link>.
          </EstadoVazio>
        ) : (
          <>
            <Tabela
              legenda="Clientes cadastrados"
              linhas={lista}
              chave={(c) => c.id}
              colunas={[
                { id: 'n', titulo: 'Nome', celula: (c) => c.nome },
                { id: 'c', titulo: 'Contato', celula: (c) => c.contato ?? 'Não informado' },
                {
                  id: 'k',
                  titulo: 'Canal',
                  celula: (c) => (c.canal ? (CANAL[c.canal] ?? c.canal) : '—'),
                },
                {
                  id: 's',
                  titulo: 'Situação',
                  celula: (c) => (
                    <Etiqueta tom={c.ativo ? 'sucesso' : 'neutro'}>
                      {c.ativo ? 'Ativo' : 'Inativo'}
                    </Etiqueta>
                  ),
                },
                {
                  id: 'h',
                  titulo: 'Histórico',
                  celula: (c) => (
                    <Botao
                      variante="secundario"
                      aria-label={`Ver histórico de ${c.nome}`}
                      aria-expanded={clienteId === c.id}
                      onClick={(e) => {
                        botaoDeOrigem.current = e.currentTarget;
                        selecionarCliente(c.id);
                      }}
                    >
                      Ver histórico
                    </Botao>
                  ),
                },
              ]}
            />
            {clienteId && lista.some((c) => c.id === clienteId) ? (
              <HistoricoCliente key={clienteId} clienteId={clienteId} aoFechar={fechar} />
            ) : null}
          </>
        )
      }
    </Carga>
  );
}

/**
 * D05: clientes recorrentes, recompra e possíveis duplicidades, SÓ pelos pedidos vinculados por
 * identificador. "Possível duplicidade" é um sinal para você decidir: nada é unido sozinho.
 */
function AnaliseDeClientes() {
  const { estado, recarregar } = useConsulta('/api/clientes/analise', validarAnaliseClientes);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando análise de clientes">
      {(p) => (
        <>
          <p className="nota">
            Recorrente = {p.criterio}. {p.semVinculo} cliente(s) ainda sem pedido vinculado: ligue
            os pedidos pelo <Link para="/informar">Informar</Link>.
          </p>
          {p.clientes.length === 0 ? (
            <EstadoVazio>Nenhum cliente ativo para analisar.</EstadoVazio>
          ) : (
            <Tabela
              legenda="Clientes recorrentes e recompra"
              linhas={p.clientes}
              chave={(c) => c.id}
              colunas={[
                { id: 'n', titulo: 'Cliente', celula: (c) => c.nome },
                { id: 'p', titulo: 'Pedidos', celula: (c) => String(c.pedidos) },
                {
                  id: 'r',
                  titulo: 'Recorrente',
                  celula: (c) => (
                    <Etiqueta tom={c.recorrente ? 'sucesso' : 'neutro'}>
                      {c.recorrente ? 'Sim' : 'Não'}
                    </Etiqueta>
                  ),
                },
                {
                  id: 'u',
                  titulo: 'Último pedido',
                  celula: (c) => formatarData(c.ultimoPedido),
                },
                {
                  id: 'sg',
                  titulo: 'Segmento',
                  celula: (c) => ROTULO_SEGMENTO[c.segmento] ?? c.segmento,
                },
                {
                  id: 'v',
                  titulo: 'Valor combinado',
                  celula: (c) =>
                    c.valorCentavos === null ? 'Sem informação' : formatarCentavos(c.valorCentavos),
                },
                {
                  id: 'tk',
                  titulo: 'Ticket médio',
                  celula: (c) =>
                    c.ticketMedioCentavos === null
                      ? 'Sem informação'
                      : formatarCentavos(c.ticketMedioCentavos),
                },
                {
                  id: 'i',
                  titulo: 'Intervalo médio',
                  celula: (c) =>
                    c.intervaloMedioDias === null
                      ? 'Sem informação'
                      : `${c.intervaloMedioDias} dias`,
                },
                {
                  id: 'e',
                  titulo: 'Recompra esperada',
                  celula: (c) =>
                    c.recompraEsperadaEm === null
                      ? 'Sem informação'
                      : `${formatarData(c.recompraEsperadaEm)}${c.recompraEmAtraso ? ' (passou)' : ''}`,
                },
              ]}
            />
          )}
          {p.criterioSegmentos ? <p className="nota">{p.criterioSegmentos}</p> : null}
          <h3>Possíveis duplicidades</h3>
          {p.duplicidades.length === 0 ? (
            <p className="nota">Nenhum sinal de cadastro repetido.</p>
          ) : (
            <ul className="lista-simples" aria-label="Possíveis duplicidades">
              {p.duplicidades.map((d) => (
                <li key={`${d.motivo}-${d.clientes.map((c) => c.id).join('-')}`}>
                  {d.motivo === 'mesmo_contato' ? 'Mesmo contato' : 'Mesmo nome'}:{' '}
                  {d.clientes.map((c) => c.nome).join(' · ')}
                </li>
              ))}
            </ul>
          )}
          <p className="nota">{p.aviso}</p>
        </>
      )}
    </Carga>
  );
}

/**
 * D06: configuração dos canais (tom, horário, mensagens padrão). É texto de apoio ao Mensageiro:
 * nada é enviado. Canal sem configuração aparece como "ainda não configurado" (nada é inventado).
 */
function Canais() {
  const { estado, recarregar } = useConsulta('/api/canais', validarCanais);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando canais">
      {(p) => (
        <>
          {p.canais.length === 0 ? (
            <EstadoVazio>
              Nenhum canal configurado ainda. Configure pelo <Link para="/informar">Informar</Link>.
            </EstadoVazio>
          ) : (
            <Tabela
              legenda="Configuração dos canais"
              linhas={p.canais}
              chave={(c) => c.canal}
              colunas={[
                { id: 'c', titulo: 'Canal', celula: (c) => ROTULO_CANAL[c.canal] ?? c.canal },
                { id: 't', titulo: 'Tom', celula: (c) => c.tom ?? 'Não informado' },
                { id: 'h', titulo: 'Horário', celula: (c) => c.horario ?? 'Não informado' },
                {
                  id: 's',
                  titulo: 'Saudação padrão',
                  celula: (c) => c.saudacao ?? 'Não informada',
                },
                {
                  id: 'f',
                  titulo: 'Fora do horário',
                  celula: (c) => c.foraHorario ?? 'Não informada',
                },
                {
                  id: 'o',
                  titulo: 'Orientações',
                  celula: (c) => c.orientacoes ?? 'Não informadas',
                },
              ]}
            />
          )}
          {p.naoConfigurados.length > 0 ? (
            <p className="nota">
              Ainda não configurados:{' '}
              {p.naoConfigurados.map((k) => ROTULO_CANAL[k] ?? k).join(', ')}. O Mensageiro usa um
              tom neutro nesses canais. Nada é enviado automaticamente.
            </p>
          ) : null}
        </>
      )}
    </Carga>
  );
}

/** D06: modelos de resposta. Variáveis autorizadas; nada é enviado. */
function RespostasRapidas() {
  const { estado, recarregar } = useConsulta('/api/respostas-rapidas', validarRespostasRapidas);
  const [modeloId, escolherModelo] = useState<string | null>(null);
  const gatilho = useRef<HTMLButtonElement | null>(null);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando respostas rápidas">
      {(lista) => {
        const modelo = lista.find((r) => r.id === modeloId && r.ativa);
        return lista.length === 0 ? (
          <EstadoVazio>
            Nenhuma resposta rápida cadastrada. Crie pelo <Link para="/informar">Informar</Link>.
          </EstadoVazio>
        ) : (
          <>
            <Tabela
              legenda="Respostas rápidas"
              linhas={lista}
              chave={(r) => r.id}
              colunas={[
                { id: 't', titulo: 'Título', celula: (r) => r.titulo },
                {
                  id: 'c',
                  titulo: 'Canal',
                  celula: (r) => (r.canal ? (ROTULO_CANAL[r.canal] ?? r.canal) : 'Qualquer canal'),
                },
                { id: 'x', titulo: 'Texto', celula: (r) => r.texto },
                { id: 'a', titulo: 'Situação', celula: (r) => (r.ativa ? 'Ativa' : 'Desativada') },
                {
                  id: 'r',
                  titulo: 'Rascunho',
                  celula: (r) =>
                    r.ativa ? (
                      <Botao
                        variante="secundario"
                        aria-label={`Preparar rascunho: ${r.titulo}`}
                        aria-expanded={modelo?.id === r.id}
                        onClick={(e) => {
                          gatilho.current = e.currentTarget;
                          escolherModelo(r.id);
                        }}
                      >
                        Preparar rascunho
                      </Botao>
                    ) : (
                      '—'
                    ),
                },
              ]}
            />
            {modelo ? (
              <RascunhoRespostaRapida
                key={modelo.id}
                modeloId={modelo.id}
                titulo={modelo.titulo}
                aoFechar={() => {
                  escolherModelo(null);
                  gatilho.current?.focus();
                }}
              />
            ) : null}
          </>
        );
      }}
    </Carga>
  );
}

function Atendimentos() {
  const { estado, recarregar } = useConsulta('/api/atendimentos', validarAtendimentos);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando atendimentos">
      {(lista) =>
        lista.length === 0 ? (
          <EstadoVazio>Nenhum atendimento registrado.</EstadoVazio>
        ) : (
          <Tabela
            legenda="Histórico de atendimentos"
            linhas={lista}
            chave={(a) => a.id}
            colunas={[
              { id: 'd', titulo: 'Data', celula: (a) => formatarData(a.data) },
              { id: 'c', titulo: 'Cliente', celula: (a) => a.clienteNome },
              { id: 'k', titulo: 'Canal', celula: (a) => CANAL[a.canal] ?? a.canal },
              { id: 'o', titulo: 'Tratado', celula: (a) => a.observacoes },
              {
                id: 'r',
                titulo: 'Rascunho de mensagem (não enviado)',
                celula: (a) => a.rascunho ?? '—',
              },
              {
                id: 'p',
                titulo: 'Pedido',
                celula: (a) =>
                  a.pedidoId ? (
                    <Link className="link-alvo" para={`/pedidos/${a.pedidoId}`}>
                      #{idCurto(a.pedidoId)}
                    </Link>
                  ) : (
                    '—'
                  ),
              },
              {
                id: 's',
                titulo: 'Situação',
                celula: (a) => (
                  <Etiqueta tom={a.status === 'resolvido' ? 'sucesso' : 'atencao'}>
                    {a.status === 'resolvido' ? 'Resolvido' : 'Em aberto'}
                  </Etiqueta>
                ),
              },
            ]}
          />
        )
      }
    </Carga>
  );
}

/**
 * Atendimento: o que pede contato com o cliente hoje (pedidos em andamento e ocorrências de
 * entrega pendentes). Só leitura; mensagens ao cliente são rascunhos do Mensageiro e passam pela
 * Central. Nenhum canal externo é usado.
 */
const ROTULO_STATUS_WHATSAPP: Record<string, string> = {
  sent: 'Enviadas',
  delivered: 'Entregues',
  read: 'Lidas',
  failed: 'Com falha',
};

/**
 * Resumo do WhatsApp: conversas, janela de 24 h aberta, atendimento humano, entrega e mensagens
 * cobráveis informadas pela Meta. Só leitura; nenhum valor em reais é calculado ou estimado.
 */
function ResumoWhatsapp() {
  const { estado, recarregar } = useConsulta('/api/social/whatsapp/resumo', validarResumoWhatsapp);
  return (
    <Secao titulo="WhatsApp (resumo)">
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando resumo do WhatsApp">
        {(r) =>
          r.total === 0 && r.entrega.length === 0 ? (
            <EstadoVazio>
              Nenhuma conversa de WhatsApp registrada. A integração segue desativada.
            </EstadoVazio>
          ) : (
            <>
              <ul className="lista-simples" aria-label="Conversas do WhatsApp">
                <li>Conversas: {r.total}</li>
                <li>Com janela de 24 h aberta (podem receber resposta livre): {r.janelaAberta}</li>
                <li>Em atendimento humano: {r.atendimentoHumano}</li>
              </ul>
              <ul className="lista-simples" aria-label="Entrega das mensagens">
                {r.entrega.map((e) => (
                  <li key={e.status}>
                    {ROTULO_STATUS_WHATSAPP[e.status] ?? e.status}: {e.quantidade}
                  </li>
                ))}
              </ul>
              {r.cobraveis.length > 0 ? (
                <ul className="lista-simples" aria-label="Mensagens cobráveis em 30 dias">
                  {r.cobraveis.map((m) => (
                    <li key={m.categoria}>
                      Cobráveis (30 dias), {m.categoria.replace(/_/g, ' ')}: {m.quantidade}
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="nota">{r.observacao}</p>
            </>
          )
        }
      </Carga>
    </Secao>
  );
}

const ROTULO_LIMITE: Record<string, string> = {
  mensagem_sem_resposta_horas: 'Mensagem sem resposta',
  conteudo_sem_agenda_dias: 'Conteúdo aprovado sem agenda',
};

/**
 * Limites das sugestões automáticas. Sem limite definido a sugestão fica DESLIGADA (nada é presumido).
 * Definir, alterar ou desativar abre o formulário do Informar; a decisão é da Central de Aprovações.
 */
function LimitesAutomaticos() {
  const { estado, recarregar } = useConsulta('/api/automacao/limites', validarLimitesAutomaticos);
  return (
    <Secao titulo="Sugestões automáticas (limites)">
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando limites">
        {(limites) => (
          <>
            <ul className="lista-simples" aria-label="Limites das sugestões automáticas">
              {limites.map((l) => (
                <li key={l.chave}>
                  <strong>{ROTULO_LIMITE[l.chave] ?? l.chave}</strong> ·{' '}
                  {l.ativo
                    ? `ativa a partir de ${l.valor} ${l.unidade} (versão ${l.versao})`
                    : 'desligada: nenhum limite definido'}
                </li>
              ))}
            </ul>
            <p className="nota">
              <Link para="/informar?form=limite_automacao">Definir ou desativar um limite</Link>. As
              sugestões só aparecem no Planner depois que o limite é aprovado na Central.
            </p>
          </>
        )}
      </Carga>
    </Secao>
  );
}

/** Faixa de indicadores (dentro do portão de proteção): só a contagem da lista que a tela já lê. */
function ResumoAtendimento() {
  const clientes = useConsulta('/api/clientes', validarClientes);
  return (
    <ResumoDaTela rotulo="Resumo do atendimento">
      <CartaoIndicador
        titulo="Clientes cadastrados"
        icone="usuario"
        fonte="Clientes (/api/clientes)"
      >
        <p className="cartao-valor">
          {clientes.estado.tipo === 'ok' ? clientes.estado.dados.length : '—'}
        </p>
        <p className="nota">Clientes cadastrados.</p>
      </CartaoIndicador>
    </ResumoDaTela>
  );
}

export function Atendimento() {
  const { sessao } = useSessaoAtiva();
  return (
    <>
      <h1>Atendimento</h1>
      <AtalhosDeRegistro
        rotulo="Registrar no atendimento"
        ids={[
          'cliente',
          'atendimento',
          'pedido_cliente',
          'pedido_origem',
          'canal_config',
          'resposta_rapida',
        ]}
      />
      <p className="nota">
        Pedidos que ainda pedem contato e ocorrências de entrega por resolver.
        {pode(sessao, 'entradas:ler') ? (
          <>
            {' '}
            Para preparar uma mensagem ao cliente, fale com o{' '}
            <Link para="/conselho/atendimento">Mensageiro</Link>: ele só escreve rascunhos, e nada é
            enviado sem a sua decisão.
          </>
        ) : null}
      </p>
      <PortaoProtecao restrito={!veDadosDeCliente(sessao.perfil) || !veTextoLivre(sessao.perfil)}>
        <ResumoAtendimento />
        <Secao titulo="Pedidos em andamento">
          <PedidosEmAndamento />
        </Secao>
        <Secao titulo="Clientes">
          <Clientes />
        </Secao>
        <Secao titulo="Clientes recorrentes e recompra">
          <AnaliseDeClientes />
        </Secao>
        <CaixaUnificada />
        <ResumoWhatsapp />
        <LimitesAutomaticos />
        <Secao titulo="Canais de atendimento">
          <Canais />
        </Secao>
        <Secao titulo="Respostas rápidas">
          <p className="nota">
            Variáveis autorizadas: nome_cliente, nome_empresa, produto, data_entrega,
            horario_atendimento. As mensagens são só preparadas para você revisar: nada é enviado
            automaticamente.
          </p>
          <RespostasRapidas />
        </Secao>
        <Secao titulo="Histórico de atendimentos">
          <Atendimentos />
        </Secao>
        <Secao titulo="Ocorrências de entrega pendentes">
          <Ocorrencias />
        </Secao>
      </PortaoProtecao>
    </>
  );
}
