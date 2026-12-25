import { useCallback, useEffect, useState } from 'react';
import { lerOpcoesDeAcesso } from '../api/cliente';
import { ErroApi } from '../api/erros';
import { Botao } from '../componentes/Botao';
import { EstadoCarregando } from '../componentes/estados';
import { Etiqueta } from '../componentes/Etiqueta';
import { useSessaoAtiva } from '../sessao/SessaoProvider';
import { entrarComPasskey, MENSAGEM_ACESSO } from './passkey';
import { recarregarNaRaiz } from './recarregar';

interface Aparelho {
  id: string;
  nome: string;
  sincronizado: boolean;
  cadastrado_em: number;
  ultimo_acesso_em: number | null;
  este_aparelho: boolean;
}
interface SessaoLista {
  id: string;
  aparelho: string;
  iniciada_em: number;
  ultimo_acesso_em: number;
  expira_em: number;
  esta_sessao: boolean;
}
interface Lista {
  aparelhos: Aparelho[];
  sessoes: SessaoLista[];
}

const ehObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number => (typeof v === 'number' ? v : 0);

/** Validador estrito (forma inesperada → erro): só os campos que a tela usa. */
function validarLista(bruto: unknown): Lista {
  if (!ehObjeto(bruto) || !Array.isArray(bruto['aparelhos']) || !Array.isArray(bruto['sessoes']))
    throw new ErroApi('resposta-invalida');
  return {
    aparelhos: bruto['aparelhos'].filter(ehObjeto).map((a) => ({
      id: String(a['id']),
      nome: String(a['nome']),
      sincronizado: a['sincronizado'] === true,
      cadastrado_em: num(a['cadastrado_em']),
      ultimo_acesso_em: typeof a['ultimo_acesso_em'] === 'number' ? a['ultimo_acesso_em'] : null,
      este_aparelho: a['este_aparelho'] === true,
    })),
    sessoes: bruto['sessoes'].filter(ehObjeto).map((s) => ({
      id: String(s['id']),
      aparelho: String(s['aparelho']),
      iniciada_em: num(s['iniciada_em']),
      ultimo_acesso_em: num(s['ultimo_acesso_em']),
      expira_em: num(s['expira_em']),
      esta_sessao: s['esta_sessao'] === true,
    })),
  };
}
const validarOk = (b: unknown): { ok: boolean } => ({ ok: ehObjeto(b) && b['ok'] === true });
const validarConvite = (b: unknown): { link: string } => {
  if (!ehObjeto(b) || typeof b['link'] !== 'string') throw new ErroApi('resposta-invalida');
  return { link: b['link'] };
};

