import { useState, type FormEvent } from 'react';
import { useConsulta } from '../api/useConsulta';
import {
  TIPOS_CHAMADO,
  validarChamadoDetalhe,
  validarChamados,
  validarOk,
  type ChamadoResumo,
  type TipoChamado,
} from '../api/validadoresSuporte';
import { Botao } from '../componentes/Botao';
import { Carga } from '../componentes/Carga';
import { Etiqueta } from '../componentes/Etiqueta';
import { EstadoVazio } from '../componentes/estados';
import { useSessaoAtiva } from '../sessao/SessaoProvider';
import { formatarInstante } from './minha-empresa/periodo';

export const ROTULO_TIPO: Record<TipoChamado, string> = {
  bug: 'Problema (bug)',
  sugestao: 'Sugestão',
  reclamacao: 'Reclamação',
  duvida: 'Dúvida',
};
export const ROTULO_STATUS: Record<string, string> = {
  aberto: 'Aberto',
  em_analise: 'Em análise',
  respondido: 'Respondido',
  resolvido: 'Resolvido',
  descartado: 'Descartado',
};

function Conversa({ id, aoMudar }: { id: string; aoMudar: () => void }) {
  const { cliente } = useSessaoAtiva();
  const { estado, recarregar } = useConsulta(`/api/suporte/chamados/${id}`, validarChamadoDetalhe);
  const [resposta, setResposta] = useState('');
  const [erro, setErro] = useState(false);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(false);
    try {
      await cliente.enviar(`/api/suporte/chamados/${id}/respostas`, { texto: resposta }, validarOk);
      setResposta('');
      recarregar();
      aoMudar();
    } catch {
      setErro(true);
    }
  }
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando a conversa">
      {(d) => (
        <div className="conversa-suporte">
          <p>{d.descricao}</p>
          <ul>
            {d.respostas.map((r) => (
              <li key={r.id}>
                <strong>{r.autoria === 'fundadora' ? 'Equipe Grimorium' : 'Você'}</strong>{' '}
                <small>{formatarInstante(r.criadoEm)}</small>
                <p>{r.texto}</p>
              </li>
            ))}
          </ul>
          {d.status === 'resolvido' || d.status === 'descartado' ? (
            <p role="status">Este chamado foi encerrado.</p>
          ) : (
            <form onSubmit={(e) => void enviar(e)}>
              <div className="campo">
                <label htmlFor={`resp-${id}`}>Sua resposta</label>
                <textarea
                  id={`resp-${id}`}
                  maxLength={4000}
                  required
                  value={resposta}
                  onChange={(e) => setResposta(e.target.value)}
                />
              </div>
              {erro ? (
                <p className="campo-erro" role="alert">
                  Não foi possível enviar agora. Tente de novo em instantes.
                </p>
              ) : null}
              <Botao type="submit">Enviar resposta</Botao>
            </form>
          )}
        </div>
      )}
    </Carga>
  );
}

/** Central de suporte da pessoa: abre chamados (bug, sugestão, reclamação, dúvida) e acompanha as respostas. */
export function Suporte() {
  const { cliente } = useSessaoAtiva();
  const { estado, recarregar } = useConsulta('/api/suporte/chamados', validarChamados);
  const [tipo, setTipo] = useState<TipoChamado>('duvida');
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);
  const [aviso, setAviso] = useState<'ok' | 'erro' | 'limite' | null>(null);

  async function criar(e: FormEvent) {
    e.preventDefault();
    setAviso(null);
    try {
      await cliente.enviar('/api/suporte/chamados', { tipo, titulo, descricao }, validarOk);
      setTitulo('');
      setDescricao('');
      setAviso('ok');
      recarregar();
    } catch (x) {
      setAviso((x as { status?: number }).status === 429 ? 'limite' : 'erro');
    }
  }

  return (
    <section aria-labelledby="titulo-suporte" className="bloco-suporte">
      <h2 id="titulo-suporte">Fale com a equipe do Grimorium</h2>
      <form onSubmit={(e) => void criar(e)}>
        <div className="campo">
          <label htmlFor="suporte-tipo">Assunto</label>
          <select
            id="suporte-tipo"
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoChamado)}
          >
            {TIPOS_CHAMADO.map((t) => (
              <option key={t} value={t}>
                {ROTULO_TIPO[t]}
              </option>
            ))}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="suporte-titulo">Título</label>
          <input
            id="suporte-titulo"
            type="text"
            minLength={3}
            maxLength={120}
            required
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
          />
        </div>
        <div className="campo">
          <label htmlFor="suporte-descricao">Conte o que aconteceu</label>
          <textarea
            id="suporte-descricao"
            maxLength={4000}
            required
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
          <p className="campo-ajuda">
            Não escreva senhas nem dados de clientes. A equipe vê só o que você enviar aqui.
          </p>
        </div>
        {aviso === 'ok' ? <p role="status">Chamado enviado. Acompanhe a resposta abaixo.</p> : null}
        {aviso === 'limite' ? (
          <p className="campo-erro" role="alert">
            Muitos chamados em pouco tempo. Tente de novo mais tarde.
          </p>
        ) : null}
        {aviso === 'erro' ? (
          <p className="campo-erro" role="alert">
            Não foi possível enviar agora. Tente de novo em instantes.
          </p>
        ) : null}
        <Botao type="submit">Enviar chamado</Botao>
      </form>
      <h3>Meus chamados</h3>
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando seus chamados">
        {(lista: ChamadoResumo[]) =>
          lista.length === 0 ? (
            <EstadoVazio>Você ainda não abriu nenhum chamado.</EstadoVazio>
          ) : (
            <ul className="lista-chamados">
              {lista.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-expanded={aberto === c.id}
                    onClick={() => setAberto(aberto === c.id ? null : c.id)}
                  >
                    {c.titulo}
                  </button>{' '}
                  <Etiqueta>{ROTULO_TIPO[c.tipo]}</Etiqueta>{' '}
                  <Etiqueta tom={c.status === 'respondido' ? 'sucesso' : 'neutro'}>
                    {ROTULO_STATUS[c.status] ?? c.status}
                  </Etiqueta>
                  {aberto === c.id ? <Conversa id={c.id} aoMudar={recarregar} /> : null}
                </li>
              ))}
            </ul>
          )
        }
      </Carga>
    </section>
  );
}
