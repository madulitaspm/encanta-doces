import { useState, type FormEvent } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { validarCaixaUnificada } from '../../api/validadoresConclusao';
import { Botao } from '../../componentes/Botao';
import { Carga } from '../../componentes/Carga';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { formatarData } from '../minha-empresa/periodo';
import { ConversaWhatsapp } from './ConversaWhatsapp';

const REDE: Record<string, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  whatsapp: 'WhatsApp',
};

/**
 * Caixa unificada (M04): mensagens das redes e o histórico de atendimento num só lugar, com busca de
 * texto (FTS5, sem acento e com plurais). Nada sai do sistema nesta fase: os envios do WhatsApp são só registrados (simulados).
 */
export function CaixaUnificada() {
  const [digitado, setDigitado] = useState('');
  const [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState<{ contaId: string; contato: string } | null>(null);
  const caminho = `/api/atendimento/central${busca ? `?q=${encodeURIComponent(busca)}` : ''}`;
  const { estado, recarregar } = useConsulta(caminho, validarCaixaUnificada);
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    setBusca(digitado.trim());
  };
  return (
    <Secao titulo="Caixa unificada (redes e atendimentos)">
      <form onSubmit={enviar} role="search">
        <label htmlFor="caixa-busca">Buscar nas conversas</label>
        <input
          id="caixa-busca"
          type="search"
          value={digitado}
          maxLength={200}
          onChange={(e) => setDigitado(e.target.value)}
        />
        <Botao type="submit">Buscar</Botao>
      </form>
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando a caixa unificada">
        {(c) =>
          c.mensagens.length === 0 && c.atendimentos.length === 0 ? (
            <EstadoVazio>
              {busca ? 'Nada encontrado para esta busca.' : 'Nenhuma conversa registrada ainda.'}
            </EstadoVazio>
          ) : (
            <>
              <ul className="lista-simples" aria-label="Mensagens das redes">
                {c.mensagens.map((m) => (
                  <li key={m.id}>
                    <strong>{REDE[m.plataforma] ?? m.plataforma}</strong> · {m.contato}: {m.texto}
                    {m.estado === 'nova' ? ' · nova' : ''}
                    {m.plataforma === 'whatsapp' ? (
                      <>
                        {' '}
                        <Botao
                          variante="secundario"
                          onClick={() => setAberta({ contaId: m.contaId, contato: m.contato })}
                        >
                          Abrir conversa de {m.contato}
                        </Botao>
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
              <ul className="lista-simples" aria-label="Atendimentos encontrados">
                {c.atendimentos.map((a) => (
                  <li key={a.id}>
                    <strong>{a.cliente}</strong> · {a.canal} · {formatarData(a.data)}:{' '}
                    {a.observacoes}
                  </li>
                ))}
              </ul>
            </>
          )
        }
      </Carga>
      {aberta ? <ConversaWhatsapp contaId={aberta.contaId} contato={aberta.contato} /> : null}
    </Secao>
  );
}
