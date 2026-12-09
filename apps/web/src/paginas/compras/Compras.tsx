import { useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import {
  validarCompras,
  validarFornecedoresFicha,
  type FornecedorFicha,
} from '../../api/validadoresCompras';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { CartaoIndicador } from '../../componentes/CartaoIndicador';
import { ResumoDaTela } from '../../componentes/ResumoDaTela';
import { EstadoVazio } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { formatarCentavos } from '../../formato/centavos';
import { veTextoLivre } from '../../seguranca';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { Abas } from '../comum/Abas';
import { formatarData } from '../minha-empresa/periodo';
import { AtalhosDeRegistro } from '../comum/AtalhosDeRegistro';

type Aba = 'compras' | 'fornecedores';

function nomeDe(fornecedores: FornecedorFicha[], id: string): string {
  return fornecedores.find((f) => f.id === id)?.nome ?? 'Fornecedor não encontrado';
}

function ListaCompras() {
  const compras = useConsulta('/api/compras', validarCompras);
  const forn = useConsulta('/api/fornecedores', validarFornecedoresFicha);
  const nomes = forn.estado.tipo === 'ok' ? forn.estado.dados : [];
  return (
    <Carga estado={compras.estado} recarregar={compras.recarregar} rotulo="Carregando compras">
      {(lista) =>
        lista.length === 0 ? (
          <EstadoVazio>
            Nenhuma compra registrada. Use <Link para="/informar">Informar</Link> para lançar uma
            nota ou cotação.
          </EstadoVazio>
        ) : (
          <Tabela
            legenda="Compras registradas"
            linhas={lista}
            limiteDoServidor={200}
            chave={(c) => c.id}
            colunas={[
              { id: 'd', titulo: 'Data', celula: (c) => formatarData(c.dataCompra) },
              { id: 'f', titulo: 'Fornecedor', celula: (c) => nomeDe(nomes, c.fornecedorId) },
              {
                id: 'n',
                titulo: 'Nota',
                celula: (c) => (
                  <Link className="link-alvo" para={`/compras/detalhe/${c.id}`}>
                    {c.numero ?? 'Sem número'}
                  </Link>
                ),
              },
              {
                id: 't',
                titulo: 'Total',
                numerica: true,
                celula: (c) => formatarCentavos(c.totalCentavos),
              },
            ]}
          />
        )
      }
    </Carga>
  );
}

function ListaFornecedores({ comTexto }: { comTexto: boolean }) {
  const { estado, recarregar } = useConsulta('/api/fornecedores', validarFornecedoresFicha);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando fornecedores">
      {(lista) =>
        lista.length === 0 ? (
          <EstadoVazio>
            Nenhum fornecedor cadastrado. Cadastre um por <Link para="/informar">Informar</Link>;
            ele só passa a valer depois de aprovado na Central.
          </EstadoVazio>
        ) : (
          <Tabela
            legenda="Fornecedores"
            linhas={lista}
            limiteDoServidor={500}
            chave={(f) => f.id}
            colunas={[
              { id: 'n', titulo: 'Nome', celula: (f) => f.nome },
              ...(comTexto
                ? [
                    {
                      id: 'c',
                      titulo: 'Contato',
                      celula: (f: FornecedorFicha) => f.contato ?? '—',
                    },
                    {
                      id: 'o',
                      titulo: 'Condições',
                      celula: (f: FornecedorFicha) => f.condicoes ?? '—',
                    },
                  ]
                : []),
            ]}
          />
        )
      }
    </Carga>
  );
}

/** Faixa de indicadores: só contagens das listas que a própria tela já lê (limite de 200 do servidor). */
function ResumoCompras() {
  const compras = useConsulta('/api/compras', validarCompras);
  const forn = useConsulta('/api/fornecedores', validarFornecedoresFicha);
  const contagem = (e: { tipo: string; dados?: readonly unknown[] }) =>
    e.tipo === 'ok' && e.dados ? `${e.dados.length}${e.dados.length >= 200 ? '+' : ''}` : '—';
  return (
    <ResumoDaTela rotulo="Resumo de compras">
      <CartaoIndicador titulo="Compras registradas" icone="sacola" fonte="Compras (/api/compras)">
        <p className="cartao-valor">{contagem(compras.estado)}</p>
        <p className="nota">Notas de compra já lançadas e aprovadas.</p>
      </CartaoIndicador>
      <CartaoIndicador
        titulo="Fornecedores"
        icone="usuario"
        fonte="Fornecedores (/api/fornecedores)"
      >
        <p className="cartao-valor">{contagem(forn.estado)}</p>
        <p className="nota">Fornecedores cadastrados.</p>
      </CartaoIndicador>
    </ResumoDaTela>
  );
}

/** Compras e fornecedores (leitura). Lançar ou alterar passa por Informar → Central. */
export function Compras() {
  const { sessao } = useSessaoAtiva();
  const [aba, setAba] = useState<Aba>('compras');
  return (
    <>
      <h1>Compras</h1>
      <ResumoCompras />
      <AtalhosDeRegistro rotulo="Registrar em compras" ids={['compra', 'fornecedor']} />
      <p className="nota">
        Notas de compra e fornecedores já registrados. Para lançar uma compra ou cadastrar um
        fornecedor use <Link para="/informar">Informar</Link>; nada vale antes da aprovação na
        Central.
      </p>
      <Abas
        rotulo="Áreas de compras"
        ativa={aba}
        aoMudar={setAba}
        abas={[
          { id: 'compras', titulo: 'Compras' },
          { id: 'fornecedores', titulo: 'Fornecedores' },
        ]}
      />
      {aba === 'compras' ? (
        <ListaCompras />
      ) : (
        <ListaFornecedores comTexto={veTextoLivre(sessao.perfil)} />
      )}
    </>
  );
}
