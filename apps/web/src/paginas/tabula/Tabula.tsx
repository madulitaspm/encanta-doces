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
import { Link } from '../../app/roteador';
import { Botao } from '../../componentes/Botao';
import { Carga } from '../../componentes/Carga';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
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
}

const dorme = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** O que os guardiões anteriores já disseram, cortado para caber no limite de uma mensagem. */
function resumoDoQueFoiDito(falas: readonly Fala[], reserva: number): string {
  const partes = falas
    .filter((f) => f.resposta?.texto)
    .map((f) => `${f.sala.nome}: ${(f.resposta?.texto ?? '').slice(0, 600)}`);
  return partes.join('\n').slice(0, Math.max(0, LIMITE - reserva));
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
  const [pergunta, setPergunta] = useState('');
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
      if (r && r.estado !== 'pendente') return { sala, resposta: r, motivo: null, sintese: false };
      await dorme(ESPERA_MS);
    }
    return { sala, resposta: null, motivo: 'Sem resposta a tempo.', sintese: false };
  };

  const convocar = async (lista: readonly Sala[]) => {
    const t = pergunta.trim();
    if (t === '') return setAviso('Escreva a pergunta para a mesa.');
    if (ordem.length < 2) return setAviso('Escolha pelo menos dois guardiões.');
    setAviso(null);
    setFalas([]);
    setRodando(true);
    const ditas: Fala[] = [];
    try {
      for (const id of ordem) {
        const sala = lista.find((s) => s.id === id);
        if (!sala || !viva.current) continue;
        const cabeca = `Tábula (rodada coletiva). Pergunta da proprietária: ${t.slice(0, 1500)}`;
        const antes = resumoDoQueFoiDito(ditas, cabeca.length + 60);
        const texto = antes ? `${cabeca}\n\nJá disseram:\n${antes}` : cabeca;
        const fala = await falarCom(sala, texto);
        ditas.push(fala);
        if (viva.current) setFalas([...ditas]);
      }
      const sabio = lista.find((s) => s.id === SALA_SINTESE);
      if (comSintese && sabio && viva.current) {
        const cabeca = `Faça a síntese desta Tábula: pontos de acordo, divergências e próximos passos sugeridos. Pergunta: ${t.slice(0, 1000)}`;
        const antes = resumoDoQueFoiDito(ditas, cabeca.length + 60);
        const fala = await falarCom(sabio, `${cabeca}\n\nRespostas:\n${antes}`);
        ditas.push({ ...fala, sintese: true });
        if (viva.current) setFalas([...ditas]);
      }
    } catch (x) {
      const e = x instanceof ErroApi ? x : new ErroApi('rede');
      if (e.tipo !== 'cancelado')
        setAviso(
          'A rodada foi interrompida por uma falha. O que já foi respondido está abaixo; nada foi decidido.',
        );
    } finally {
      if (viva.current) setRodando(false);
    }
  };

  const alternar = (id: string) =>
    setOrdem((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));

  return (
    <>
      <h1>Tábula</h1>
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
    </>
  );
}
