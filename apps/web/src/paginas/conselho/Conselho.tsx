import { SinaisDoConselho } from './SinaisDoConselho';
import { nomeDoGuardiao } from '../central/rotulos';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ErroApi } from '../../api/erros';
import { useConsulta } from '../../api/useConsulta';
import {
  validarConversaCriada,
  validarConversaDetalhe,
  validarMensagensAnteriores,
  validarConversas,
  validarMensagemEnviada,
  validarEstadoAgentes,
  validarSalas,
  type ConversaDetalhe,
  type MensagemConversa,
  type RespostaDoGuardiao,
  type Sala,
} from '../../api/validadores03e';
import { Link, navegar } from '../../app/roteador';
import { Botao } from '../../componentes/Botao';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Ativo } from '../../componentes/EspacoReservado';
import { UniversoConselho } from '../../componentes/UniversoConselho';
import { EstadoVazio } from '../../componentes/estados';
import { pode } from '../../sessao/permissoes';
import { useFuso, useSessaoAtiva } from '../../sessao/SessaoProvider';
import { CartaGuardiao, consultasDaCarta, estadoDaCarta, type EstadoCarta } from './CartaGuardiao';
import { apresentacaoDe } from './guardioes';
import { AnexosCampo } from '../../componentes/AnexosCampo';
import { useAnexos } from '../../anexos/anexos';
import { idCurto } from '../comum/rotulos03c';
import { formatarInstante } from '../minha-empresa/periodo';

const LIMITE_TEXTO = 4000;

