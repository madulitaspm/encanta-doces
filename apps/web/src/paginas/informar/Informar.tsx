import { useState } from 'react';
import { lerRascunho } from '../copy/rascunho';
import { lerArquivo, lerSelecao } from '../materiais/selecao';
import { ErroApi } from '../../api/erros';
import { validarEntradaAcompanhada, type EntradaAcompanhada } from '../../api/validadores03d';
import { useAgora } from '../../app/relogio';
import { Link } from '../../app/roteador';
import { Botao } from '../../componentes/Botao';
import { Campo } from '../../componentes/Campo';
import { Etiqueta } from '../../componentes/Etiqueta';
import { EstadoVazio } from '../../componentes/estados';
import { pode } from '../../sessao/permissoes';
import { useFuso, useSessaoAtiva } from '../../sessao/SessaoProvider';
import { idCurto } from '../comum/rotulos03c';
import { formatarInstante } from '../minha-empresa/periodo';
import { FormularioEntrada } from './FormularioEntrada';
import { formulariosDisponiveis, formularioPorId, TIPOS_BLOQUEADOS } from './formularios';

interface Acompanhada {
  id: string;
  rotulo: string;
  enviadaEm: number | null;
  situacao: EntradaAcompanhada | null;
  carregando: boolean;
  erro: string | null;
}

const ID_VALIDO = /^[A-Za-z0-9-]{1,64}$/;

function Situacao({ a }: { a: Acompanhada }) {
  const s = a.situacao;
  if (a.carregando) return <span role="status">Verificando…</span>;
  if (a.erro) return <span className="campo-erro">{a.erro}</span>;
  if (!s) return <span className="nota">Ainda não verificada.</span>;
  if (s.status === 'recebida')
    return <Etiqueta tom="atencao">Recebida, aguardando processamento</Etiqueta>;
  if (s.status === 'falhou')
    return <Etiqueta tom="critico">Falhou{s.erroCodigo ? ` (${s.erroCodigo})` : ''}</Etiqueta>;
  return <Etiqueta tom="sucesso">Processada</Etiqueta>;
}

function Acompanhamento({
  itens,
  aoVerificar,
  aoAdicionar,
}: {
  itens: readonly Acompanhada[];
  aoVerificar: (id: string) => void;
  aoAdicionar: (id: string) => void;
}) {
  const { sessao } = useSessaoAtiva();
  const fuso = useFuso();
  const [codigo, setCodigo] = useState('');
  const [erroCodigo, setErroCodigo] = useState<string | null>(null);
  const veCentral = pode(sessao, 'aprovacoes:ler');
  return (
    <section className="grupo" aria-labelledby="g-acompanhar">
      <h2 id="g-acompanhar">Acompanhar o que foi enviado</h2>
      <p className="nota">
        Mostra as entradas enviadas nesta sessão (a lista não é guardada: ao recarregar a página,
        use o código da entrada). Cada envio vira uma proposta na Central e só vale depois da
        aprovação da proprietária.
      </p>
      {itens.length === 0 ? (
        <EstadoVazio>Nenhuma entrada enviada nesta sessão.</EstadoVazio>
      ) : (
        <ul className="lista-simples">
          {itens.map((a) => (
            <li key={a.id} className="item-acompanhada">
              <p>
                <strong>{a.rotulo}</strong> · código <code>{idCurto(a.id)}</code>
                {a.enviadaEm !== null ? ` · enviada em ${formatarInstante(a.enviadaEm, fuso)}` : ''}
              </p>
              <p>
                <Situacao a={a} />{' '}
                {a.situacao?.simulacao ? (
                  <Etiqueta tom="neutro">Interpretação simulada (teste)</Etiqueta>
                ) : null}
              </p>
              {a.situacao?.grupo ? (
                <div>
                  <p>
                    Proposta criada: <strong>{a.situacao.grupo.titulo}</strong>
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
                  </p>
                  {a.situacao.grupo.perguntas.length > 0 ? (
                    <>
                      <p className="nota">O sistema precisa que você esclareça:</p>
                      <ul className="lista-simples">
                        {a.situacao.grupo.perguntas.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                    </>
                  ) : a.situacao.grupo.quantidadePerguntas > 0 ? (
                    <p className="nota">
                      O sistema tem {a.situacao.grupo.quantidadePerguntas} pergunta(s) para quem
                      decide; elas aparecem na Central de aprovações.
                    </p>
                  ) : null}
                </div>
              ) : a.situacao?.status === 'processada' ? (
                <p className="nota">Processada sem proposta nova.</p>
              ) : null}
              <Botao
                variante="secundario"
                disabled={a.carregando}
                onClick={() => aoVerificar(a.id)}
              >
                Verificar situação
              </Botao>
            </li>
          ))}
        </ul>
      )}
      <form
        className="campo-linha"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const c = codigo.trim();
          if (!ID_VALIDO.test(c)) {
            setErroCodigo('Informe o código completo da entrada.');
            return;
          }
          setErroCodigo(null);
          aoAdicionar(c);
          setCodigo('');
        }}
      >
        <Campo
          rotulo="Acompanhar uma entrada pelo código"
          value={codigo}
          erro={erroCodigo}
          ajuda="Só entradas enviadas por você."
          maxLength={64}
          onChange={(e) => setCodigo(e.target.value)}
        />
        <Botao type="submit" variante="secundario">
          Acompanhar
        </Botao>
      </form>
    </section>
  );
}

