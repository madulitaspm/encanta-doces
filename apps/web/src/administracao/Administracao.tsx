import { useState, type FormEvent } from 'react';
import { useConsulta } from '../api/useConsulta';
import {
  PRIORIDADES_CHAMADO,
  STATUS_CHAMADO,
  validarChamadoDetalhe,
  validarChamados,
  validarEmpresasAdmin,
  validarOk,
  validarResumoAdmin,
  type ChamadoResumo,
  type EmpresaAdmin,
} from '../api/validadoresSuporte';
import { Botao } from '../componentes/Botao';
import { CartaoIndicador } from '../componentes/CartaoIndicador';
import { Carga } from '../componentes/Carga';
import { Etiqueta } from '../componentes/Etiqueta';
import { Subabas } from '../componentes/Subabas';
import { Tabela } from '../componentes/Tabela';
import { EstadoVazio } from '../componentes/estados';
import { ROTULO_STATUS, ROTULO_TIPO } from '../paginas/Suporte';
import { formatarInstante } from '../paginas/minha-empresa/periodo';
import { useSessaoAtiva } from '../sessao/SessaoProvider';

/** Só contagens e consumo de IA: nenhum dado empresarial (pedidos, finanças, receitas) passa por aqui. */
function VisaoGeral() {
  const { estado, recarregar } = useConsulta('/api/administracao/resumo', validarResumoAdmin);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando o resumo">
      {(r) => (
        <div className="grade-cartoes">
          <CartaoIndicador
            titulo="Empresas"
            icone="casa"
            valor={String(r.empresas)}
            fonte="Cadastros reais (sem empresas de teste)"
          />
          <CartaoIndicador
            titulo="Pessoas ativas"
            icone="selo"
            valor={String(r.usuariosAtivos)}
            fonte={`${r.usuariosInativos} inativa(s)`}
          />
          <CartaoIndicador
            titulo="Chamados abertos"
            icone="balao"
            valor={String(r.chamadosPorStatus['aberto'] ?? 0)}
            fonte={`${r.chamadosPorStatus['em_analise'] ?? 0} em análise`}
          />
          <CartaoIndicador
            titulo="IA hoje (UTC)"
            icone="estrela"
            valor={`${r.iaHoje.neuronsReservados} neurons`}
            fonte={`${r.iaHoje.chamadas} chamada(s) em ${r.diaUtc}; valor reservado, não medido pela Cloudflare`}
          />
        </div>
      )}
    </Carga>
  );
}

function CotaDaEmpresa({ e, aoSalvar }: { e: EmpresaAdmin; aoSalvar: () => void }) {
  const { cliente } = useSessaoAtiva();
  const [valor, setValor] = useState(e.cotaNeuronsDia === null ? '' : String(e.cotaNeuronsDia));
  const [erro, setErro] = useState(false);
  async function salvar(ev: FormEvent) {
    ev.preventDefault();
    setErro(false);
    try {
      await cliente.enviar(
        `/api/administracao/empresas/${e.id}/cota`,
        { limite_neurons_dia: Number.parseInt(valor, 10) },
        validarOk,
      );
      aoSalvar();
    } catch {
      setErro(true);
    }
  }
  return (
    <form onSubmit={(ev) => void salvar(ev)} aria-label={`Cota de IA de ${e.nome}`}>
      <input
        aria-label={`Neurons por dia de ${e.nome}`}
        inputMode="numeric"
        pattern="[0-9]{1,5}"
        required
        value={valor}
        onChange={(ev) => setValor(ev.target.value)}
      />{' '}
      <Botao type="submit" variante="secundario">
        Salvar
      </Botao>
      {erro ? (
        <span className="campo-erro" role="alert">
          {' '}
          Valor inválido (0 a 10000).
        </span>
      ) : null}
    </form>
  );
}

function Empresas() {
  const { estado, recarregar } = useConsulta('/api/administracao/empresas', validarEmpresasAdmin);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando as empresas">
      {(lista) =>
        lista.length === 0 ? (
          <EstadoVazio>Nenhuma empresa cadastrada ainda.</EstadoVazio>
        ) : (
          <Tabela
            legenda="Empresas cadastradas"
            linhas={lista}
            chave={(e) => e.id}
            limiteDoServidor={500}
            colunas={[
              { id: 'n', titulo: 'Empresa', celula: (e) => e.nome },
              { id: 't', titulo: 'Tema', celula: (e) => e.tema },
              { id: 'u', titulo: 'Pessoas', numerica: true, celula: (e) => e.usuariosAtivos },
              { id: 'c', titulo: 'Chamados', numerica: true, celula: (e) => e.chamadosAbertos },
              { id: 'i', titulo: 'IA hoje', numerica: true, celula: (e) => e.neuronsHoje },
              {
                id: 'q',
                titulo: 'Cota diária (neurons)',
                celula: (e) => <CotaDaEmpresa e={e} aoSalvar={recarregar} />,
              },
            ]}
          />
        )
      }
    </Carga>
  );
}

