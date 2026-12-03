import { UniversoConselho } from '../../componentes/UniversoConselho';
import { useEffect, useRef, useState } from 'react';
import { ErroApi } from '../../api/erros';
import { useConsulta } from '../../api/useConsulta';
import {
  validarConversaCriada,
  validarConversaDetalhe,
  validarMensagemEnviada,
  validarSalas,
  type RespostaDoGuardiao,
  type Sala,
} from '../../api/validadores03e';
import { inteiro, lista, obj, texto, textoOuNulo } from '../../api/validadores';
import { Link } from '../../app/roteador';
import { Botao } from '../../componentes/Botao';
import { Carga } from '../../componentes/Carga';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { nomeDoGuardiao } from '../central/rotulos';
import { novaChave, RespostaDoGuardiaoVista } from '../conselho/Conselho';

const LIMITE = 4000;
const ESPERA_MS = 3000;
const TENTATIVAS = 60;
const SALA_SINTESE = 'planner';

interface Fala {
  sala: Sala;
  resposta: RespostaDoGuardiao | null;
  motivo: string | null;
  sintese: boolean;
  conversaId: string | null;
  mensagemId: string | null;
}

const dorme = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** O que os guardiões anteriores já disseram, cortado para caber no limite de uma mensagem. */
function resumoDoQueFoiDito(falas: readonly Fala[], reserva: number): string {
  const partes = falas
    .filter((f) => f.resposta?.texto)
    .map((f) => `${f.sala.nome}: ${(f.resposta?.texto ?? '').slice(0, 600)}`);
  return partes.join('\n').slice(0, Math.max(0, LIMITE - reserva));
}

interface RodadaResumo {
  id: string;
  pergunta: string;
  estado: string;
  criadoEm: number;
}
const validarRodadas = (b: unknown): RodadaResumo[] =>
  lista(obj(b).rodadas).map((r) => {
    const x = obj(r);
    return {
      id: texto(x.id),
      pergunta: texto(x.pergunta),
      estado: texto(x.estado),
      criadoEm: inteiro(x.criado_em),
    };
  });
interface FalaGuardada {
  sala: string;
  sintese: boolean;
  estado: string;
  texto: string | null;
}
const validarRodada = (b: unknown): FalaGuardada[] =>
  lista(obj(b).falas).map((f) => {
    const x = obj(f);
    return {
      sala: texto(x.sala),
      sintese: x.sintese === 1 || x.sintese === true,
      estado: texto(x.estado),
      texto: textoOuNulo(x.texto ?? null),
    };
  });

function DetalheDaRodada({ id }: { id: string }) {
  const { estado, recarregar } = useConsulta(`/api/tabula/rodadas/${id}`, validarRodada);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando a rodada">
      {(falas) => (
        <ol aria-label="Falas registradas">
          {falas.map((f, i) => (
            <li key={`${f.sala}-${i}`}>
              <strong>{f.sintese ? 'Síntese (Sábio)' : nomeDoGuardiao(f.sala)}:</strong>{' '}
              {f.texto ?? `(${f.estado === 'sem_resposta' ? 'sem resposta' : f.estado})`}
            </li>
          ))}
        </ol>
      )}
    </Carga>
  );
}

