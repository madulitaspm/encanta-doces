import { ErroApi } from '../../api/erros';
import { CentralRapida } from '../../app/CentralRapida';
import { UniversoConselho } from '../../componentes/UniversoConselho';
import { useEffect, useRef, useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { validarEstadoAgentes, validarSalas, type Sala } from '../../api/validadores03e';
import { inteiro, lista, obj, texto, textoOuNulo } from '../../api/validadores';
import { Link } from '../../app/roteador';
import { Botao } from '../../componentes/Botao';
import { Carga } from '../../componentes/Carga';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { nomeDoGuardiao } from '../central/rotulos';
import { Ativo } from '../../componentes/EspacoReservado';
import { AnexosCampo } from '../../componentes/AnexosCampo';
import { useAnexos } from '../../anexos/anexos';
import { apresentacaoDe } from '../conselho/guardioes';
import { CenaTabula } from './CenaTabula';
import { esperaDaMesa, estadosDaMesa, proximaFala, type ParticipanteDoDialogo } from './dialogo';
import { passosDaReuniao } from './reuniao';
import { BalaoRPG, ControlesReuniao, useReuniao } from './ReuniaoTabula';

const SALA_SINTESE = 'planner';
const ESPERA_MS = 2500;
const TENTATIVAS = 120;
const esperar = () => new Promise<void>((r) => setTimeout(r, ESPERA_MS));

const especialidades: Record<string, readonly string[]> = {
  precificacao: ['prec', 'margem', 'custo', 'markup', 'lucro'],
  financeiro: ['caixa', 'pagar', 'receber', 'fechamento', 'financeir', 'vencimento', 'investir'],
  producao: ['receit', 'rendimento', 'estoque', 'produc', 'ingrediente', 'validade', 'lote'],
  atendimento: ['client', 'atendiment', 'mensagem', 'pedido', 'recompra', 'reembolso'],
  conteudo: ['campanha', 'publicac', 'post', 'conteudo', 'marca', 'rede'],
  vendas: ['vend', 'meta', 'crescimento', 'conquista', 'canal', 'conversao'],
  planner: ['agenda', 'prioridad', 'prazo', 'compromiss', 'taref', 'planej'],
};

export function sugerirEspecialistas(pauta: string, salas: readonly Sala[]): string[] {
  const termos =
    pauta
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .match(/[a-z]+/g) ?? [];
  return salas
    .map(({ id }) => ({
      id,
      pontos: (especialidades[id] ?? []).filter((radical) =>
        termos.some((t) => t.startsWith(radical)),
      ).length,
    }))
    .filter((s) => s.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos)
    .slice(0, 2)
    .map(({ id }) => id);
}

const validarRodadas = (b: unknown) =>
  lista(obj(b).rodadas).map((r) => {
    const x = obj(r);
    return { id: texto(x.id), pergunta: texto(x.pergunta), estado: texto(x.estado) };
  });

interface FalaGuardada {
  ordem: number;
  sala: string;
  sintese: boolean;
  estado: string;
  texto: string | null;
  fontes: { tipo: string; detalhe: string }[];
  propostaEncaminhada: boolean;
}
const validarFalas = (b: unknown): FalaGuardada[] =>
  lista(obj(b).falas).map((f, i) => {
    const x = obj(f);
    return {
      ordem: inteiro(x.ordem ?? i + 1),
      sala: texto(x.sala),
      sintese: x.sintese === 1 || x.sintese === true,
      estado: texto(x.estado),
      texto: textoOuNulo(x.texto ?? null),
      fontes: lista(x.fontes ?? []).map((fonte) => {
        const f = obj(fonte);
        return { tipo: texto(f.tipo), detalhe: texto(f.detalhe) };
      }),
      propostaEncaminhada: x.proposta_encaminhada === true,
    };
  });
const validarParticipantes = (b: unknown): ParticipanteDoDialogo[] =>
  lista(obj(b).participantes ?? obj(b).estados ?? []).map((p) => {
    const x = obj(p);
    return { sala: texto(x.sala), sintese: x.sintese === true, estado: texto(x.estado) };
  });
const validarAvanco = (b: unknown) => ({
  estado: texto(obj(b).estado),
  iniciadas: typeof obj(b).iniciadas === 'number' ? (obj(b).iniciadas as number) : 0,
  sala: textoOuNulo(obj(b).sala ?? null),
  falas: validarFalas(b),
  participantes: validarParticipantes(b),
});
/** Rodada registrada: falas, estado real de cada Guardião e as falas que a pessoa já leu. */
const validarRodada = (b: unknown) => ({
  estado: texto(obj(b).estado),
  pergunta: texto(obj(b).pergunta),
  falas: validarFalas(b),
  participantes: validarParticipantes(b),
  lidas: lista(obj(b).leituras ?? []).map((n) => inteiro(n)),
});

function ListaFalas({
  falas,
  rotulo,
  destaque,
  aoVerNaMesa,
}: {
  falas: FalaGuardada[];
  rotulo: string;
  /** `ordem` da fala que a mesa destaca agora. */
  destaque?: number | null;
  aoVerNaMesa?: (ordem: number) => void;
}) {
  const veCentral = pode(useSessaoAtiva().sessao, 'aprovacoes:ler');
  if (falas.length === 0) return <EstadoVazio>Nenhum parecer registrado ainda.</EstadoVazio>;
  return (
    <ol aria-label={rotulo} className="lista-cartoes">
      {falas.map((f) => (
        <li
          key={f.ordem}
          className={`cartao${destaque === f.ordem ? ' fala-atual' : ''}`}
          {...(destaque === f.ordem ? { 'aria-current': 'true' as const } : {})}
        >
          <strong>{f.sintese ? 'Síntese (Sábio)' : nomeDoGuardiao(f.sala)}</strong>
          <p className="texto-livre">{f.texto ?? f.estado.replaceAll('_', ' ')}</p>
          {f.fontes.length > 0 ? (
            <details className="verificavel">
              <summary>Fontes do parecer</summary>
              <ul className="lista-simples">
                {f.fontes.map((fonte, i) => (
                  <li key={i}>
                    {fonte.tipo.replaceAll('_', ' ')} · {fonte.detalhe}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {aoVerNaMesa && f.texto !== null ? (
            <Botao variante="secundario" onClick={() => aoVerNaMesa(f.ordem)}>
              Mostrar esta fala na mesa
            </Botao>
          ) : null}
          {f.propostaEncaminhada && veCentral ? (
            <Link para="/central">Consultar proposta na Central</Link>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function DetalheDaRodada({ id }: { id: string }) {
  const { estado, recarregar } = useConsulta(`/api/tabula/rodadas/${id}`, validarFalas);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando a rodada">
      {(falas) => <ListaFalas falas={falas} rotulo="Falas registradas" />}
    </Carga>
  );
}

const rotuloEstado: Record<string, string> = {
  aberta: 'Em andamento',
  interrompida: 'Interrompida',
  concluida: 'Concluída',
};

function RodadasAnteriores({
  retomar,
  rever,
}: {
  retomar: (id: string) => void;
  rever: (id: string) => void;
}) {
  const { estado, recarregar } = useConsulta('/api/tabula/rodadas', validarRodadas);
  const [aberta, setAberta] = useState<string | null>(null);
  return (
    <Secao titulo="Rodadas anteriores">
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando rodadas">
        {(rodadas) =>
          rodadas.length === 0 ? (
            <EstadoVazio>Nenhuma rodada registrada ainda.</EstadoVazio>
          ) : (
            <ul className="lista-simples" aria-label="Rodadas anteriores">
              {rodadas.map((r) => (
                <li key={r.id}>
                  {r.pergunta.slice(0, 120)} ({rotuloEstado[r.estado] ?? r.estado}){' '}
                  <Botao
                    variante="secundario"
                    onClick={() => setAberta(aberta === r.id ? null : r.id)}
                  >
                    {aberta === r.id ? 'Fechar' : 'Ver rodada'}
                  </Botao>{' '}
                  <Botao variante="secundario" onClick={() => rever(r.id)}>
                    Rever na mesa
                  </Botao>{' '}
                  {r.estado !== 'concluida' ? (
                    <Botao variante="secundario" onClick={() => retomar(r.id)}>
                      Retomar rodada
                    </Botao>
                  ) : null}
                  {aberta === r.id ? <DetalheDaRodada id={r.id} /> : null}
                </li>
              ))}
            </ul>
          )
        }
      </Carga>
    </Secao>
  );
}
const PERIODO = /^(\d{4})-(\d{2})-(\d{2})\.\.(\d{4})-(\d{2})-(\d{2})$/;
/** Pergunta-pauta de um fechamento; vazia se os parâmetros não forem válidos. Não leva números. */
export function perguntaDeFechamento(q: URLSearchParams): string {
  const m = PERIODO.exec(q.get('periodo') ?? '');
  const tipo = q.get('tipo') === 'semanal' ? 'semanal' : q.get('tipo') === 'mensal' ? 'mensal' : '';
  if (!m || !tipo) return '';
  const de = `${m[3]}/${m[2]}/${m[1]}`;
  const ate = `${m[6]}/${m[5]}/${m[4]}`;
  return `Analisem o fechamento ${tipo} de ${de} a ${ate}. Usem só os registros do sistema (indicadores do período e o que as suas ferramentas mostram). Apontem pendências e dados ausentes sem tratá-los como zero e recomendem os próximos passos, cada um com a sua fonte.`;
}

/**
 * Propostas aguardando decisão, dentro da reunião. Reaproveita a Central rápida (mesmas ações e
 * validações da Central de Aprovações): quem decide é a pessoa; o servidor valida e nenhum
 * Guardião aprova a própria proposta.
 */
function PropostasNaReuniao() {
  return (
    <Secao titulo="Propostas para decidir na reunião">
      <p className="nota">
        Aprove, peça ajustes ou recuse aqui, pelo mesmo mecanismo da Central. Os Guardiões apenas
        propõem.
      </p>
      <div className="tabula-propostas">
        <CentralRapida fechar={() => undefined} />
      </div>
    </Secao>
  );
}

/** Algum documento da pauta não foi lido: a reunião só começa depois que a pessoa resolver. */
class ErroDeAnexos extends Error {}
const PAUTA_MUDOU =
  'A pauta mudou: envie os documentos de novo e convoque outra vez. A reunião ainda não começou.';

export function Tabula() {
  const veCentral = pode(useSessaoAtiva().sessao, 'aprovacoes:ler');
  const { cliente } = useSessaoAtiva();
  const salas = useConsulta('/api/conselho/salas', validarSalas);
  const agentes = useConsulta('/api/agentes', validarEstadoAgentes);
  // Só o servidor diz se a IA está ligada; enquanto não responde, nada é presumido nem bloqueado.
  const semIA = agentes.estado.tipo === 'ok' && agentes.estado.dados.modo === 'desativado';
  const [ordem, setOrdem] = useState<string[]>([]);
  const [pergunta, setPergunta] = useState(() =>
    perguntaDeFechamento(new URLSearchParams(window.location.search)),
  );
  const [comSintese, setComSintese] = useState(false);
  const anexos = useAnexos(cliente);
  // Se a leitura de algum documento falhar, a rodada já criada é reaproveitada na nova tentativa.
  const rodadaPreparada = useRef<{ id: string; assinatura: string } | null>(null);
  const [falas, setFalas] = useState<FalaGuardada[]>([]);
  const [rodando, setRodando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [etapa, setEtapa] = useState<string | null>(null);
  const [etapaSala, setEtapaSala] = useState<string | null>(null);
  const [participantes, setParticipantes] = useState<ParticipanteDoDialogo[]>([]);
  const [lidas, setLidas] = useState<ReadonlySet<number>>(new Set());
  const [rodadaId, setRodadaId] = useState<string | null>(null);
  const [estadoRodada, setEstadoRodada] = useState<string | null>(null);
  const [relida, setRelida] = useState<{ id: string; falas: FalaGuardada[] } | null>(null);
  const [erroRelida, setErroRelida] = useState(false);
  const falasDaMesa = relida ? relida.falas : falas;
  const reuniao = useReuniao(
    passosDaReuniao(falasDaMesa, nomeDoGuardiao),
    relida ? `rever:${relida.id}` : 'ao-vivo',
  );
  // Diálogo estilo RPG (ao vivo): uma fala por vez, na ordem em que os Guardiões terminaram.
  const falaAtual = relida ? null : proximaFala(falas, lidas);
  const passoAtual = falaAtual ? (passosDaReuniao([falaAtual], nomeDoGuardiao)[0] ?? null) : null;
  const estadosMesa = relida ? undefined : estadosDaMesa(participantes, falas, lidas, falaAtual);
  const espera = esperaDaMesa(participantes, estadoRodada);
  const viva = useRef(true);
  const emCurso = useRef(false);
  useEffect(() => {
    viva.current = true;
    return () => {
      viva.current = false;
    };
  }, []);

  /**
   * Acompanha a reunião. `retomar` carrega o que já foi registrado (falas e leituras); `reabrirFalhas`
   * pede ao servidor que refaça só os Guardiões que falharam (nunca os que já responderam).
   * 1) inicia todos os Guardiões o quanto antes (sem esperar entre as chamadas);
   * 2) abre uma requisição por Guardião ainda em andamento: cada uma fica retida até uma resposta
   *    terminar, então os Guardiões trabalham em paralelo e a primeira fala pronta aparece na hora.
   */
  async function acompanhar(
    abrir: () => Promise<string>,
    retomar: boolean,
    reabrirFalhas: boolean = retomar,
  ) {
    if (emCurso.current) return;
    emCurso.current = true;
    setAviso(null);
    setEtapa(null);
    setEtapaSala(null);
    setFalas([]);
    setParticipantes([]);
    setLidas(new Set());
    setEstadoRodada(null);
    setRelida(null);
    setRodando(true);
    try {
      const id = await abrir();
      setRodadaId(id);
      const base = `/api/tabula/rodadas/${encodeURIComponent(id)}/avancar`;
      let registradas = 0;
      if (retomar) {
        // Retoma exatamente de onde parou: falas, estado de cada Guardião e o que já foi lido.
        const salva = await cliente.obter(
          `/api/tabula/rodadas/${encodeURIComponent(id)}`,
          validarRodada,
        );
        if (!viva.current) return;
        setFalas(salva.falas);
        registradas = salva.falas.length;
        setParticipantes(salva.participantes);
        setLidas(new Set(salva.lidas));
        setPergunta(salva.pergunta);
      }
      type Avanco = ReturnType<typeof validarAvanco>;
      // Respostas chegam fora de ordem (várias requisições em paralelo): nunca volta a um estado mais antigo.
      const aplicar = (r: Avanco) => {
        if (!viva.current) return;
        if (r.falas.length >= registradas) {
          registradas = r.falas.length;
          setFalas(r.falas);
          setParticipantes(r.participantes);
        }
        setEstadoRodada(r.estado);
        setEtapa(r.sala ? nomeDoGuardiao(r.sala) : null);
        setEtapaSala(r.sala || null);
      };
      const encerrou = (r: Avanco): boolean => {
        if (r.estado === 'concluida') {
          setAviso('Rodada concluída.');
          return true;
        }
        if (r.estado === 'interrompida') {
          setAviso('Rodada interrompida. Os pareceres registrados estão disponíveis para retomar.');
          return true;
        }
        return false;
      };
      for (let i = 0; i < TENTATIVAS && viva.current; i++) {
        const r = await cliente.enviar(base, { retomar: reabrirFalhas && i === 0 }, validarAvanco);
        if (!viva.current) return;
        aplicar(r);
        if (encerrou(r)) return;
        if (r.iniciadas > 0) continue; // ainda há Guardiões por iniciar: sem espera
        if (r.estado === 'aguardando') {
          const abertos = r.participantes.filter(
            (p) => p.estado === 'aguardando' || p.estado === 'pensando',
          ).length;
          const t0 = Date.now();
          const respostas = await Promise.all(
            Array.from({ length: Math.max(1, Math.min(abertos, 7)) }, () =>
              cliente.enviar(`${base}?processar=1`, { retomar: false }, validarAvanco).then((x) => {
                aplicar(x);
                return x;
              }),
            ),
          );
          if (!viva.current) return;
          const fim = respostas.find(
            (x) => x.estado === 'concluida' || x.estado === 'interrompida',
          );
          if (fim && encerrou(fim)) return;
          // Se o servidor não reteve o trabalho (fila por Cron), espera antes de consultar de novo.
          if (Date.now() - t0 < 1500) await esperar();
        }
      }
      if (viva.current)
        setAviso('Ainda há um parecer em processamento. Abra a rodada para continuar mais tarde.');
    } catch (e) {
      if (viva.current)
        setAviso(
          e instanceof ErroDeAnexos
            ? e.message ||
                'Algum documento não foi lido. Remova-o ou envie outro e convoque de novo: a reunião ainda não começou.'
            : e instanceof ErroApi && e.codigo === 'AGENTES_DESATIVADOS'
              ? 'Os Guardiões ainda não respondem neste ambiente: a inteligência artificial não está habilitada. Nenhuma reunião foi aberta e nenhuma resposta foi simulada.'
              : 'Não foi possível avançar agora. As rodadas registradas podem ser retomadas.',
        );
    } finally {
      emCurso.current = false;
      if (viva.current) {
        setRodando(false);
        setEtapa(null);
        setEtapaSala(null);
      }
    }
  }

  // Ao abrir a Tábula, uma reunião ainda aberta continua sozinha de onde parou (falas e leituras preservadas).
  const [reuniaoAberta, setReuniaoAberta] = useState<string | null>(null);
  const jaRetomou = useRef(false);
  useEffect(() => {
    let cancelado = false;
    cliente
      .obter('/api/tabula/rodadas', validarRodadas)
      .then((rodadas) => {
        if (!cancelado) setReuniaoAberta(rodadas.find((r) => r.estado === 'aberta')?.id ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelado = true;
    };
  }, [cliente]);
  useEffect(() => {
    if (!reuniaoAberta || jaRetomou.current || emCurso.current) return;
    jaRetomou.current = true;
    void acompanhar(async () => reuniaoAberta, true, false);
  });

  /** Confirmação de leitura: só grava a leitura no servidor; NÃO faz nova consulta à IA. */
  const lerFala = (ordem: number) => {
    setLidas((l) => new Set(l).add(ordem));
    if (!rodadaId) return;
    cliente
      .enviar(
        `/api/tabula/rodadas/${encodeURIComponent(rodadaId)}/falas/${ordem}/lida`,
        {},
        (b) => obj(b).ok === true,
      )
      .catch(() => {
        if (viva.current)
          setAviso('Não foi possível registrar esta leitura agora; ela vale só nesta tela.');
      });
  };

  /** Releitura de uma rodada registrada: só leitura (GET), sem chamar a IA. */
  const rever = async (id: string) => {
    if (emCurso.current) return;
    setErroRelida(false);
    try {
      const f = await cliente.obter(`/api/tabula/rodadas/${encodeURIComponent(id)}`, validarFalas);
      if (viva.current) setRelida({ id, falas: f });
    } catch {
      if (viva.current) setErroRelida(true);
    }
  };

  const convocar = () => {
    const t = pergunta.trim();
    if (!t) return setAviso('Escreva a pergunta para a mesa.');
    if (!ordem.length) return setAviso('Escolha pelo menos um guardião.');
    const assinatura = JSON.stringify([t, ordem, comSintese]);
    void acompanhar(async () => {
      // A pauta mudou depois de uma leitura que falhou: a rodada antiga fica de lado e os documentos recomeçam.
      if (rodadaPreparada.current && rodadaPreparada.current.assinatura !== assinatura) {
        rodadaPreparada.current = null;
        anexos.limpar();
        throw new ErroDeAnexos(PAUTA_MUDOU);
      }
      const id =
        rodadaPreparada.current?.id ??
        (await cliente.enviar(
          '/api/tabula/rodadas',
          { pergunta: t, participantes: ordem, sintese: comSintese },
          (b) => texto(obj(b).id),
        ));
      // Cada documento é lido UMA vez aqui; os Guardiões recebem só os trechos, sem reler o arquivo.
      rodadaPreparada.current = { id, assinatura };
      if (!(await anexos.enviar('rodada', id))) throw new ErroDeAnexos('');
      rodadaPreparada.current = null;
      anexos.limpar();
      return id;
    }, false);
  };

  const alternar = (id: string) =>
    setOrdem((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));

  return (
    <UniversoConselho
      titulo="Tábula"
      arte={['emblema-conselho', 'brasao-conselho']}
      boasVindas={{
        texto: 'Tábula dos Sete',
        apoio: 'Sete perspectivas, uma decisão consciente.',
      }}
    >
      <p className="nota">
        Escolha os especialistas para a pauta. Os pareceres ficam disponíveis para retomar a rodada.
        Propostas seguem para a <Link para="/central">Central de Aprovações</Link>.
      </p>
      <Carga estado={salas.estado} recarregar={salas.recarregar} rotulo="Carregando os guardiões">
        {(lista) =>
          lista.length === 0 ? (
            <EstadoVazio>Nenhum guardião disponível para o seu perfil.</EstadoVazio>
          ) : (
            <div className="tabula-layout">
              <div className="tabula-palco">
                <CenaTabula
                  salas={lista}
                  etapa={etapaSala}
                  falas={falasDaMesa}
                  convocados={ordem}
                  fala={relida ? reuniao.atual : passoAtual}
                  {...(estadosMesa ? { estadosMesa } : {})}
                  {...(!relida
                    ? {
                        balao: ({ posicao, x, y }) =>
                          passoAtual ? (
                            <BalaoRPG
                              key={passoAtual.ordem}
                              passo={passoAtual}
                              especialidade={apresentacaoDe(passoAtual.sala)?.especialidade ?? ''}
                              retrato={<Ativo id={`guardiao-${passoAtual.sala}`} tamanho={44} />}
                              posicao={posicao}
                              x={x}
                              y={y}
                              ultimo={
                                proximaFala(
                                  falas.filter((f) => f.ordem !== passoAtual.ordem),
                                  lidas,
                                ) === null
                              }
                              aoContinuar={() => lerFala(passoAtual.ordem)}
                            />
                          ) : null,
                      }
                    : {})}
                />
                {relida ? <ControlesReuniao r={reuniao} /> : null}
                {!relida && !passoAtual && rodando && espera === 'pensando' ? (
                  <p role="status" className="tabula-pensando">
                    <span aria-hidden="true">…</span> Os Guardiões ainda estão pensando.
                  </p>
                ) : null}
                {!relida && !passoAtual && estadoRodada === 'concluida' && falas.length > 0 ? (
                  <p role="status">Rodada concluída: todos os pareceres foram lidos.</p>
                ) : null}
                {veCentral ? <PropostasNaReuniao /> : null}
              </div>
              <div className="tabula-lateral" role="group" aria-labelledby="titulo-nova-reuniao">
                <h2 id="titulo-nova-reuniao">Nova reunião</h2>
                <form
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    convocar();
                  }}
                  aria-label="Convocar a Tábula"
                >
                  <div className="campo">
                    <label htmlFor="pergunta-tabula">Pergunta para a mesa</label>
                    <textarea
                      id="pergunta-tabula"
                      rows={3}
                      maxLength={1500}
                      value={pergunta}
                      disabled={rodando}
                      onChange={(e) => setPergunta(e.target.value)}
                    />
                  </div>
                  <AnexosCampo
                    itens={anexos.itens}
                    desabilitado={rodando}
                    aoEscolher={anexos.escolher}
                    aoRemover={(c) => void anexos.remover(c)}
                  />
                  <fieldset disabled={rodando}>
                    <legend>Quem fala (na ordem que você escolher)</legend>
                    <Botao
                      variante="secundario"
                      onClick={() => {
                        const sugeridos = sugerirEspecialistas(pergunta, lista);
                        if (sugeridos.length) {
                          setOrdem(sugeridos);
                          setAviso(null);
                        } else
                          setAviso(
                            'A pauta ainda não indica uma especialidade. Escolha quem deve participar.',
                          );
                      }}
                    >
                      Sugerir guardiões
                    </Botao>{' '}
                    {lista.length === 7 ? (
                      <Botao variante="secundario" onClick={() => setOrdem(lista.map((s) => s.id))}>
                        Convocar os sete
                      </Botao>
                    ) : null}
                    {lista.map((s) => (
                      <label key={s.id} className="campo-opcao">
                        <input
                          type="checkbox"
                          checked={ordem.includes(s.id)}
                          onChange={() => alternar(s.id)}
                        />{' '}
                        {s.nome}
                        {ordem.includes(s.id) ? ` — fala nº ${ordem.indexOf(s.id) + 1}` : ''}
                      </label>
                    ))}
                    {lista.some((s) => s.id === SALA_SINTESE) ? (
                      <label className="campo-opcao">
                        <input
                          type="checkbox"
                          checked={comSintese}
                          onChange={(e) => setComSintese(e.target.checked)}
                        />{' '}
                        Pedir uma síntese ao Sábio no final (conta mais uma resposta)
                      </label>
                    ) : null}
                  </fieldset>
                  {semIA ? (
                    <p className="nota" role="status">
                      A inteligência artificial não está habilitada neste ambiente: os Guardiões
                      ainda não conseguem responder à mesa. Nada é simulado.
                    </p>
                  ) : null}
                  <Botao type="submit" disabled={rodando || semIA}>
                    {rodando ? 'A mesa está falando…' : 'Convocar a Tábula'}
                  </Botao>
                </form>
              </div>
            </div>
          )
        }
      </Carga>
      {etapa ? <p role="status">Aguardando parecer de {etapa}.</p> : null}
      {aviso ? <p role="status">{aviso}</p> : null}
      {erroRelida ? <p role="status">Não foi possível reabrir essa rodada agora.</p> : null}
      {relida ? (
        <p role="status">
          Relendo uma rodada registrada. Nada é enviado à IA.{' '}
          <Botao variante="secundario" onClick={() => setRelida(null)}>
            Voltar à mesa atual
          </Botao>
        </p>
      ) : null}
      {falasDaMesa.length ? (
        <Secao titulo={estadoRodada === 'concluida' ? 'Ata da reunião' : 'O que a mesa disse'}>
          {estadoRodada === 'concluida' && pergunta ? (
            <p className="nota">Pauta: {pergunta}</p>
          ) : null}
          <ListaFalas
            falas={falasDaMesa}
            rotulo="Falas da Tábula"
            destaque={reuniao.atual?.ordem ?? null}
            aoVerNaMesa={(ordem) =>
              reuniao.despachar({
                tipo: 'ir',
                indice: reuniao.passos.findIndex((p) => p.ordem === ordem),
              })
            }
          />
        </Secao>
      ) : null}
      {rodando ? null : (
        <RodadasAnteriores
          retomar={(id) => void acompanhar(async () => id, true)}
          rever={(id) => void rever(id)}
        />
      )}
    </UniversoConselho>
  );
}
