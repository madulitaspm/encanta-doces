import { useMemo } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { CartaoIndicador } from '../../componentes/CartaoIndicador';
import { ResumoDaTela } from '../../componentes/ResumoDaTela';
import {
  criarValidadorReceita,
  validarReceitas,
  type VersaoReceita,
} from '../../api/validadores03c';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao, Campos } from '../../componentes/Secao';
import { EstadoVazio, SemInformacao } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { formatarCentavos } from '../../formato/centavos';
import { formatarMilesimos, unidadeDaDimensao } from '../../formato/quantidade';
import { vePrecoDeVenda } from '../../seguranca';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { PortaoProtecao } from '../comum/PortaoProtecao';
import { rotuloFicha, rotuloQualidade } from '../comum/rotulos03c';
import { Voltar } from '../comum/Voltar';
import { AtalhosDeRegistro } from '../comum/AtalhosDeRegistro';
import { ImportarReceita } from './ImportarReceita';

/** Lista de receitas (03C). Os campos da lista não são protegidos; o preço só existe no detalhe. */
export function Receitas({ embutida }: { embutida?: string } = {}) {
  const { estado, recarregar } = useConsulta('/api/memoria/receitas', validarReceitas);
  return (
    <>
      {embutida ? <h2>{embutida}</h2> : <h1>Receitas</h1>}
      <ResumoDaTela rotulo="Resumo das receitas">
        <CartaoIndicador
          titulo="Receitas cadastradas"
          icone="livro"
          fonte="Receitas (/api/memoria/receitas)"
        >
          <p className="cartao-valor">
            {estado.tipo === 'ok'
              ? `${estado.dados.length}${estado.dados.length >= 200 ? '+' : ''}`
              : '—'}
          </p>
          <p className="nota">Fichas técnicas com versão vigente.</p>
        </CartaoIndicador>
      </ResumoDaTela>
      <AtalhosDeRegistro rotulo="Registrar receitas" ids={['receita']} />
      {embutida ? <ImportarReceita /> : null}
      <p className="nota">
        Receitas, versões, itens, rendimento e fichas técnicas. Mudanças entram pela Central de
        aprovações.
      </p>
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando receitas">
        {(receitas) =>
          receitas.length === 0 ? (
            <EstadoVazio>Nenhuma receita cadastrada.</EstadoVazio>
          ) : (
            <Tabela
              legenda="Receitas"
              linhas={receitas}
              limiteDoServidor={200}
              chave={(r) => r.id}
              colunas={[
                {
                  id: 'n',
                  titulo: 'Receita',
                  celula: (r) => (
                    <Link className="link-alvo" para={`/receitas/${r.id}`}>
                      {r.nome}
                    </Link>
                  ),
                },
                { id: 'v', titulo: 'Versão vigente', numerica: true, celula: (r) => r.versao },
              ]}
            />
          )
        }
      </Carga>
    </>
  );
}

const qualidade = (q: string) =>
  q ? (
    <Etiqueta tom={q === 'confirmado' ? 'sucesso' : 'atencao'}>{rotuloQualidade(q)}</Etiqueta>
  ) : null;

