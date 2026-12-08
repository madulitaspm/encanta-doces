import { useState } from 'react';
import { Botao } from '../../componentes/Botao';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Tabela } from '../../componentes/Tabela';
import { formatarData } from '../minha-empresa/periodo';
import { useConsulta } from '../../api/useConsulta';
import { validarCardapio } from '../../api/validadoresCompras';
import {
  validarConteudos,
  validarHistorico,
  validarMetas,
  validarConferenciaCampanhas,
  validarMetricas,
  CAMPOS_METRICA,
  type ConteudoItem,
} from '../../api/validadoresConclusao';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { AtalhosDeRegistro } from '../comum/AtalhosDeRegistro';
import { valorDaMeta } from '../metas/Metas';

export const STATUS: Readonly<Record<string, string>> = {
  ideia: 'Ideia',
  rascunho: 'Rascunho',
  revisao: 'Revisão',
  aprovado: 'Aprovado',
  programado: 'Programado (registro seu; o sistema não agenda)',
  publicado: 'Publicado (registrado à mão)',
  cancelado: 'Cancelado',
  // Estados anteriores: só aparecem no histórico de versões antigas.
  planejado: 'Planejado (versão antiga)',
  em_producao: 'Em produção (versão antiga)',
  aguardando_aprovacao: 'Aguardando aprovação (versão antiga)',
  publicado_manualmente: 'Publicado (versão antiga)',
};

function Historico({ id }: { id: string }) {
  const { estado, recarregar } = useConsulta(`/api/conteudos/${id}/historico`, validarHistorico);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando histórico">
      {(versoes) => (
        <ul className="lista-simples" aria-label="Histórico de versões">
          {versoes.map((v) => (
            <li key={v.versao}>
              Versão {v.versao}: {String(v.dados.titulo ?? '')} —{' '}
              {STATUS[String(v.dados.status ?? '')] ?? String(v.dados.status ?? '')}
            </li>
          ))}
        </ul>
      )}
    </Carga>
  );
}

/**
 * D09: progresso da meta apoiada por cada campanha, SÓ com o que já está registrado. O sistema não
 * atribui vendas a campanhas: o progresso é o da meta, não "resultado da campanha".
 */
function CampanhasEMetas({ campanhas }: { campanhas: ConteudoItem[] }) {
  const { estado, recarregar } = useConsulta('/api/metas', validarMetas);
  return (
    <Secao titulo="Campanhas e metas">
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando metas">
        {({ metas }) => (
          <ul className="lista-simples" aria-label="Campanhas e metas ligadas">
            {campanhas.map((c) => {
              const m = metas.find((x) => x.id === c.metaId);
              return (
                <li key={c.id}>
                  {c.titulo}:{' '}
                  {m
                    ? `meta "${m.nome}" — progresso ${valorDaMeta(m, m.progresso)} de ${valorDaMeta(m, m.alvo)} (progresso da meta, sem atribuir vendas à campanha)`
                    : c.metaId
                      ? 'progresso da meta vinculada indisponível'
                      : 'sem meta ligada'}
                </li>
              );
            })}
          </ul>
        )}
      </Carga>
    </Secao>
  );
}

/**
 * D09: conferência feita pelo servidor — o que falta ou não bate entre campanha, meta e resultados
 * informados. Não atribui vendas à campanha e não transforma "não informado" em zero.
 */