function Atendimento({ c, aoMudar }: { c: ChamadoResumo; aoMudar: () => void }) {
  const { cliente } = useSessaoAtiva();
  const { estado, recarregar } = useConsulta(
    `/api/administracao/chamados/${c.id}`,
    validarChamadoDetalhe,
  );
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState(false);
  const classificar = async (corpo: { status?: string; prioridade?: string }) => {
    try {
      await cliente.enviar(`/api/administracao/chamados/${c.id}/classificar`, corpo, validarOk);
      aoMudar();
    } catch {
      setErro(true);
    }
  };
  async function responder(e: FormEvent) {
    e.preventDefault();
    setErro(false);
    try {
      await cliente.enviar(`/api/administracao/chamados/${c.id}/responder`, { texto }, validarOk);
      setTexto('');
      recarregar();
      aoMudar();
    } catch {
      setErro(true);
    }
  }
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando o chamado">
      {(d) => (
        <div className="conversa-suporte">
          <p>{d.descricao}</p>
          <ul>
            {d.respostas.map((r) => (
              <li key={r.id}>
                <strong>{r.autoria === 'fundadora' ? 'Você (Fundadora)' : 'Usuária'}</strong>{' '}
                <small>{formatarInstante(r.criadoEm)}</small>
                <p>{r.texto}</p>
              </li>
            ))}
          </ul>
          <div className="campo">
            <label htmlFor={`st-${c.id}`}>Situação</label>
            <select
              id={`st-${c.id}`}
              value={d.status}
              onChange={(e) => void classificar({ status: e.target.value })}
            >
              {STATUS_CHAMADO.map((s) => (
                <option key={s} value={s}>
                  {ROTULO_STATUS[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="campo">
            <label htmlFor={`pr-${c.id}`}>Prioridade</label>
            <select
              id={`pr-${c.id}`}
              value={d.prioridade}
              onChange={(e) => void classificar({ prioridade: e.target.value })}
            >
              {PRIORIDADES_CHAMADO.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <form onSubmit={(e) => void responder(e)}>
            <div className="campo">
              <label htmlFor={`rs-${c.id}`}>Resposta</label>
              <textarea
                id={`rs-${c.id}`}
                maxLength={4000}
                required
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
              />
            </div>
            {erro ? (
              <p className="campo-erro" role="alert">
                Não foi possível concluir agora.
              </p>
            ) : null}
            <Botao type="submit">Responder</Botao>
          </form>
        </div>
      )}
    </Carga>
  );
}

function Chamados() {
  const { estado, recarregar } = useConsulta('/api/administracao/chamados', validarChamados);
  const [aberto, setAberto] = useState<string | null>(null);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando os chamados">
      {(lista) =>
        lista.length === 0 ? (
          <EstadoVazio>Nenhum chamado recebido.</EstadoVazio>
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
                <Etiqueta>{c.empresa ?? '—'}</Etiqueta> <Etiqueta>{ROTULO_TIPO[c.tipo]}</Etiqueta>{' '}
                <Etiqueta tom={c.prioridade === 'urgente' ? 'critico' : 'neutro'}>
                  {c.prioridade}
                </Etiqueta>{' '}
                <Etiqueta>{ROTULO_STATUS[c.status] ?? c.status}</Etiqueta>
                {aberto === c.id ? <Atendimento c={c} aoMudar={recarregar} /> : null}
              </li>
            ))}
          </ul>
        )
      }
    </Carga>
  );
}

/** Administração do Grimorium (só a Fundadora; o servidor confere em cada rota). */
export function Administracao({ aoVoltar }: { aoVoltar: () => void }) {
  const [aba, setAba] = useState('visao');
  return (
    <main className="tela-neutra" id="conteudo">
      <h1>Administração — Grimorium</h1>
      <Subabas
        rotulo="Painéis da administração"
        ativa={aba}
        aoMudar={setAba}
        abas={[
          { id: 'visao', titulo: 'Visão geral', conteudo: <VisaoGeral /> },
          { id: 'empresas', titulo: 'Empresas e IA', conteudo: <Empresas /> },
          { id: 'chamados', titulo: 'Suporte', conteudo: <Chamados /> },
        ]}
      />
      <Botao variante="secundario" onClick={aoVoltar}>
        Voltar à escolha
      </Botao>
    </main>
  );
}