/**
 * Informar (03D): formulários por tipo, que viram propostas na Central, e acompanhamento do que
 * foi enviado. Sem texto livre, voz, foto ou anexo (IA real e anexos seguem bloqueados). Nenhum
 * valor é calculado aqui; o servidor valida e a proprietária decide.
 */
/** Rascunho levado do Estúdio de copy (só campos simples; o servidor valida tudo de novo). */
function rascunhoDoEstudio(): Record<string, string> {
  const o = lerRascunho();
  return o
    ? {
        categoria: 'publicacao',
        titulo: o.titulo.slice(0, 200),
        plataforma: o.plataforma.slice(0, 60),
        formato: o.formato.slice(0, 60),
        legenda: o.legenda.slice(0, 2200),
      }
    : {};
}

/** Levados da biblioteca de mídias: arquivo conferido (cadastro) ou mídias escolhidas, na ordem (publicação). */
function iniciaisDaBiblioteca(formId: string, q: { arquivo: boolean; midias: boolean }) {
  if (formId === 'material' && q.arquivo) {
    const a = lerArquivo();
    return a
      ? {
          nome: a.nome.slice(0, 200),
          sha256: a.sha256,
          formato_arquivo: a.formatoArquivo,
        }
      : null;
  }
  if (formId === 'social_agendar' && q.midias) {
    const s = lerSelecao();
    return s
      ? { formato: s.formato, midias: JSON.stringify(s.ids.map((id) => ({ material: id }))) }
      : null;
  }
  return null;
}