/** Aparelhos e sessões da própria pessoa: cadastrar outro aparelho, remover aparelho, encerrar sessões. */
export function Aparelhos() {
  const { cliente, sessao } = useSessaoAtiva();
  const [lista, setLista] = useState<Lista | null>(null);
  const [estado, setEstado] = useState<'carregando' | 'pronto' | 'indisponivel' | 'erro'>(
    'carregando',
  );
  const [aviso, setAviso] = useState<string | null>(null);
  const [convite, setConvite] = useState<string | null>(null);
  const [remover, setRemover] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      setLista(await cliente.obter('/api/acesso/aparelhos', validarLista));
      setEstado('pronto');
    } catch (e) {
      setEstado(e instanceof ErroApi && e.tipo === 'nao-encontrado' ? 'indisponivel' : 'erro');
    }
  }, [cliente]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const quando = (ms: number | null) =>
    ms === null
      ? '—'
      : new Date(ms).toLocaleString('pt-BR', {
          timeZone: sessao.fuso,
          dateStyle: 'short',
          timeStyle: 'short',
        });

  /** Ações sensíveis pedem a passkey de novo quando a confirmação recente venceu (o servidor decide). */
  async function comConfirmacao<T>(acao: () => Promise<T>): Promise<T | null> {
    try {
      return await acao();
    } catch (e) {
      if (e instanceof ErroApi && e.codigo === 'CONFIRMAR_DE_NOVO') {
        const r = await entrarComPasskey();
        if (!r.ok) {
          setAviso(MENSAGEM_ACESSO[r.motivo]);
          return null;
        }
        return acao();
      }
      throw e;
    }
  }

  async function adicionarAparelho() {
    setAviso(null);
    setConvite(null);
    try {
      const r = await comConfirmacao(() =>
        cliente.enviar('/api/acesso/convites', {}, validarConvite),
      );
      if (r) setConvite(r.link);
    } catch {
      setAviso('Não foi possível criar o convite agora. Tente de novo em instantes.');
    }
  }

  async function removerAparelho(id: string) {
    setAviso(null);
    setRemover(null);
    try {
      const r = await comConfirmacao(() =>
        cliente.enviar(`/api/acesso/credenciais/${id}/revogar`, {}, validarOk),
      );
      if (r?.ok) await carregar();
    } catch (e) {
      setAviso(
        e instanceof ErroApi && e.codigo === 'ULTIMO_APARELHO'
          ? 'Este é o único aparelho cadastrado e não pode ser removido. Cadastre outro antes.'
          : 'Não foi possível remover o aparelho.',
      );
    }
  }

  async function encerrar(id: string) {
    setAviso(null);
    try {
      await cliente.enviar(`/api/acesso/sessoes/${id}/revogar`, {}, validarOk);
      await carregar();
    } catch {
      setAviso('Não foi possível encerrar essa sessão.');
    }
  }

  async function sair(todos: boolean) {
    try {
      await cliente.enviar(todos ? '/api/acesso/sair-todos' : '/api/acesso/sair', {}, validarOk);
    } finally {
      // Modo Access: encerra também a sessão da Cloudflare (senão o próximo acesso reentraria sozinho).
      const o = await lerOpcoesDeAcesso();
      if (o.access && !o.acessoLegado) window.location.assign('/cdn-cgi/access/logout');
      else recarregarNaRaiz();
    }
  }

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setAviso('Link copiado. Abra-o no outro aparelho em até 15 minutos.');
    } catch {
      setAviso('Não foi possível copiar sozinho: segure o texto do link e copie.');
    }
  }

  if (estado === 'indisponivel') return null; // ambiente sem passkey (ex.: execução local de desenvolvimento)
  if (estado === 'carregando') return <EstadoCarregando rotulo="Carregando aparelhos" />;
  if (estado === 'erro' || !lista)
    return <p role="alert">Não foi possível carregar os aparelhos. Atualize a página.</p>;

  return (
    <section aria-labelledby="titulo-aparelhos" className="bloco-aparelhos">
      <h2 id="titulo-aparelhos">Aparelhos e acesso</h2>
      <p className="nota">
        Cada aparelho entra com a própria chave de acesso (digital, rosto ou PIN). Tenha pelo menos
        dois aparelhos cadastrados, por segurança.
      </p>
      {aviso ? <p role="status">{aviso}</p> : null}

      <h3>Aparelhos cadastrados</h3>
      <ul className="lista-aparelhos">
        {lista.aparelhos.map((a) => (
          <li key={a.id}>
            <strong>{a.nome}</strong>{' '}
            {a.este_aparelho ? <Etiqueta tom="sucesso">Este aparelho</Etiqueta> : null}
            <span className="nota">
              Cadastrado em {quando(a.cadastrado_em)} · último acesso {quando(a.ultimo_acesso_em)}
            </span>
            <div>
              {remover === a.id ? (
                <>
                  <span>Remover este aparelho? Ele deixa de entrar.</span>{' '}
                  <Botao variante="secundario" onClick={() => removerAparelho(a.id)}>
                    Sim, remover
                  </Botao>{' '}
                  <Botao variante="secundario" onClick={() => setRemover(null)}>
                    Cancelar
                  </Botao>
                </>
              ) : (
                <Botao variante="secundario" onClick={() => setRemover(a.id)}>
                  Remover {a.nome}
                </Botao>
              )}
            </div>
          </li>
        ))}
      </ul>

      <Botao onClick={adicionarAparelho}>Adicionar outro aparelho</Botao>
      {convite ? (
        <div className="convite-gerado">
          <p>
            Abra este link <strong>no outro aparelho</strong> (celular ou tablet). Ele vale uma vez
            só e por 15 minutos. Não compartilhe com ninguém.
          </p>
          <input
            readOnly
            value={convite}
            aria-label="Link do convite"
            onFocus={(e) => e.target.select()}
          />
          <Botao variante="secundario" onClick={() => copiar(convite)}>
            Copiar link
          </Botao>
        </div>
      ) : null}

      <h3>Sessões abertas</h3>
      <ul className="lista-aparelhos">
        {lista.sessoes.map((s) => (
          <li key={s.id}>
            <strong>{s.aparelho}</strong>{' '}
            {s.esta_sessao ? <Etiqueta tom="sucesso">Esta sessão</Etiqueta> : null}
            <span className="nota">
              Iniciada em {quando(s.iniciada_em)} · último acesso {quando(s.ultimo_acesso_em)}
            </span>
            {!s.esta_sessao ? (
              <div>
                <Botao variante="secundario" onClick={() => encerrar(s.id)}>
                  Encerrar sessão de {s.aparelho}
                </Botao>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="acoes-sair">
        <Botao variante="secundario" onClick={() => sair(false)}>
          Sair deste aparelho
        </Botao>{' '}
        <Botao variante="secundario" onClick={() => sair(true)}>
          Sair de todos os aparelhos
        </Botao>
      </div>
    </section>
  );
}