/** Histórico persistente: só as rodadas da própria pessoa; as falas vêm do registro do servidor. */
function RodadasAnteriores() {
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
                  {r.pergunta.slice(0, 120)} ({r.estado})
                  <Botao
                    variante="secundario"
                    onClick={() => setAberta(aberta === r.id ? null : r.id)}
                  >
                    {aberta === r.id ? 'Fechar' : 'Ver rodada'}
                  </Botao>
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
 * Tábula: rodada coletiva do Conselho. A proprietária faz UMA pergunta e escolhe quem fala e em que
 * ordem; cada guardião responde na sua própria sala (mesmas regras, memória e limites do Conselho)
 * já sabendo o que os anteriores disseram. Opcionalmente o Sábio faz a síntese ao final. Cada fala
 * gasta uma resposta da cota diária de IA; nada é decidido ou executado aqui: propostas vão à Central.
 */
export function Tabula() {
  const { cliente } = useSessaoAtiva();
  const salas = useConsulta('/api/conselho/salas', validarSalas);
  const [ordem, setOrdem] = useState<string[]>([]);
  // Pauta vinda de um fechamento (/tabula?tipo=mensal&periodo=AAAA-MM-DD..AAAA-MM-DD): só PREENCHE
  // a pergunta (sem números); nada é enviado até a proprietária confirmar.
  const [pergunta, setPergunta] = useState(() =>
    perguntaDeFechamento(new URLSearchParams(window.location.search)),
  );
  const [comSintese, setComSintese] = useState(false);
  const [falas, setFalas] = useState<Fala[]>([]);
  const [rodando, setRodando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const viva = useRef(true);
  useEffect(() => {
    viva.current = true;
    return () => {
      viva.current = false;
    };
  }, []);

  const falarCom = async (sala: Sala, texto: string): Promise<Fala> => {
    const c = await cliente.enviar('/api/conversas', { sala: sala.id }, validarConversaCriada);
    const m = await cliente.enviar(
      `/api/conversas/${c.id}/mensagens`,
      { texto, chave_idempotencia: novaChave() },
      validarMensagemEnviada,
    );
    for (let i = 0; i < TENTATIVAS && viva.current; i += 1) {
      const d = await cliente.obter(`/api/conversas/${c.id}`, validarConversaDetalhe);
      const r = d.mensagens.find((x) => x.id === m.mensagemId)?.resposta ?? null;
      if (r && r.estado !== 'pendente')
        return {
          sala,
          resposta: r,
          motivo: null,
          sintese: false,
          conversaId: c.id,
          mensagemId: m.mensagemId,
        };
      await dorme(ESPERA_MS);
    }
    return {
      sala,
      resposta: null,
      motivo: 'Sem resposta a tempo.',
      sintese: false,
      conversaId: c.id,
      mensagemId: m.mensagemId,
    };
  };

  /** Registro persistente da rodada (o servidor copia a resposta do próprio banco). */
  const registrarFala = async (rodada: string, f: Fala) => {
    await cliente.enviar(
      `/api/tabula/rodadas/${rodada}/falas`,
      {
        sala: f.sala.id,
        sintese: f.sintese,
        ...(f.conversaId && f.mensagemId
          ? { conversa_id: f.conversaId, mensagem_id: f.mensagemId }
          : {}),
      },
      () => true,
    );
  };

  const convocar = async (lista: readonly Sala[]) => {
    const t = pergunta.trim();
    if (t === '') return setAviso('Escreva a pergunta para a mesa.');
    if (ordem.length < 2) return setAviso('Escolha pelo menos dois guardiões.');
    setAviso(null);
    setFalas([]);
    setRodando(true);
    const ditas: Fala[] = [];
    let rodada: string | null = null;
    let estadoFinal: 'concluida' | 'interrompida' = 'interrompida';
    try {
      rodada = (
        await cliente.enviar(
          '/api/tabula/rodadas',
          { pergunta: t.slice(0, 1500), participantes: ordem, sintese: comSintese },
          (b) => String((b as { id?: unknown }).id ?? ''),
        )
      ).toString();
      for (const id of ordem) {
        const sala = lista.find((s) => s.id === id);
        if (!sala || !viva.current) continue;
        const cabeca = `Tábula (rodada coletiva). Pergunta da proprietária: ${t.slice(0, 1500)}`;
        const antes = resumoDoQueFoiDito(ditas, cabeca.length + 60);
        const texto = antes ? `${cabeca}\n\nJá disseram:\n${antes}` : cabeca;
        const fala = await falarCom(sala, texto);
        ditas.push(fala);
        await registrarFala(rodada, fala);
        if (viva.current) setFalas([...ditas]);
      }
      const sabio = lista.find((s) => s.id === SALA_SINTESE);
      if (comSintese && sabio && viva.current) {
        const cabeca = `Faça a síntese desta Tábula: pontos de acordo, divergências e próximos passos sugeridos. Pergunta: ${t.slice(0, 1000)}`;
        const antes = resumoDoQueFoiDito(ditas, cabeca.length + 60);
        const fala = await falarCom(sabio, `${cabeca}\n\nRespostas:\n${antes}`);
        const sint = { ...fala, sintese: true };
        ditas.push(sint);
        await registrarFala(rodada, sint);
        if (viva.current) setFalas([...ditas]);
      }
      estadoFinal = 'concluida';
    } catch (x) {
      const e = x instanceof ErroApi ? x : new ErroApi('rede');
      if (e.tipo !== 'cancelado')
        setAviso(
          'A rodada foi interrompida por uma falha. O que já foi respondido está abaixo; nada foi decidido.',
        );
    } finally {
      if (rodada)
        await cliente
          .enviar(`/api/tabula/rodadas/${rodada}/concluir`, { estado: estadoFinal }, () => true)
          .catch(() => undefined);
      if (viva.current) setRodando(false);
    }
  };

  const alternar = (id: string) =>
    setOrdem((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));

  return (
    <UniversoConselho titulo="Tábula" arte={['tabula-redonda', 'emblema-conselho']}>
      <p className="nota">
        A mesa coletiva dos Guardiões: uma pergunta, vários olhares. Cada guardião responde na ordem
        que você escolher, já sabendo o que os anteriores disseram. Cada fala usa uma resposta da
        cota diária de IA, então escolha só quem é necessário. Os guardiões só propõem: nada vale
        sem a sua decisão na <Link para="/central">Central</Link>.
      </p>
      <Carga estado={salas.estado} recarregar={salas.recarregar} rotulo="Carregando os guardiões">
        {(lista) =>
          lista.length < 2 ? (
            <EstadoVazio>
              A Tábula precisa de pelo menos dois guardiões disponíveis para o seu perfil.
            </EstadoVazio>
          ) : (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                if (!rodando) void convocar(lista);
              }}
              aria-label="Convocar a Tábula"
            >
              <fieldset disabled={rodando}>
                <legend>Quem fala (a ordem é a da sua escolha)</legend>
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
              {aviso ? (
                <p className="campo-erro" role="alert">
                  {aviso}
                </p>
              ) : null}
              <Botao type="submit" disabled={rodando}>
                {rodando ? 'A mesa está falando…' : 'Convocar a Tábula'}
              </Botao>
            </form>
          )
        }
      </Carga>
      {rodando ? null : <RodadasAnteriores />}
      {falas.length > 0 ? (
        <Secao titulo="O que a mesa disse">
          <ol aria-label="Falas da Tábula">
            {falas.map((f, i) => (
              <li key={`${f.sala.id}-${i}`}>
                {f.sintese ? (
                  <p className="nota">Síntese</p>
                ) : (
                  <p className="nota">Fala nº {i + 1}</p>
                )}
                {f.resposta ? (
                  <RespostaDoGuardiaoVista r={f.resposta} sala={f.sala} />
                ) : (
                  <p role="alert">
                    <strong>{f.sala.nome}:</strong> {f.motivo ?? 'Sem resposta.'}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </Secao>
      ) : null}
    </UniversoConselho>
  );
}