export function Informar() {
  const { sessao, cliente } = useSessaoAtiva();
  const agora = useAgora();
  const disponiveis = formulariosDisponiveis(sessao);
  // Atalhos de outras telas (ex.: Planner): /informar?form=<id>&alvo=<id do registro>.
  const [pre] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    const form = q.get('form') ?? '';
    const alvo = q.get('alvo') ?? '';
    return {
      form: disponiveis.some((f) => f.id === form) ? form : '',
      alvo: ID_VALIDO.test(alvo) ? alvo : '',
      versao: /^\d{1,6}$/.test(q.get('versao') ?? '') ? (q.get('versao') ?? '') : '',
      data: /^\d{4}-\d{2}-\d{2}$/.test(q.get('data') ?? '') ? (q.get('data') ?? '') : '',
      rascunho: q.get('rascunho') === '1',
      arquivo: q.get('arquivo') === '1',
      midias: q.get('midias') === '1',
    };
  });
  const [escolhido, setEscolhido] = useState(pre.form);
  const [versao, setVersao] = useState(0);
  const [aviso, setAviso] = useState<string | null>(null);
  const [itens, setItens] = useState<Acompanhada[]>([]);
  const formulario = formularioPorId(escolhido);

  const atualizar = (id: string, mudar: (a: Acompanhada) => Acompanhada) =>
    setItens((l) => l.map((a) => (a.id === id ? mudar(a) : a)));

  const verificar = (id: string) => {
    atualizar(id, (a) => ({ ...a, carregando: true, erro: null }));
    cliente
      .obter(`/api/entradas/${id}`, validarEntradaAcompanhada)
      .then((s) => atualizar(id, (a) => ({ ...a, carregando: false, situacao: s, erro: null })))
      .catch((e: unknown) => {
        const erro = e instanceof ErroApi ? e : new ErroApi('rede');
        if (erro.tipo === 'cancelado') return;
        atualizar(id, (a) => ({
          ...a,
          carregando: false,
          erro:
            erro.tipo === 'nao-encontrado'
              ? 'Não encontramos esta entrada (ou ela não é sua).'
              : 'Não foi possível verificar agora. Tente de novo.',
        }));
      });
  };

  const registrar = (id: string, rotulo: string, enviadaEm: number | null) => {
    setItens((l) =>
      l.some((a) => a.id === id)
        ? l
        : [{ id, rotulo, enviadaEm, situacao: null, carregando: false, erro: null }, ...l],
    );
    verificar(id);
  };

  if (disponiveis.length === 0)
    return (
      <>
        <h1>Informar</h1>
        <EstadoVazio>Nenhum formulário disponível para o seu perfil.</EstadoVazio>
      </>
    );

  return (
    <>
      <h1>Informar</h1>
      <p className="nota">
        Registre fatos por formulário. Nada é gravado direto: cada envio vira uma proposta na
        Central de aprovações e só vale depois da decisão da proprietária. Valores calculados,
        quantidades derivadas e dados de cliente não são alterados por aqui.
      </p>
      <div className="campo">
        <label htmlFor="tipo-informar">O que você quer informar?</label>
        <select
          id="tipo-informar"
          value={escolhido}
          onChange={(e) => {
            setEscolhido(e.target.value);
            setAviso(null);
            setVersao((v) => v + 1);
          }}
        >
          <option value="">Selecione…</option>
          {disponiveis.map((f) => (
            <option key={f.id} value={f.id}>
              {f.titulo}
            </option>
          ))}
        </select>
      </div>
      {aviso ? (
        <p className="estado estado-ok" role="status">
          {aviso}
        </p>
      ) : null}
      {formulario ? (
        <section className="grupo" aria-labelledby="g-formulario">
          <h2 id="g-formulario">{formulario.titulo}</h2>
          <p className="nota">{formulario.resumo}</p>
          <FormularioEntrada
            key={`${formulario.id}-${versao}`}
            formulario={formulario}
            inicial={
              formulario.id === 'conteudo' && pre.rascunho
                ? rascunhoDoEstudio()
                : formulario.id === 'rotina_acao' && pre.alvo && pre.versao
                  ? {
                      rotina: `${pre.alvo}@${pre.versao}`,
                      ...(pre.data ? { data_ocorrencia: pre.data } : {}),
                    }
                  : iniciaisDaBiblioteca(formulario.id, pre)
                    ? (iniciaisDaBiblioteca(formulario.id, pre) ?? {})
                    : pre.alvo &&
                        formulario.id === pre.form &&
                        (['compromisso', 'produto'].includes(formulario.campos[0]?.tipo ?? '') ||
                          formulario.id === 'conciliacao')
                      ? { [formulario.campos[0]?.id ?? '']: pre.alvo }
                      : {}
            }
            destino={(conteudo, chave) => ({
              caminho: '/api/entradas',
              corpo: { tipo: 'estruturada', conteudo, chave_idempotencia: chave },
            })}
            rotuloEnviar="Enviar para a Central"
            aoEnviado={(r) => {
              registrar(r.entradaId, formulario.titulo, agora().getTime());
              setAviso(
                r.reenvio
                  ? 'Este envio já tinha sido recebido: nada foi duplicado.'
                  : r.possivelReenvioDe.length > 0
                    ? 'Entrada recebida. Atenção: já existe uma entrada com o mesmo conteúdo; confira se não é repetida.'
                    : 'Entrada recebida. Ela vira uma proposta na Central de aprovações.',
              );
              setVersao((v) => v + 1);
            }}
          />
        </section>
      ) : null}
      <Acompanhamento
        itens={itens}
        aoVerificar={verificar}
        aoAdicionar={(id) => registrar(id, 'Entrada acompanhada pelo código', null)}
      />
      <section className="grupo" aria-labelledby="g-bloqueados">
        <h2 id="g-bloqueados">O que ainda não há formulário</h2>
        <p className="nota">
          Nada disto é simulado: continua bloqueado até haver desenho e autorização próprios.
        </p>
        <ul className="lista-simples">
          {TIPOS_BLOQUEADOS.map((b) => (
            <li key={b.tipo}>
              <strong>{b.tipo}.</strong> {b.motivo}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
