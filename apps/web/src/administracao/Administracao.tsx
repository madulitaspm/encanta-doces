import { useState, type FormEvent } from 'react';
import { RAMOS } from '../empresa/ramos';
import { useConsulta } from '../api/useConsulta';
import {
  PRIORIDADES_CHAMADO,
  STATUS_CHAMADO,
  validarChamadoDetalhe,
  validarChamados,
  validarEmpresasAdmin,
  validarCodigoRedefinicao,
  validarMetricasAdmin,
  validarOk,
  validarComercialAdmin,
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
import { CORES_GRAFICO, GraficoDeBarras } from '../componentes/Grafico';
import { EstadoVazio } from '../componentes/estados';
import { ROTULO_STATUS, ROTULO_TIPO } from '../paginas/Suporte';
import { formatarInstante } from '../paginas/minha-empresa/periodo';
import { useSessaoAtiva } from '../sessao/SessaoProvider';
import { formatarCentavos } from '../formato/centavos';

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

/** Comercial (Hotmart): números REAIS por padrão; os registros de teste ficam separados e nunca se misturam. */
function Comercial() {
  const [teste, setTeste] = useState(false);
  const { estado, recarregar } = useConsulta(
    `/api/administracao/comercial${teste ? '?teste=1' : ''}`,
    validarComercialAdmin,
  );
  return (
    <>
      <p>
        <label>
          <input type="checkbox" checked={teste} onChange={(e) => setTeste(e.target.checked)} />{' '}
          Mostrar somente os registros de TESTE da Hotmart
        </label>
      </p>
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando o comercial">
        {(c) => (
          <>
            {c.teste ? (
              <p role="note">Você está vendo apenas registros de teste, sem cobrança real.</p>
            ) : null}
            <div className="grade-cartoes">
              <CartaoIndicador
                titulo="Clientes ativas"
                icone="selo"
                valor={String(c.clientesAtivas)}
                fonte="Com acesso liberado agora"
              />
              <CartaoIndicador
                titulo="Receita mensal recorrente"
                icone="moeda"
                valor={formatarCentavos(c.receitaMensalCentavos)}
                fonte="Soma das assinaturas em dia ou em atraso (carência)"
              />
              <CartaoIndicador
                titulo="Inadimplência"
                icone="balao"
                valor={String(c.inadimplentes)}
                fonte="Pagamento atrasado"
              />
              <CartaoIndicador
                titulo="Cancelamentos e reembolsos"
                icone="estrela"
                valor={`${c.cancelamentos} / ${c.reembolsos}`}
                fonte={`${c.contestacoes} contestação(ões)`}
              />
            </div>
            {c.clientes.length === 0 ? (
              <EstadoVazio>Nenhuma compra recebida da Hotmart ainda.</EstadoVazio>
            ) : (
              <Tabela
                legenda="Assinaturas e situação de acesso"
                linhas={c.clientes}
                chave={(x) => x.id}
                limiteDoServidor={100}
                colunas={[
                  { id: 'e', titulo: 'Cliente', celula: (x) => x.email },
                  { id: 's', titulo: 'Assinatura', celula: (x) => x.estado },
                  {
                    id: 'a',
                    titulo: 'Acesso',
                    celula: (x) => (
                      <Etiqueta tom={x.acesso === 'liberado' ? 'sucesso' : 'critico'}>
                        {x.acesso === 'liberado' ? 'Liberado' : 'Bloqueado'}
                      </Etiqueta>
                    ),
                  },
                  {
                    id: 'd',
                    titulo: 'Acesso até',
                    celula: (x) => (x.acessoAte ? formatarInstante(x.acessoAte) : '—'),
                  },
                  {
                    id: 'v',
                    titulo: 'Conta criada',
                    celula: (x) => (x.vinculada ? 'Sim' : 'Ainda não'),
                  },
                ]}
              />
            )}
            <h3>Histórico de eventos da Hotmart</h3>
            {c.eventos.length === 0 ? (
              <EstadoVazio>Nenhum evento recebido.</EstadoVazio>
            ) : (
              <Tabela
                legenda="Últimos eventos recebidos"
                linhas={c.eventos.map((e, i) => ({ ...e, i }))}
                chave={(e) => String(e.i)}
                limiteDoServidor={50}
                colunas={[
                  { id: 'q', titulo: 'Quando', celula: (e) => formatarInstante(e.recebidoEm) },
                  { id: 'n', titulo: 'Evento', celula: (e) => e.evento },
                  { id: 'r', titulo: 'Resultado', celula: (e) => e.resultado },
                  { id: 'm', titulo: 'Motivo', celula: (e) => e.motivo ?? '—' },
                ]}
              />
            )}
          </>
        )}
      </Carga>
    </>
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

const ROTULO_PERFIL: Record<string, string> = {
  proprietaria: 'Proprietária',
  producao: 'Produção',
  atendimento: 'Atendimento',
  marketing: 'Marketing',
};
const ROTULO_GUARDIAO: Record<string, string> = {
  precificacao: 'Alquimista',
  financeiro: 'Protetor do Tesouro',
  producao: 'Mestre das Receitas',
  atendimento: 'Mensageiro dos Encantos',
  conteudo: 'Feiticeiro do Conteúdo',
  vendas: 'Estrategista',
  planner: 'Sábio do Tempo e da Memória',
};
const ROTULO_RAMO = new Map<string, string>(RAMOS);
const diaCurto = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Crescimento e uso: contagens reais do servidor; nada é estimado nem inventado aqui. */
function Crescimento() {
  const { estado, recarregar } = useConsulta('/api/administracao/metricas', validarMetricasAdmin);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando as métricas">
      {(m) => (
        <div className="grade-cartoes">
          <GraficoDeBarras
            titulo="Novos cadastros por dia (30 dias)"
            dados={m.cadastros.map((c) => ({ nome: diaCurto(c.dia), novos: c.novos }))}
            series={[{ chave: 'novos', rotulo: 'Novos cadastros', cor: CORES_GRAFICO.verde }]}
          />
          <GraficoDeBarras
            titulo="Chamadas de IA por dia (14 dias, UTC)"
            dados={m.ia.map((i) => ({ nome: diaCurto(i.dia), chamadas: i.chamadas }))}
            series={[{ chave: 'chamadas', rotulo: 'Chamadas', cor: CORES_GRAFICO.amarelo }]}
          />
          <CartaoIndicador
            titulo="Cadastros concluídos"
            icone="usuario"
            valor={`${m.funil.concluidos} de ${m.funil.iniciados}`}
            fonte={
              m.funil.taxa === null
                ? 'Ainda sem cadastros novos'
                : `Taxa de conclusão ${m.funil.taxa}% · ${m.funil.pendentes} pendente(s)`
            }
          />
          {m.segmentos.length > 0 ? (
            <Tabela
              legenda="Empresas por segmento de atuação (cadastros concluídos)"
              chave={(r) => r.ramo}
              linhas={m.segmentos}
              colunas={[
                { id: 'r', titulo: 'Segmento', celula: (r) => ROTULO_RAMO.get(r.ramo) ?? r.ramo },
                { id: 'n', titulo: 'Empresas', numerica: true, celula: (r) => r.n },
              ]}
            />
          ) : null}
          <CartaoIndicador
            titulo="Reuniões da Tábula (7 dias)"
            icone="estrela"
            valor={String(m.tabulaRodadas)}
            fonte="Contagem de rodadas registradas"
          />
          <CartaoIndicador
            titulo="Chamados de suporte (30 dias)"
            icone="balao"
            valor={String(m.chamados30)}
            fonte="Contagem de chamados abertos no período"
          />
          <Tabela
            legenda="Guardiões — respostas nos últimos 7 dias (neurons são estimados, não medidos)"
            chave={([g]) => g}
            linhas={Object.entries(m.guardioes)}
            colunas={[
              { id: 'g', titulo: 'Guardião', celula: ([g]) => ROTULO_GUARDIAO[g] ?? g },
              { id: 'ok', titulo: 'Respondidas', numerica: true, celula: ([, v]) => v.respondidas },
              { id: 'f', titulo: 'Falhas', numerica: true, celula: ([, v]) => v.falhas },
              {
                id: 'i',
                titulo: 'Indisponíveis',
                numerica: true,
                celula: ([, v]) => v.indisponiveis,
              },
              {
                id: 'n',
                titulo: 'Neurons (estimados)',
                numerica: true,
                celula: ([, v]) => v.neurons,
              },
            ]}
          />
        </div>
      )}
    </Carga>
  );
}

/** Emite o código de redefinição de uma pessoa: aparece uma única vez; o servidor guarda só o hash. */
function CodigoDeRedefinicao({ id, nome }: { id: string; nome: string }) {
  const { cliente } = useSessaoAtiva();
  const [codigo, setCodigo] = useState<string | null>(null);
  const [erro, setErro] = useState(false);
  const [verificacao, setVerificacao] = useState('');
  async function emitir() {
    setErro(false);
    try {
      const r = await cliente.enviar(
        `/api/administracao/usuarios/${id}/codigo-redefinicao`,
        { verificacao },
        validarCodigoRedefinicao,
      );
      setCodigo(r.codigo);
    } catch {
      setErro(true);
    }
  }
  return (
    <span>
      <select
        aria-label={`Como você confirmou quem é a pessoa de ${nome}?`}
        value={verificacao}
        onChange={(ev) => setVerificacao(ev.target.value)}
      >
        <option value="">Como confirmou quem é?</option>
        <option value="pessoalmente">Pessoalmente</option>
        <option value="contato_conhecido">Por um contato que já conheço</option>
      </select>{' '}
      <Botao
        variante="secundario"
        disabled={verificacao === ''}
        onClick={() => void emitir()}
        aria-label={`Gerar código de redefinição de ${nome}`}
      >
        Gerar código
      </Botao>
      {codigo ? (
        <output aria-live="polite">
          {' '}
          <strong>{codigo}</strong> (30 min, uso único; anote agora)
        </output>
      ) : null}
      {erro ? <span role="alert"> Não foi possível gerar.</span> : null}
    </span>
  );
}

/** Pessoas cadastradas: sem e-mail (privacidade); só perfil, empresa e datas. */
function Usuarios() {
  const { estado, recarregar } = useConsulta('/api/administracao/metricas', validarMetricasAdmin);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando as pessoas">
      {(m) =>
        m.usuarios.length === 0 ? (
          <EstadoVazio>Nenhuma pessoa cadastrada ainda.</EstadoVazio>
        ) : (
          <Tabela
            legenda="Pessoas cadastradas (e-mail não é exibido)"
            chave={(u) => u.id}
            linhas={m.usuarios}
            limiteDoServidor={200}
            colunas={[
              { id: 'e', titulo: 'Empresa', celula: (u) => u.empresa },
              { id: 'p', titulo: 'Perfil', celula: (u) => ROTULO_PERFIL[u.perfil] ?? u.perfil },
              {
                id: 'o',
                titulo: 'Origem',
                celula: (u) => (u.autocadastro ? 'Cadastro próprio' : 'Convite'),
              },
              { id: 'a', titulo: 'Situação', celula: (u) => (u.ativo ? 'Ativa' : 'Inativa') },
              {
                id: 'r',
                titulo: 'Senha esquecida',
                celula: (u) =>
                  u.ativo && u.perfil !== 'fundadora' ? (
                    <>
                      {u.pedidoRedefinicaoEm !== null ? (
                        <strong>Pediu em {formatarInstante(u.pedidoRedefinicaoEm)}. </strong>
                      ) : null}
                      <CodigoDeRedefinicao id={u.id} nome={u.empresa} />
                    </>
                  ) : (
                    '—'
                  ),
              },
              { id: 'c', titulo: 'Cadastro', celula: (u) => formatarInstante(u.criadoEm) },
              {
                id: 'u',
                titulo: 'Último acesso',
                celula: (u) =>
                  u.ultimoAcessoEm === null ? 'Sem acesso' : formatarInstante(u.ultimoAcessoEm),
              },
            ]}
          />
        )
      }
    </Carga>
  );
}

/** Monitoramento: diz com franqueza o que o sistema ainda não mede. */
function Monitoramento() {
  const { estado, recarregar } = useConsulta('/api/administracao/metricas', validarMetricasAdmin);
  const ROTULO: Record<string, string> = {
    erros_da_aplicacao: 'Erros da aplicação',
    backups: 'Backups',
    saude_da_plataforma: 'Saúde da plataforma',
  };
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando o monitoramento">
      {(m) => (
        <div className="grade-cartoes">
          {Object.entries(m.indisponivel).map(([k, v]) => (
            <CartaoIndicador key={k} titulo={ROTULO[k] ?? k} valor="Indisponível" fonte={v} />
          ))}
        </div>
      )}
    </Carga>
  );
}

/** Administração do Grimorium (só a Fundadora; o servidor confere em cada rota). */
export function Administracao({ aoVoltar }: { aoVoltar: () => void }) {
  const [aba, setAba] = useState('visao');
  return (
    <main className="tela-neutra tela-administracao" id="conteudo">
      <h1>Administração — Grimorium</h1>
      <Subabas
        rotulo="Painéis da administração"
        ativa={aba}
        aoMudar={setAba}
        abas={[
          { id: 'visao', titulo: 'Visão geral', conteudo: <VisaoGeral /> },
          { id: 'empresas', titulo: 'Empresas e IA', conteudo: <Empresas /> },
          { id: 'comercial', titulo: 'Comercial', conteudo: <Comercial /> },
          { id: 'cresc', titulo: 'Crescimento e uso', conteudo: <Crescimento /> },
          { id: 'usuarios', titulo: 'Pessoas', conteudo: <Usuarios /> },
          { id: 'chamados', titulo: 'Suporte', conteudo: <Chamados /> },
          { id: 'monit', titulo: 'Monitoramento', conteudo: <Monitoramento /> },
        ]}
      />
      <Botao variante="secundario" onClick={aoVoltar}>
        Voltar à escolha
      </Botao>
    </main>
  );
}