function ConferenciaDasCampanhas() {
  const { estado, recarregar } = useConsulta(
    '/api/campanhas/conferencia',
    validarConferenciaCampanhas,
  );
  return (
    <Secao titulo="Conferência das campanhas">
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando conferência">
        {(lista) =>
          lista.length === 0 ? (
            <EstadoVazio>Nenhuma campanha para conferir.</EstadoVazio>
          ) : (
            <ul className="lista-simples" aria-label="Conferência das campanhas">
              {lista.map((c) => (
                <li key={c.campanhaId}>
                  <strong>{c.titulo}</strong>
                  {' — '}
                  {c.registros} registro(s) de resultado
                  {c.conversoes === null
                    ? '; conversões não informadas'
                    : `; ${c.conversoes} conversão(ões) com evidência`}
                  {c.sinais.length === 0 ? (
                    <Etiqueta tom="sucesso">Tudo conferido</Etiqueta>
                  ) : (
                    <ul>
                      {c.sinais.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Carga>
    </Secao>
  );
}

function Calendario({ itens }: { itens: ConteudoItem[] }) {
  const [aberto, setAberto] = useState<string | null>(null);
  const { sessao } = useSessaoAtiva();
  const campanhas = itens.filter((c) => c.categoria === 'campanha');
  if (itens.length === 0)
    return (
      <EstadoVazio>
        Nada planejado ainda. Registre pelo <Link para="/informar">Informar</Link> ou peça ideias ao
        Criativo.
      </EstadoVazio>
    );
  return (
    <>
      <Tabela
        legenda="Calendário editorial e campanhas"
        chave={(c) => c.id}
        linhas={itens}
        colunas={[
          { id: 'data', titulo: 'Data prevista', celula: (c) => formatarData(c.dataPrevista) },
          {
            id: 'tipo',
            titulo: 'Tipo',
            celula: (c) => (c.categoria === 'campanha' ? 'Campanha' : 'Publicação'),
          },
          { id: 'titulo', titulo: 'Título', celula: (c) => c.titulo },
          {
            id: 'canal',
            titulo: 'Plataforma / formato',
            celula: (c) => `${c.plataforma} · ${c.formato}`,
          },
          { id: 'objetivo', titulo: 'Objetivo', celula: (c) => c.objetivo ?? 'Sem informação' },
          {
            id: 'vinculos',
            titulo: 'Vínculos',
            celula: (c) => (
              <>
                {[c.produtoId ? 'produto' : null, c.metaId ? 'meta' : null]
                  .filter(Boolean)
                  .join(' · ') || 'nenhum'}
                {c.estoqueProduto === 'sem_estoque' ? (
                  <Etiqueta tom="atencao">Produto sem estoque disponível</Etiqueta>
                ) : null}
              </>
            ),
          },
          {
            id: 'status',
            titulo: 'Situação',
            celula: (c) => (
              <Etiqueta tom={c.status === 'cancelado' ? 'neutro' : 'atencao'}>
                {STATUS[c.status] ?? c.status}
              </Etiqueta>
            ),
          },
          {
            id: 'hist',
            titulo: 'Histórico',
            celula: (c) => (
              <Botao variante="secundario" onClick={() => setAberto(aberto === c.id ? null : c.id)}>
                {aberto === c.id ? 'Fechar' : `Ver (v${c.versao})`}
              </Botao>
            ),
          },
        ]}
      />
      {aberto ? <Historico id={aberto} /> : null}
      {campanhas.length > 0 ? <ConferenciaDasCampanhas /> : null}
      {campanhas.some((c) => c.metaId) && pode(sessao, 'financeiro:ler') ? (
        <CampanhasEMetas campanhas={campanhas} />
      ) : null}
    </>
  );
}

const AGRUPAR: Readonly<Record<string, string>> = {
  conteudo: 'Por conteúdo',
  campanha: 'Por campanha',
  plataforma: 'Por plataforma',
  periodo: 'Por período',
};
const celulaMetrica = (v: number | null, n: number) =>
  v === null ? 'Não informado' : n > 1 ? `${v} (soma de ${n} registros)` : String(v);

/**
 * D04: resultados por conteúdo, campanha, plataforma e período. Só mostra o que foi informado e
 * aprovado: o que ficou em branco aparece como "Não informado" (nunca zero). Sem atribuição de vendas.
 */
function Resultados() {
  const [agrupar, setAgrupar] = useState('conteudo');
  const [plataforma, setPlataforma] = useState('');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const q = new URLSearchParams({ agrupar });
  if (plataforma.trim()) q.set('plataforma', plataforma.trim());
  if (de) q.set('de', de);
  if (ate) q.set('ate', ate);
  const { estado, recarregar } = useConsulta(
    `/api/metricas-conteudo?${q.toString()}`,
    validarMetricas,
  );
  return (
    <>
      <div className="grupo-filtros" role="group" aria-label="Filtros dos resultados">
        <label>
          Agrupar{' '}
          <select value={agrupar} onChange={(e) => setAgrupar(e.target.value)}>
            {Object.entries(AGRUPAR).map(([v, r]) => (
              <option key={v} value={v}>
                {r}
              </option>
            ))}
          </select>
        </label>{' '}
        <label>
          Plataforma <input value={plataforma} onChange={(e) => setPlataforma(e.target.value)} />
        </label>{' '}
        <label>
          De <input type="date" value={de} onChange={(e) => setDe(e.target.value)} />
        </label>{' '}
        <label>
          Até <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
        </label>
      </div>
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando resultados">
        {(p) =>
          p.quantidade === 0 ? (
            <EstadoVazio>
              Nenhuma métrica registrada neste filtro. Registre pelo{' '}
              <Link para="/informar">Informar</Link>, com os números que você leu na rede social.
            </EstadoVazio>
          ) : (
            <>
              <Tabela
                legenda="Resultados dos conteúdos e campanhas"
                chave={(g) => g.chave}
                linhas={p.grupos}
                colunas={[
                  { id: 'grupo', titulo: AGRUPAR[agrupar] ?? 'Grupo', celula: (g) => g.rotulo },
                  ...CAMPOS_METRICA.map(([k, r]) => ({
                    id: k,
                    titulo: r,
                    celula: (g: (typeof p.grupos)[number]) =>
                      celulaMetrica(g.total[k] ?? null, g.informadoEm[k] ?? 0),
                  })),
                ]}
              />
              <p className="nota">{p.aviso}</p>
            </>
          )
        }
      </Carga>
    </>
  );
}

function Agenda() {
  const { estado, recarregar } = useConsulta('/api/conteudos', validarConteudos);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando calendário">
      {(itens) => <Calendario itens={itens} />}
    </Carga>
  );
}

function Cardapio() {
  const { estado, recarregar } = useConsulta('/api/memoria/produtos', validarCardapio);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando cardápio">
      {(lista) =>
        lista.length === 0 ? (
          <EstadoVazio>
            Nenhum produto cadastrado ainda. Cadastre pelo <Link para="/informar">Informar</Link>.
          </EstadoVazio>
        ) : (
          <ul className="lista-simples" aria-label="Produtos do cardápio">
            {lista.map((p) => (
              <li key={p.id}>{p.nome}</li>
            ))}
          </ul>
        )
      }
    </Carga>
  );
}

/**
 * Conteúdo: ponto de partida para divulgação. Mostra os produtos que existem de fato; ideias,
 * legendas e campanhas são propostas do Criativo e só valem depois da decisão da proprietária.
 * O calendário editorial é um REGISTRO: nada é publicado em redes (publicação é manual).
 */
export function Conteudo() {
  const { sessao } = useSessaoAtiva();
  return (
    <>
      <h1>Conteúdo</h1>
      <p className="nota">
        Precisa de texto? Use o <Link para="/copy">Estúdio de copy</Link>.
      </p>
      <AtalhosDeRegistro rotulo="Registrar conteúdo" ids={['conteudo', 'metrica_conteudo']} />
      <p className="nota">
        Produtos para divulgar. Para ideias de posts, legendas e campanhas
        {pode(sessao, 'entradas:ler') ? (
          <>
            , converse com o <Link para="/conselho/conteudo">Criativo</Link>
          </>
        ) : null}
        : são sempre rascunhos e nada é publicado sem a sua aprovação. O sistema não publica em
        redes sociais: a situação "publicado" é registrada por você.
      </p>
      <p className="nota">
        Logotipos, fotos, artes e referências ficam na{' '}
        <Link para="/materiais">biblioteca de materiais</Link>.
      </p>
      <Secao titulo="Calendário editorial e campanhas">
        <Agenda />
      </Secao>
      <Secao titulo="Resultados (métricas informadas por você)">
        <Resultados />
      </Secao>
      {pode(sessao, 'cardapio:ler') ? (
        <Secao titulo="Cardápio">
          <Cardapio />
        </Secao>
      ) : (
        <EstadoVazio>O cardápio não está disponível para o seu perfil.</EstadoVazio>
      )}
    </>
  );
}