function Versao({ v, vigente }: { v: VersaoReceita; vigente: boolean }) {
  return (
    <article className="cartao" aria-label={`Versão ${v.numero}`}>
      <header className="cartao-topo">
        <h3>Versão {v.numero}</h3>
        {vigente ? <Etiqueta tom="sucesso">Vigente</Etiqueta> : <Etiqueta>{v.status}</Etiqueta>}
      </header>
      <Campos
        itens={[
          [
            'Rendimento',
            <>
              {v.rendimentoUnidades ?? <SemInformacao />} un {qualidade(v.qualidades.rendimento)}
            </>,
          ],
          [
            'Tempo',
            <>
              {v.tempoMinutos ?? <SemInformacao />} min {qualidade(v.qualidades.tempo)}
            </>,
          ],
          [
            'Perda (peso bruto)',
            <>
              {v.perdaPb ?? <SemInformacao />} {qualidade(v.qualidades.perda)}
            </>,
          ],
          [
            'Energia',
            <>
              {v.energiaCentavos === null ? <SemInformacao /> : formatarCentavos(v.energiaCentavos)}{' '}
              {qualidade(v.qualidades.energia)}
            </>,
          ],
        ]}
      />
      <h4>Itens</h4>
      <Tabela
        legenda={`Itens da versão ${v.numero}`}
        linhas={v.itens}
        chave={(i) => `${i.insumoId}-${i.ordem}`}
        colunas={[
          { id: 'n', titulo: 'Item', celula: (i) => i.insumoNome },
          { id: 't', titulo: 'Tipo', celula: (i) => i.insumoTipo },
          {
            id: 'q',
            titulo: 'Quantidade',
            numerica: true,
            celula: (i) => formatarMilesimos(i.quantidadeMilesimos, unidadeDaDimensao(i.dimensao)),
          },
        ]}
      />
      <h4>Preparo</h4>
      <p>{v.preparo ?? <SemInformacao />}</p>
      <h4>Ficha técnica (custo)</h4>
      {v.fichas.length === 0 ? (
        <p className="nota">Nenhuma ficha calculada.</p>
      ) : (
        v.fichas.map((f) => (
          <div key={f.id} className="ficha">
            <p>
              <Etiqueta tom={f.status === 'completa' ? 'sucesso' : 'atencao'}>
                {rotuloFicha(f.status)}
              </Etiqueta>{' '}
              {f.contemEstimativa ? <Etiqueta tom="atencao">Contém estimativa</Etiqueta> : null}
            </p>
            <Campos
              itens={[
                [
                  'Custo total',
                  f.totalCentavos === null ? (
                    <SemInformacao motivo="ficha incompleta" />
                  ) : (
                    formatarCentavos(f.totalCentavos)
                  ),
                ],
                [
                  'Custo unitário',
                  f.unitarioCentavos === null ? (
                    <SemInformacao motivo="ficha incompleta" />
                  ) : (
                    formatarCentavos(f.unitarioCentavos)
                  ),
                ],
              ]}
            />
            {f.faltantes.length > 0 ? (
              <>
                <p className="nota">O que falta para calcular:</p>
                <ul className="lista-simples">
                  {f.faltantes.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {f.premissas.length > 0 ? (
              <>
                <p className="nota">Premissas do servidor:</p>
                <ul className="lista-simples">
                  {f.premissas.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
        ))
      )}
    </article>
  );
}

function Conteudo({ id }: { id: string }) {
  const { sessao } = useSessaoAtiva();
  const validar = useMemo(() => criarValidadorReceita(sessao.perfil), [sessao.perfil]);
  const { estado, recarregar } = useConsulta(`/api/memoria/receitas/${id}`, validar);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando a receita">
      {(d) => (
        <>
          <h1>{d.receita.nome}</h1>
          <Secao titulo="Preço de venda vigente do produto">
            {vePrecoDeVenda(sessao.perfil) ? (
              <p className="cartao-valor">
                {d.precoVigenteCentavos === null ? (
                  <SemInformacao motivo="sem preço vigente" />
                ) : (
                  formatarCentavos(d.precoVigenteCentavos)
                )}
              </p>
            ) : (
              <p className="nota">O preço de venda não é mostrado a este perfil.</p>
            )}
          </Secao>
          <Secao titulo="Versões">
            {d.versoes.map((v) => (
              <Versao key={v.id} v={v} vigente={v.id === d.receita.versaoVigenteId} />
            ))}
          </Secao>
        </>
      )}
    </Carga>
  );
}

/** Detalhe da receita. Para Produção (sem preço), só abre em ambiente de dados fictícios (N2/D5 pendentes no servidor). */
export function ReceitaDetalhe({ id }: { id: string }) {
  const { sessao } = useSessaoAtiva();
  return (
    <>
      <Voltar para="/receitas" rotulo="Voltar às receitas" />
      <PortaoProtecao restrito={!vePrecoDeVenda(sessao.perfil)}>
        <Conteudo id={id} />
      </PortaoProtecao>
    </>
  );
}
