import { ErroApi } from '../../api/erros';
import { Link } from '../../app/roteador';
import { pode } from '../../sessao/permissoes';
import { useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import {
  validarEsquecida,
  validarMemorias,
  type NotaDeMemoria,
} from '../../api/validadoresConclusao';
import { validarSalas } from '../../api/validadores03e';
import { obj } from '../../api/validadores';
import { Botao } from '../../componentes/Botao';
import { Secao } from '../../componentes/Secao';
import { Carga } from '../../componentes/Carga';
import { EstadoVazio } from '../../componentes/estados';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { nomeDoGuardiao } from '../central/rotulos';

const categorias = [
  ['lembrete', 'Lembrete'],
  ['preferencia', 'Preferência'],
  ['correcao', 'Correção'],
  ['estrategia', 'Estratégia confirmada'],
  ['rejeicao', 'Recomendação rejeitada'],
  ['hipotese', 'Hipótese'],
] as const;
const titulos = new Map<string, string>(categorias);
const guardada = (bruto: unknown) => obj(bruto).guardada === true;

/**
 * Memória dos Guardiões: as notas curtas que os Guardiões gravaram a SEU pedido, só as suas
 * (nunca de outra pessoa). Dá para apagar uma nota; apagar não altera nenhum dado da empresa.
 */
export function Memoria() {
  const { cliente, sessao } = useSessaoAtiva();
  const [busca, setBusca] = useState('');
  const [termo, setTermo] = useState('');
  const salas = useConsulta('/api/conselho/salas', validarSalas);
  const { estado, recarregar } = useConsulta(
    termo ? `/api/minha-memoria?busca=${encodeURIComponent(termo)}` : '/api/minha-memoria',
    validarMemorias,
  );
  const [editando, setEditando] = useState<NotaDeMemoria | null>(null);
  const [conteudo, setConteudo] = useState('');
  const [assunto, setAssunto] = useState('');
  const [categoria, setCategoria] = useState('lembrete');
  const [guardiao, setGuardiao] = useState('');
  const [ocupada, setOcupada] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<string | null>(null);

  async function esquecer(id: string) {
    setAviso(null);
    setConfirmar(null);
    try {
      await cliente.enviar(`/api/minha-memoria/${id}/esquecer`, {}, validarEsquecida);
      setAviso('Nota apagada.');
      recarregar();
    } catch {
      setAviso('Não foi possível apagar a nota agora.');
    }
  }

  function editar(n: NotaDeMemoria) {
    setEditando(n);
    setCategoria('correcao');
    setConteudo(n.conteudo);
    setAssunto(n.assunto ?? '');
  }

  function limpar() {
    setEditando(null);
    setConteudo('');
    setAssunto('');
    setCategoria('lembrete');
  }

  async function guardar() {
    setAviso(null);
    if (ocupada) return;
    setOcupada(true);
    try {
      const dados = { conteudo, categoria, ...(assunto.trim() ? { assunto: assunto.trim() } : {}) };
      const ok = editando
        ? await cliente.enviar(
            `/api/minha-memoria/${editando.id}/corrigir`,
            { ...dados, versao: editando.versao },
            guardada,
          )
        : await cliente.enviar('/api/minha-memoria', { ...dados, guardiao }, guardada);
      if (!ok) throw new Error('Resposta inesperada');
      setAviso('Nota guardada.');
      limpar();
      recarregar();
    } catch (e) {
      setAviso(
        e instanceof ErroApi && e.codigo === 'MEMORIA_ASSUNTO_CONFLITANTE'
          ? 'Já existe uma nota sobre esse assunto para este Guardião. Abra a nota para corrigi-la.'
          : 'Não foi possível guardar a nota. Confira o texto e recarregue se a versão tiver mudado.',
      );
    } finally {
      setOcupada(false);
    }
  }

  return (
    <>
      <h1>Memória dos Guardiões</h1>
      <p className="nota">As notas são privadas e vinculadas ao Guardião escolhido.</p>
      {salas.estado.tipo === 'ok' && salas.estado.dados.length > 0 ? (
        <Secao titulo={editando ? 'Corrigir nota' : 'Registrar nota ou feedback'}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void guardar();
            }}
          >
            {editando ? (
              <p>{nomeDoGuardiao(editando.guardiao)}</p>
            ) : (
              <div className="campo">
                <label htmlFor="nota-guardiao">Guardião da nota</label>
                <select
                  id="nota-guardiao"
                  required
                  value={guardiao}
                  onChange={(e) => setGuardiao(e.target.value)}
                >
                  <option value="">Selecione…</option>
                  {salas.estado.dados.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="campo">
              <label htmlFor="nota-categoria">Tipo de nota</label>
              <select
                id="nota-categoria"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
              >
                {categorias.map(([id, titulo]) => (
                  <option key={id} value={id}>
                    {titulo}
                  </option>
                ))}
              </select>
            </div>
            <div className="campo">
              <label htmlFor="nota-assunto">Assunto (opcional)</label>
              <input
                id="nota-assunto"
                maxLength={80}
                value={assunto}
                onChange={(e) => setAssunto(e.target.value)}
              />
            </div>
            <div className="campo">
              <label htmlFor="nota-conteudo">Texto da nota</label>
              <textarea
                id="nota-conteudo"
                rows={3}
                required
                minLength={3}
                maxLength={500}
                value={conteudo}
                onChange={(e) => setConteudo(e.target.value)}
              />
            </div>
            <Botao type="submit" disabled={ocupada}>
              Guardar nota
            </Botao>{' '}
            {editando ? (
              <Botao variante="secundario" onClick={limpar}>
                Cancelar edição
              </Botao>
            ) : null}
          </form>
        </Secao>
      ) : null}
      {pode(sessao, 'configuracoes:alterar') ? (
        <Secao titulo="Conhecimento empresarial aprovado">
          <ul className="lista-simples">
            <li>
              <Link para="/preferencias">Procedimentos e preferências da empresa</Link>
            </li>
            <li>
              <Link para="/metas">Objetivos registrados</Link>
            </li>
            <li>
              <Link para="/central">Decisões da Central de Aprovações</Link>
            </li>
          </ul>
        </Secao>
      ) : null}
      <form
        className="grupo-filtros"
        role="search"
        aria-label="Pesquisar notas"
        onSubmit={(e) => {
          e.preventDefault();
          setTermo(busca.trim());
        }}
      >
        <label htmlFor="busca-nota">Buscar na memória</label>
        <input
          id="busca-nota"
          type="search"
          maxLength={150}
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        <Botao type="submit" variante="secundario">
          Buscar
        </Botao>
      </form>
      {aviso ? (
        <p role="status" className="nota">
          {aviso}
        </p>
      ) : null}
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando a memória">
        {(notas) =>
          notas.length === 0 ? (
            <EstadoVazio>Nenhuma nota guardada.</EstadoVazio>
          ) : (
            <ul className="lista-cartoes" aria-label="Notas guardadas">
              {notas.map((n) => (
                <li key={n.id} className="cartao">
                  <p className="nota">
                    {nomeDoGuardiao(n.guardiao)} ·{' '}
                    {new Date(n.criadoEm).toLocaleString('pt-BR', {
                      timeZone: sessao.fuso,
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </p>
                  {n.assunto ? <strong>{n.assunto}</strong> : null}
                  <p>{n.conteudo}</p>
                  <p className="nota">
                    {titulos.get(n.categoria) ?? n.categoria} ·{' '}
                    {n.origem === 'feedback'
                      ? 'Feedback registrado'
                      : n.origem === 'conversa'
                        ? 'Pedido na conversa'
                        : 'Nota anterior'}
                  </p>
                  <Botao variante="secundario" onClick={() => editar(n)}>
                    Corrigir esta nota
                  </Botao>{' '}
                  {confirmar === n.id ? (
                    <>
                      <Botao variante="primario" onClick={() => esquecer(n.id)}>
                        Apagar de vez
                      </Botao>{' '}
                      <Botao variante="secundario" onClick={() => setConfirmar(null)}>
                        Manter
                      </Botao>
                    </>
                  ) : (
                    <Botao variante="secundario" onClick={() => setConfirmar(n.id)}>
                      Apagar esta nota
                    </Botao>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Carga>
    </>
  );
}