export function novaChave(): string {
  if (typeof crypto.randomUUID === 'function') return `msg-${crypto.randomUUID()}`;
  const b = crypto.getRandomValues(new Uint8Array(16));
  return `msg-${[...b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

const ROTULO_FONTE: Readonly<Record<string, string>> = {
  banco: 'Sistema (dados da empresa)',
  pesquisa_externa: 'Pesquisa externa',
  conhecimento_geral: 'Conhecimento geral do modelo (não confirmado pelo sistema)',
  hipotese: 'Hipótese (não confirmada)',
};
const ROTULO_ACAO: Readonly<Record<string, string>> = {
  ferramenta: 'Consulta ou cálculo no sistema',
  proposta: 'Encaminhou à Central de aprovações',
  guardiao: 'Consultou outro guardião',
  memoria: 'Guardou na memória',
  pesquisa: 'Pesquisa externa',
  modelo: 'Modelo de IA',
};
const ROTULO_SITUACAO_PROPOSTA: Readonly<Record<string, string>> = {
  enviada_em_processamento: 'ENVIADA (em processamento)',
  aguardando_decisao: 'PROPOSTA — aguardando a decisão da proprietária',
  aprovada_execucao_pendente: 'APROVADA — execução ainda não concluída',
  aprovada_com_falha_na_execucao: 'APROVADA — a execução falhou ou ficou parcial',
  executada: 'EXECUTADA',
  rejeitada_ou_invalidada: 'NÃO APROVADA (rejeitada ou invalidada)',
  entrada_recusada: 'Entrada recusada pelo servidor',
  sem_proposta: 'Processada sem proposta',
};
const ROTULO_ESTADO_ACAO: Readonly<Record<string, string>> = {
  ok: 'feito',
  negada: 'NEGADO pelo servidor',
  erro: 'erro',
  limite: 'limite atingido',
  indisponivel: 'indisponível',
};
/** Mensagens fixas por CÓDIGO (nunca texto do provedor): a falha é dita, nada é inventado. */
const MOTIVO: Readonly<Record<string, string>> = {
  PROCESSAMENTO_INTERROMPIDO: 'O processamento foi interrompido. Você pode retomar esta resposta.',
  LIMITE_DIARIO:
    'O limite gratuito de uso de IA de hoje foi atingido. Nada foi respondido. Tente de novo mais tarde ou use os formulários em Informar.',
  LIMITE_DO_PROVEDOR:
    'O limite gratuito do serviço de IA foi atingido. Nada foi respondido. Tente de novo mais tarde.',
  PROVEDOR_INDISPONIVEL:
    'O serviço de IA está temporariamente indisponível. Nada foi respondido; envie a mensagem de novo mais tarde.',
  IA_NAO_CONFIGURADA: 'A IA real não está ligada neste ambiente.',
  JSON_INVALIDO:
    'O guardião não conseguiu formular uma resposta válida desta vez. Nada foi feito. Tente reformular a pergunta.',
  LIMITE_DE_PASSOS:
    'O guardião precisou de passos demais e parou. Nada foi feito. Tente uma pergunta mais objetiva.',
  LIMITE_DE_CHAMADAS:
    'O guardião atingiu o limite de chamadas ao modelo neste turno. Nada foi feito.',
  RESPOSTA_VAZIA: 'O modelo devolveu uma resposta vazia. Nada foi feito.',
  ORCAMENTO_INDETERMINADO:
    'Não foi possível verificar o limite de uso de IA. Por segurança, nada foi respondido.',
  TEMPO_ESGOTADO:
    'O serviço de IA demorou demais para responder. Nada foi respondido; envie a mensagem de novo.',
  USUARIO_INATIVO: 'Não foi possível identificar a pessoa desta conversa. Nada foi feito.',
};

/**
 * Resposta de um guardião (agente real) com o RESUMO VERIFICÁVEL do que ele fez: fontes e ações
 * registradas pelo servidor. Nunca mostra raciocínio interno do modelo.
 */
export function RespostaDoGuardiaoVista({
  r,
  sala,
  conversaId,
  aoRetomar,
}: {
  r: RespostaDoGuardiao;
  sala: Sala;
  conversaId?: string;
  aoRetomar?: () => void;
}) {
  const { cliente, sessao } = useSessaoAtiva();
  const veCentral = pode(sessao, 'aprovacoes:ler');
  const [retomando, setRetomando] = useState(false);
  const [falhaRetomada, setFalhaRetomada] = useState(false);
  async function retomar() {
    if (!conversaId || retomando) return;
    setRetomando(true);
    setFalhaRetomada(false);
    try {
      await cliente.enviar(
        `/api/conversas/${encodeURIComponent(conversaId)}/retomar/${encodeURIComponent(r.id)}`,
        {},
        () => true,
      );
      aoRetomar?.();
    } catch {
      setFalhaRetomada(true);
    } finally {
      setRetomando(false);
    }
  }
  const falhou = r.estado === 'indisponivel' || r.estado === 'falhou';
  return (
    <div className="resposta-guardiao" role="group" aria-label={`Resposta de ${sala.nome}`}>
      <p className="nota">
        <strong>{sala.nome}</strong>
        {r.modelo ? ` · modelo ${r.modelo}` : ''}
      </p>
      {r.estado === 'pendente' ? (
        <p role="status">
          <Etiqueta tom="atencao">Preparando a resposta…</Etiqueta>{' '}
          <span className="nota">
            A tela atualiza sozinha; você também pode tocar em “Verificar situação”.
          </span>
        </p>
      ) : falhou ? (
        <p role="alert">
          <Etiqueta tom="critico">
            {r.estado === 'indisponivel' ? 'Indisponível agora' : 'Sem resposta'}
          </Etiqueta>{' '}
          {MOTIVO[r.erro ?? ''] ?? 'Nada foi respondido nem feito.'}
        </p>
      ) : (
        <>
          {r.estado === 'esclarecimento' ? (
            <p className="nota">O guardião precisa de um esclarecimento:</p>
          ) : null}
          <p className="texto-livre">{r.texto}</p>
        </>
      )}
      {r.podeRetomar && conversaId ? (
        <Botao variante="secundario" disabled={retomando} onClick={() => void retomar()}>
          Retomar resposta
        </Botao>
      ) : null}
      {falhaRetomada ? <p role="alert">Não foi possível retomar a resposta.</p> : null}
      {r.estado === 'pendente' ? null : (
        <details className="verificavel">
          <summary>O que o guardião fez e de onde veio a informação</summary>
          {r.acoes.length === 0 ? (
            <p className="nota">Nenhuma consulta, cálculo ou proposta foi feita nesta resposta.</p>
          ) : (
            <ol aria-label="Ações do guardião">
              {r.acoes.map((a) => (
                <li key={a.ordem}>
                  <strong>{ROTULO_ACAO[a.tipo] ?? a.tipo}</strong> · {a.resumo}{' '}
                  <Etiqueta tom={a.estado === 'ok' ? 'neutro' : 'atencao'}>
                    {ROTULO_ESTADO_ACAO[a.estado] ?? a.estado}
                  </Etiqueta>
                  {a.entradaId ? (
                    <span className="nota">
                      {' '}
                      · entrada <code>#{idCurto(a.entradaId)}</code>
                      {a.situacaoProposta ? (
                        <>
                          {' '}
                          ·{' '}
                          <strong>
                            {ROTULO_SITUACAO_PROPOSTA[a.situacaoProposta] ?? a.situacaoProposta}
                          </strong>
                        </>
                      ) : null}
                      {veCentral ? (
                        <>
                          {' '}
                          ·{' '}
                          <Link className="link-alvo" para="/central">
                            ver na Central
                          </Link>
                        </>
                      ) : null}
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
          {r.pareceres.length > 0 ? (
            <ul aria-label="Pareceres consultados">
              {r.pareceres.map((p) => (
                <li key={p.execucao}>
                  <strong>{nomeDoGuardiao(p.destino)}</strong> · solicitado por{' '}
                  {nomeDoGuardiao(p.solicitante)}
                  <p className="nota">Contexto: pergunta desta conversa · {p.estado}</p>
                  {p.texto ? <p className="texto-livre">{p.texto}</p> : null}
                  {p.fontes.length > 0 ? (
                    <p className="nota">
                      Fontes: {p.fontes.map((f) => ROTULO_FONTE[f] ?? f).join(', ')}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {r.numeros.length > 0 ? (
            <ul aria-label="Números citados">
              {r.numeros.map((n, i) => (
                <li key={i}>
                  <strong>{n.rotulo}:</strong> {n.valor}{' '}
                  <Etiqueta tom={n.tipo === 'estimado' ? 'atencao' : 'neutro'}>
                    {n.tipo === 'estimado'
                      ? 'ESTIMADO (não confirmado)'
                      : n.tipo === 'calculado'
                        ? 'calculado pelo sistema'
                        : 'confirmado no sistema'}
                  </Etiqueta>{' '}
                  <span className="nota">{n.origem}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {r.fontes.length > 0 ? (
            <ul aria-label="Fontes declaradas">
              {r.fontes.map((f, i) => (
                <li key={i}>
                  <Etiqueta tom={f.tipo === 'banco' ? 'neutro' : 'atencao'}>
                    {ROTULO_FONTE[f.tipo] ?? f.tipo}
                  </Etiqueta>{' '}
                  <span className="nota">{f.detalhe}</span>
                </li>
              ))}
            </ul>
          ) : r.estado === 'respondida' ? (
            <p className="nota">Nenhuma fonte declarada.</p>
          ) : null}
          <p className="nota">
            Isto é o registro do servidor (consultas, cálculos e propostas). O guardião só propõe:
            nada vale sem a decisão da proprietária.
          </p>
        </details>
      )}
    </div>
  );
}

/** Linha do tempo de UMA mensagem: enviada → interpretada → proposta criada (sem inventar etapas). */
function LinhaDoTempo({ m }: { m: MensagemConversa }) {
  const { sessao } = useSessaoAtiva();
  const veCentral = pode(sessao, 'aprovacoes:ler');
  const s = m.situacao;
  return (
    <ol className="linha-do-tempo" aria-label="Situação da mensagem">
      <li>Enviada</li>
      {s === null ? (
        <li className="nota">Situação indisponível.</li>
      ) : s.status === 'recebida' ? (
        <li>
          <Etiqueta tom="atencao">Aguardando processamento</Etiqueta>
        </li>
      ) : s.status === 'falhou' ? (
        <li>
          <Etiqueta tom="critico">
            Não foi interpretada{s.erroCodigo ? ` (${s.erroCodigo})` : ''}
          </Etiqueta>{' '}
          <span className="nota">
            A IA é <strong>simulada</strong> e só entende textos de teste conhecidos: nada foi
            inventado. Use o formulário em{' '}
            <Link className="link-alvo" para="/informar">
              Informar
            </Link>
            .
          </span>
        </li>
      ) : (
        <>
          <li>
            Interpretada <Etiqueta tom="neutro">IA simulada</Etiqueta>
          </li>
          {s.grupo ? (
            <li>
              Proposta criada: <strong>{s.grupo.titulo}</strong>
              {veCentral ? (
                <>
                  {' '}
                  ·{' '}
                  <Link className="link-alvo" para="/central">
                    Abrir a Central de aprovações
                  </Link>
                </>
              ) : (
                <> · aguardando a decisão da proprietária.</>
              )}
              {s.grupo.perguntas.length === 0 && s.grupo.quantidadePerguntas > 0 ? (
                <span className="nota">
                  {' '}
                  ({s.grupo.quantidadePerguntas} pergunta(s) para quem decide, na Central)
                </span>
              ) : null}
              {s.grupo.perguntas.length > 0 ? (
                <ul className="lista-simples">
                  {s.grupo.perguntas.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              ) : null}
            </li>
          ) : (
            <li className="nota">Processada sem proposta nova.</li>
          )}
        </>
      )}
    </ol>
  );
}

/**
 * Mensagens da conversa: a página inicial traz as MAIS RECENTES (A018-04); as anteriores são
 * carregadas sob demanda, sem repetir nem apagar o que está na tela. Se a conversa for recarregada
 * (nova mensagem), as páginas anteriores acumuladas são descartadas e voltam a ser pedidas.
 */
function Historico({
  c,
  sala,
  recarregar,
}: {
  c: ConversaDetalhe;
  sala: Sala;
  recarregar: () => void;
}) {
  const { cliente } = useSessaoAtiva();
  const fuso = useFuso();
  const [s, setS] = useState<{
    origem: ConversaDetalhe;
    antigas: MensagemConversa[];
    cursor: string | null;
    carregando: boolean;
    falhou: boolean;
  } | null>(null);
  const vigente = s !== null && s.origem === c ? s : null;
  const antigas = vigente?.antigas ?? [];
  const cursor = vigente ? vigente.cursor : c.proximoCursor;
  const carregando = vigente?.carregando ?? false;

  const carregarAnteriores = () => {
    if (cursor === null || carregando) return;
    const acumuladas = antigas;
    setS({ origem: c, antigas: acumuladas, cursor, carregando: true, falhou: false });
    cliente
      .obter(
        `/api/conversas/${c.id}?cursor=${encodeURIComponent(cursor)}`,
        validarMensagensAnteriores,
      )
      .then((p) =>
        setS((atual) =>
          atual !== null && atual.origem === c
            ? {
                origem: c,
                antigas: [...p.mensagens, ...atual.antigas],
                cursor: p.proximoCursor,
                carregando: false,
                falhou: false,
              }
            : atual,
        ),
      )
      .catch((e: unknown) => {
        if (e instanceof ErroApi && e.tipo === 'cancelado') return;
        setS((atual) =>
          atual !== null && atual.origem === c
            ? { ...atual, carregando: false, falhou: true }
            : atual,
        );
      });
  };

  const todas = [...antigas, ...c.mensagens];
  if (todas.length === 0 && !c.oculta) return <EstadoVazio>Nenhuma mensagem ainda.</EstadoVazio>;
  return (
    <>
      {cursor !== null ? (
        <div className="linha-botoes">
          <Botao variante="secundario" disabled={carregando} onClick={carregarAnteriores}>
            {carregando ? 'Carregando…' : 'Carregar mensagens anteriores'}
          </Botao>
        </div>
      ) : null}
      {vigente?.falhou ? (
        <p className="campo-erro" role="alert">
          Não foi possível carregar as mensagens anteriores. O que já está na tela foi mantido.
        </p>
      ) : null}
      {c.totalMensagens > todas.length ? (
        <p className="nota">
          Mostrando {todas.length} de {c.totalMensagens} mensagens.
        </p>
      ) : null}
      <ul className="lista-simples" aria-label="Mensagens">
        {todas.map((m) => (
          <li key={m.id} className="bolha">
            <p className="nota">Você · {formatarInstante(m.criadoEm, fuso)}</p>
            {m.conteudoOculto ? (
              <p className="nota">Conteúdo oculto.</p>
            ) : (
              <p className="texto-livre">{m.conteudo}</p>
            )}
            {m.conteudoOculto ? null : m.resposta ? (
              <RespostaDoGuardiaoVista
                r={m.resposta}
                sala={sala}
                conversaId={c.id}
                aoRetomar={recarregar}
              />
            ) : (
              <LinhaDoTempo m={m} />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function Conversa({
  id,
  sala,
  aoMudar,
  aoEstado,
}: {
  id: string;
  sala: Sala;
  aoMudar: () => void;
  aoEstado: (e: { estado: EstadoCarta; consultou: string[] }) => void;
}) {
  const { cliente } = useSessaoAtiva();
  const { estado, recarregar } = useConsulta(`/api/conversas/${id}`, validarConversaDetalhe);
  // Resposta do guardião em preparação: a tela se atualiza sozinha (no máximo 60 vezes, ~4 s cada).
  const tentativas = useRef(0);
  const aguardando =
    estado.tipo === 'ok' && estado.dados.mensagens.some((m) => m.resposta?.estado === 'pendente');
  useEffect(() => {
    if (!aguardando) {
      tentativas.current = 0;
      return;
    }
    if (tentativas.current >= 60) return;
    const t = setTimeout(() => {
      tentativas.current += 1;
      recarregar();
    }, 4000);
    return () => clearTimeout(t);
  }, [aguardando, estado, recarregar]);
  const [texto, setTexto] = useState('');
  const [chave, setChave] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const trava = useRef(false);
  const anexos = useAnexos(cliente);
  const respostas = estado.tipo === 'ok' ? estado.dados.mensagens.map((m) => m.resposta) : null;
  const estadoCarta = respostas ? estadoDaCarta(respostas, enviando) : null;
  const consultou = respostas ? consultasDaCarta(respostas) : [];
  const chaveConsulta = consultou.join('|');
  useEffect(() => {
    if (estadoCarta)
      aoEstado({ estado: estadoCarta, consultou: chaveConsulta ? chaveConsulta.split('|') : [] });
  }, [estadoCarta, chaveConsulta, aoEstado]);

  const enviar = async () => {
    if (trava.current) return;
    const t = texto.trim();
    if (t === '') return setFalha('Escreva a mensagem.');
    if (t.length > LIMITE_TEXTO) return setFalha(`No máximo ${LIMITE_TEXTO} caracteres.`);
    trava.current = true;
    setEnviando(true);
    setFalha(null);
    const k = chave ?? novaChave();
    setChave(k);
    try {
      // Documentos escolhidos são lidos UMA vez, antes da mensagem; se algum falhar, nada é enviado.
      if (!(await anexos.enviar('conversa', id))) {
        setFalha(
          'Algum documento não foi lido. Remova-o ou envie outro; a mensagem ainda não foi enviada.',
        );
        return;
      }
      await cliente.enviar(
        `/api/conversas/${id}/mensagens`,
        { texto: t, chave_idempotencia: k },
        validarMensagemEnviada,
      );
      setTexto('');
      setChave(null);
      anexos.limpar();
      recarregar();
      aoMudar();
    } catch (x) {
      const e = x instanceof ErroApi ? x : new ErroApi('rede');
      if (e.tipo === 'cancelado') return;
      if (e.tipo === 'nao-encontrado') {
        setChave(null);
        setFalha('Esta conversa não está disponível para o seu perfil. Nada foi enviado.');
      } else if (e.tipo === 'requisicao-invalida') {
        setChave(null);
        setFalha('O servidor não aceitou a mensagem (1 a 4000 caracteres). Nada foi enviado.');
      } else {
        setFalha(
          'Não foi possível confirmar o envio. A mensagem pode ter sido registrada; se enviar de novo sem mudar nada, o servidor reconhece o mesmo envio e não duplica.',
        );
      }
    } finally {
      trava.current = false;
      setEnviando(false);
    }
  };

  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando a conversa">
      {(c: ConversaDetalhe) => (
        <section aria-labelledby="conv-titulo">
          <h3 id="conv-titulo">
            Conversa <code>#{idCurto(c.id)}</code> · {sala.nome}
          </h3>
          {c.oculta ? (
            <p className="estado estado-sem-permissao" role="status">
              <strong>Conteúdo oculto.</strong> Sua permissão para esta sala foi removida: as
              mensagens não são mais mostradas, e nada novo pode ser enviado.
            </p>
          ) : null}
          <Historico c={c} sala={sala} recarregar={recarregar} />
          {c.oculta ? null : (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void enviar();
              }}
              aria-label="Nova mensagem"
            >
              <div className="campo">
                <label htmlFor="msg-conselho">Mensagem para {sala.nome}</label>
                <textarea
                  id="msg-conselho"
                  rows={3}
                  maxLength={LIMITE_TEXTO}
                  value={texto}
                  disabled={enviando}
                  onChange={(e) => {
                    setTexto(e.target.value);
                    setChave(null);
                    setFalha(null);
                  }}
                />
                <AnexosCampo
                  itens={anexos.itens}
                  desabilitado={enviando}
                  aoEscolher={anexos.escolher}
                  aoRemover={(c) => void anexos.remover(c)}
                />
                <p className="campo-ajuda">
                  {texto.length} de {LIMITE_TEXTO}. A IA é simulada: só textos de teste conhecidos
                  são interpretados. Os guardiões só propõem; nada vale sem aprovação.
                </p>
              </div>
              {falha ? (
                <p className="campo-erro" role="alert">
                  {falha}
                </p>
              ) : null}
              <div className="linha-botoes">
                <Botao type="submit" disabled={enviando}>
                  {enviando ? 'Enviando…' : 'Enviar'}
                </Botao>
                <Botao variante="secundario" disabled={enviando} onClick={recarregar}>
                  Verificar situação
                </Botao>
              </div>
            </form>
          )}
        </section>
      )}
    </Carga>
  );
}

function SalaConversas({ sala }: { sala: Sala }) {
  const { cliente } = useSessaoAtiva();
  const fuso = useFuso();
  const [tentativa, setTentativa] = useState(0);
  const lista = useConsulta(`/api/conversas?limite=100&t=${tentativa}`, validarConversas);
  const [aberta, setAberta] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [carta, setCarta] = useState<{ estado: EstadoCarta; consultou: string[] }>({
    estado: 'aguardando',
    consultou: [],
  });
  useEffect(() => {
    if (!aberta) setCarta({ estado: 'aguardando', consultou: [] });
  }, [aberta]);

  const criar = async () => {
    if (criando) return;
    setCriando(true);
    setErro(null);
    try {
      const r = await cliente.enviar('/api/conversas', { sala: sala.id }, validarConversaCriada);
      setTentativa((t) => t + 1);
      setAberta(r.id);
    } catch (x) {
      const e = x instanceof ErroApi ? x : new ErroApi('rede');
      if (e.tipo !== 'cancelado')
        setErro(
          e.tipo === 'nao-encontrado'
            ? 'Esta sala não está disponível para o seu perfil.'
            : 'Não foi possível criar a conversa agora. Tente de novo.',
        );
    } finally {
      setCriando(false);
    }
  };

  return (
    <section aria-labelledby="sala-titulo" className="sala3">
      <h2 id="sala-titulo" className="sala3-titulo so-leitor">
        Sala: {sala.nome}
      </h2>
      <Carga estado={lista.estado} recarregar={lista.recarregar} rotulo="Carregando suas conversas">
        {(p) => {
          const daSala = p.itens.filter((c) => c.sala === sala.id);
          return (
            <>
              <div className="sala3-historico">
                <div className="linha-botoes">
                  <Botao disabled={criando} onClick={() => void criar()}>
                    {criando ? 'Criando…' : 'Nova conversa'}
                  </Botao>
                </div>
                {erro ? (
                  <p className="campo-erro" role="alert">
                    {erro}
                  </p>
                ) : null}
                {p.proximoCursor !== null ? (
                  <p className="nota">Mostrando as 100 conversas mais recentes; há mais antigas.</p>
                ) : null}
                {daSala.length === 0 ? (
                  <EstadoVazio>Você ainda não tem conversas nesta sala.</EstadoVazio>
                ) : (
                  <ul className="lista-simples" aria-label="Suas conversas">
                    {daSala.map((c) => (
                      <li key={c.id}>
                        <Botao
                          variante="secundario"
                          onClick={() => setAberta(c.id)}
                          aria-pressed={aberta === c.id}
                        >
                          Conversa #{idCurto(c.id)} · {formatarInstante(c.criadoEm, fuso)} ·{' '}
                          {c.totalMensagens} mensagem(ns){c.oculta ? ' · conteúdo oculto' : ''}
                        </Botao>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="sala3-conversa">
                {aberta ? (
                  <Conversa
                    key={aberta}
                    id={aberta}
                    sala={sala}
                    aoMudar={() => setTentativa((t) => t + 1)}
                    aoEstado={setCarta}
                  />
                ) : (
                  <EstadoVazio>
                    Abra uma conversa ou crie uma nova para falar com {sala.nome}.
                  </EstadoVazio>
                )}
              </div>
              <div className="sala3-carta">
                <CartaGuardiao
                  guardiao={sala.id}
                  estado={carta.estado}
                  consultou={carta.consultou}
                />
              </div>
            </>
          );
        }}
      </Carga>
    </section>
  );
}

/**
 * Conselho dos Guardiões (03E). Conversas por autoria (só as suas), nas salas que o seu perfil
 * pode usar (proprietária: as sete; Produção: só o Mestre das Receitas). IA SIMULADA: texto
 * conhecido vira entrada comum, e todo efeito passa pela Central. Os guardiões só PROPÕEM.
 */
/** Declara o que está ligado: IA real, modelo de teste ou nada. Nunca apresenta simulação como real. */
function FaixaDeIA() {
  const a = useConsulta('/api/agentes', validarEstadoAgentes);
  const dados = a.estado.tipo === 'ok' ? a.estado.dados : null;
  if (dados?.modo === 'real')
    return (
      <p className="nota" role="note">
        <strong>Guardiões com IA real</strong> (modelo {dados.modelo}, plano gratuito com limite
        diário). Eles consultam o sistema, calculam pelo código e só propõem; nada vale sem a
        decisão da proprietária na Central. Se o limite do dia acabar, a conversa avisa: nenhuma
        resposta pronta é usada no lugar.
      </p>
    );
  if (dados?.modo === 'teste')
    return (
      <p className="nota faixa-simulada" role="note">
        <strong>Modelo de TESTE.</strong> Este ambiente usa um modelo roteirizado para testes
        automáticos: não é inteligência artificial real.
      </p>
    );
  return (
    <p className="nota faixa-simulada" role="note">
      <strong>IA simulada.</strong> Nesta fase o Conselho só interpreta textos de teste conhecidos;
      nenhuma IA real está ligada. Os guardiões analisam e propõem; ninguém decide ou executa por
      conta própria: tudo passa pela Central de aprovações.
    </p>
  );
}

/**
 * `salaDaUrl`: sala escolhida pelo endereço `/conselho/<sala>` (links do painel). A escolha é só de
 * navegação: quem decide se o perfil pode usar a sala continua sendo a lista do servidor (a
 * mesma de antes) — sala que não está nela não abre.
 */
/** Faixa de convocação da Tábula: brasão | título e subtítulo | botão. Três células, sem sobreposição. */
function FaixaTabula() {
  const { sessao } = useSessaoAtiva();
  if (sessao.perfil !== 'proprietaria') return null;
  return (
    <section className="faixa-tabula" aria-label="Reunião da Tábula dos Sete">
      <span className="faixa-tabula-brasao">
        <Ativo id="brasao-ordem-tabula" tamanho={84} />
      </span>
      <div className="faixa-tabula-texto">
        <h2>Reunião da Tábula dos Sete</h2>
        <p>Reúna os Guardiões para uma decisão conjunta</p>
      </div>
      <Link className="botao botao-primario faixa-tabula-botao" para="/tabula">
        Convocar Conselho
      </Link>
    </section>
  );
}

export function Conselho({ salaDaUrl = null }: { salaDaUrl?: string | null }) {
  const salas = useConsulta('/api/conselho/salas', validarSalas);
  const [escolhidaLocal, setEscolhida] = useState<string | null>(null);
  const escolhida = escolhidaLocal ?? salaDaUrl;
  const { sessao } = useSessaoAtiva();
  const semSalas = useMemo(
    () => salas.estado.tipo === 'ok' && salas.estado.dados.length === 0,
    [salas.estado],
  );
  return (
    <UniversoConselho
      titulo="Conselho dos Guardiões"
      arte={['emblema-conselho', 'brasao-conselho']}
      boasVindas={{
        texto: sessao.nomeExibicao
          ? `Bem-vinda ao Conselho, ${sessao.nomeExibicao}`
          : 'Bem-vinda ao Conselho',
        apoio: 'Sete especialidades. Uma missão: prosperar juntos.',
      }}
    >
      <FaixaDeIA />
      {escolhida ? null : <SinaisDoConselho />}
      {escolhida ? null : <FaixaTabula />}
      {!escolhida && pode(sessao, 'entradas:criar') ? (
        <p>
          <Link className="botao botao-secundario" para="/informar">
            Informar
          </Link>
        </p>
      ) : null}
      <Carga estado={salas.estado} recarregar={salas.recarregar} rotulo="Carregando as salas">
        {(lista) =>
          semSalas ? (
            <EstadoVazio>Nenhuma sala disponível para o seu perfil.</EstadoVazio>
          ) : (
            <>
              {escolhida ? (
                <header className="sala-cabecalho">
                  <Ativo id={`guardiao-${escolhida}`} tamanho={96} />
                  <div>
                    <p className="sala-titulo">
                      Sala: {apresentacaoDe(escolhida)?.nome ?? escolhida}
                    </p>
                    <p>{apresentacaoDe(escolhida)?.especialidade}</p>
                  </div>
                  <Botao
                    variante="secundario"
                    onClick={() => {
                      setEscolhida(null);
                      if (salaDaUrl) navegar('/conselho');
                    }}
                  >
                    Voltar ao Salão
                  </Botao>
                </header>
              ) : null}
              <ul className="grade-cartoes" aria-label="Guardiões" hidden={escolhida !== null}>
                {lista.map((s) => {
                  const g = apresentacaoDe(s.id);
                  return (
                    <li key={s.id} className="cartao-guardiao">
                      <Ativo id={`guardiao-${s.id}`} tamanho={96} />
                      <h3 className="salao-nome">{g?.nome ?? s.nome}</h3>
                      {g ? (
                        <>
                          <p className="salao-especialidade">{g.especialidade}</p>
                          <p className="salao-descricao">{g.descricao}</p>
                          <p className="salao-memoria">Memória individual: só deste Guardião.</p>
                          <details className="salao-capacidades">
                            <summary>Capacidades autorizadas ({g.ferramentas.length})</summary>
                            <ul>
                              {g.ferramentas.map((f) => (
                                <li key={f.nome}>
                                  <code>{f.nome}</code>
                                </li>
                              ))}
                            </ul>
                          </details>
                        </>
                      ) : null}
                      <Botao
                        variante="secundario"
                        aria-pressed={escolhida === s.id}
                        onClick={() => setEscolhida(s.id)}
                      >
                        Entrar na sala
                      </Botao>
                    </li>
                  );
                })}
              </ul>
              {escolhida && salaDaUrl === escolhida && !lista.some((s) => s.id === escolhida) ? (
                <EstadoVazio>Esta sala não está disponível para o seu perfil.</EstadoVazio>
              ) : escolhida ? (
                <SalaConversas
                  key={escolhida}
                  sala={lista.find((s) => s.id === escolhida) ?? { id: escolhida, nome: escolhida }}
                />
              ) : (
                <EstadoVazio>Escolha um guardião para conversar.</EstadoVazio>
              )}
            </>
          )
        }
      </Carga>
    </UniversoConselho>
  );
}
