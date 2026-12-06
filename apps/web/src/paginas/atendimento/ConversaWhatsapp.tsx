import { useState, type FormEvent } from 'react';
import { useConsulta } from '../../api/useConsulta';
import {
  validarAtendimento,
  validarConversaWhatsapp,
  validarResultadoEnvio,
} from '../../api/validadoresConclusao';
import { Botao } from '../../componentes/Botao';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';

/**
 * Conversa de WhatsApp de um contato: histórico (recebidas e enviadas), situação (janela de 24 h,
 * consentimento, quem atende) e envio. No modo simulado NADA sai do sistema: o servidor decide e só
 * registra; mensagem por modelo (possivelmente tarifada) fica bloqueada até autorização expressa.
 */
export function ConversaWhatsapp({ contaId, contato }: { contaId: string; contato: string }) {
  const { cliente } = useSessaoAtiva();
  const { estado, recarregar } = useConsulta(
    `/api/social/whatsapp/conversa?contato=${encodeURIComponent(contato)}`,
    validarConversaWhatsapp,
  );
  const [texto, setTexto] = useState('');
  const [tipo, setTipo] = useState<'texto_livre' | 'modelo'>('texto_livre');
  const [aviso, setAviso] = useState<string | null>(null);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setAviso(null);
    try {
      const r = await cliente.enviar(
        '/api/social/whatsapp/enviar',
        { conta_id: contaId, contato, tipo, texto },
        validarResultadoEnvio,
      );
      setAviso(
        r.estado === 'simulada'
          ? 'Registrada como simulada: nada foi enviado de verdade.'
          : `Bloqueada: ${r.explicacao ?? 'não permitido'}`,
      );
      setTexto('');
      recarregar();
    } catch {
      setAviso('Não foi possível registrar agora.');
    }
  };
  const trocar = async (atendimento: 'assistente' | 'humano') => {
    try {
      await cliente.enviar(
        '/api/social/whatsapp/atendimento',
        { contato, atendimento },
        validarAtendimento,
      );
      recarregar();
    } catch {
      setAviso('Não foi possível trocar o atendimento agora.');
    }
  };

  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando a conversa">
      {(c) => (
        <section aria-label={`Conversa com ${contato}`}>
          <h3>Conversa com {contato}</h3>
          <p>
            <Etiqueta tom={c.situacao.janelaAberta ? 'sucesso' : 'atencao'}>
              {c.situacao.janelaAberta ? 'Janela de 24 h aberta' : 'Janela de 24 h fechada'}
            </Etiqueta>{' '}
            <Etiqueta tom={c.situacao.consentimento === 'revogado' ? 'critico' : 'neutro'}>
              Consentimento: {c.situacao.consentimento}
            </Etiqueta>{' '}
            <Etiqueta tom="neutro">
              Atende: {c.situacao.atendimento === 'humano' ? 'uma pessoa' : 'o assistente'}
            </Etiqueta>{' '}
            <Botao
              variante="secundario"
              onClick={() => trocar(c.situacao.atendimento === 'humano' ? 'assistente' : 'humano')}
            >
              {c.situacao.atendimento === 'humano'
                ? 'Devolver ao assistente'
                : 'Assumir atendimento (pessoa)'}
            </Botao>
          </p>
          <ul className="lista-simples" aria-label="Histórico da conversa">
            {c.mensagens.map((m, i) => (
              <li key={`${m.em}-${i}`}>
                <strong>{m.sentido === 'recebida' ? 'Cliente' : 'Nós'}</strong>: {m.texto}
                {m.sentido === 'enviada'
                  ? ` · ${m.estado === 'bloqueada' ? `bloqueada (${m.explicacao ?? ''})` : 'simulada'}`
                  : ''}
              </li>
            ))}
          </ul>
          <form onSubmit={enviar}>
            <label>
              Tipo{' '}
              <select value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}>
                <option value="texto_livre">Texto livre (só na janela de 24 h)</option>
                <option value="modelo">Modelo aprovado (pode ser tarifado: bloqueado)</option>
              </select>
            </label>{' '}
            <label>
              Mensagem{' '}
              <input
                value={texto}
                maxLength={4096}
                required
                onChange={(e) => setTexto(e.target.value)}
              />
            </label>{' '}
            <Botao type="submit">Registrar envio (simulado)</Botao>
          </form>
          {aviso ? <p role="status">{aviso}</p> : null}
        </section>
      )}
    </Carga>
  );
}
