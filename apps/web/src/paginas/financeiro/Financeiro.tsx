import { useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import {
  validarContas,
  validarMovimentosFinanceiros,
  validarTitulos,
  type SaldoConta,
} from '../../api/validadores03c';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { EstadoVazio, SemInformacao } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { formatarCentavos } from '../../formato/centavos';
import { Abas } from '../comum/Abas';
import {
  idCurto,
  rotuloEstadoTitulo,
  rotuloNaturezaTitulo,
  rotuloTipoConta,
  rotuloTipoMovimento,
} from '../comum/rotulos03c';
import { formatarData } from '../minha-empresa/periodo';

/** Saldo: desconhecido NUNCA vira zero. */
export const SaldoTexto = ({ s }: { s: SaldoConta }) =>
  s.conhecido && s.saldoCentavos !== null ? (
    <>{formatarCentavos(s.saldoCentavos)}</>
  ) : (
    <SemInformacao motivo="sem saldo inicial" />
  );

const dinheiro = (v: number | null) => (v === null ? <SemInformacao /> : formatarCentavos(v));

function Contas() {
  const { estado, recarregar } = useConsulta('/api/financeiro/contas', validarContas);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando contas">
      {(contas) =>
        contas.length === 0 ? (
          <EstadoVazio>Nenhuma conta empresarial cadastrada.</EstadoVazio>
        ) : (
          <Tabela
            legenda="Contas empresariais"
            linhas={contas}
            chave={(c) => c.id}
            colunas={[
              {
                id: 'n',
                titulo: 'Conta',
                celula: (c) => (
                  <Link className="link-alvo" para={`/financeiro/conta/${c.id}`}>
                    {c.nome}
                  </Link>
                ),
              },
              { id: 't', titulo: 'Tipo', celula: (c) => rotuloTipoConta(c.tipo) },
              {
                id: 'a',
                titulo: 'Situação',
                celula: (c) => (
                  <Etiqueta tom={c.ativa ? 'sucesso' : 'neutro'}>
                    {c.ativa ? 'Ativa' : 'Inativa'}
                  </Etiqueta>
                ),
              },
              {
                id: 's',
                titulo: 'Saldo',
                numerica: true,
                celula: (c) => <SaldoTexto s={c.saldo} />,
              },
            ]}
          />
        )
      }
    </Carga>
  );
}

function Titulos() {
  const { estado, recarregar } = useConsulta('/api/financeiro/titulos', validarTitulos);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando títulos">
      {(titulos) =>
        titulos.length === 0 ? (
          <EstadoVazio>Nenhum título registrado.</EstadoVazio>
        ) : (
          <Tabela
            legenda="Títulos a receber e a pagar"
            linhas={titulos}
            limiteDoServidor={500}
            chave={(t) => t.id}
            colunas={[
              {
                id: 'd',
                titulo: 'Título',
                celula: (t) => (
                  <Link className="link-alvo" para={`/financeiro/titulo/${t.id}`}>
                    #{idCurto(t.id)} · {t.categoria ?? t.origemTipo}
                  </Link>
                ),
              },
              { id: 'n', titulo: 'Natureza', celula: (t) => rotuloNaturezaTitulo(t.natureza) },
              { id: 'c', titulo: 'Competência', celula: (t) => formatarData(t.competencia) },
              {
                id: 'e',
                titulo: 'Estado',
                celula: (t) => <Etiqueta>{rotuloEstadoTitulo(t.estado)}</Etiqueta>,
              },
              {
                id: 'v',
                titulo: 'Valor original',
                numerica: true,
                celula: (t) => formatarCentavos(t.valorOriginalCentavos),
              },
              {
                id: 'dv',
                titulo: 'Devido',
                numerica: true,
                celula: (t) => dinheiro(t.devidoCentavos),
              },
              {
                id: 'al',
                titulo: 'Pago/recebido',
                numerica: true,
                celula: (t) => dinheiro(t.alocadoCentavos),
              },
            ]}
          />
        )
      }
    </Carga>
  );
}

function Movimentos() {
  const { estado, recarregar } = useConsulta(
    '/api/financeiro/movimentos',
    validarMovimentosFinanceiros,
  );
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando movimentos">
      {(movs) =>
        movs.length === 0 ? (
          <EstadoVazio>Nenhum movimento registrado.</EstadoVazio>
        ) : (
          <Tabela
            legenda="Movimentos de caixa"
            linhas={movs}
            limiteDoServidor={500}
            chave={(m) => m.id}
            colunas={[
              { id: 'd', titulo: 'Data', celula: (m) => formatarData(m.dataCaixa) },
              { id: 't', titulo: 'Tipo', celula: (m) => rotuloTipoMovimento(m.tipo) },
              {
                id: 'c',
                titulo: 'Conta',
                celula: (m) => (
                  <Link className="link-alvo" para={`/financeiro/conta/${m.contaId}`}>
                    #{idCurto(m.contaId)}
                  </Link>
                ),
              },
              {
                id: 'v',
                titulo: 'Valor',
                numerica: true,
                celula: (m) => formatarCentavos(m.valorCentavos),
              },
              {
                id: 'x',
                titulo: 'Efeito no caixa',
                numerica: true,
                celula: (m) => formatarCentavos(m.deltaCentavos),
              },
              { id: 'ct', titulo: 'Contraparte', celula: (m) => m.contraparte ?? '—' },
            ]}
          />
        )
      }
    </Carga>
  );
}

type Aba = 'contas' | 'titulos' | 'movimentos';

/** Financeiro (03C), só para quem tem `financeiro:ler`. Somente leitura; escritas pela Central. */
export function Financeiro() {
  const [aba, setAba] = useState<Aba>('contas');
  return (
    <>
      <h1>Financeiro</h1>
      <p className="nota">
        Contas empresariais, títulos e movimentos de caixa. Somente leitura: lançamentos nascem pela
        Central de aprovações. Saldo desconhecido não é mostrado como zero.
      </p>
      <Abas
        rotulo="Áreas do financeiro"
        ativa={aba}
        aoMudar={setAba}
        abas={[
          { id: 'contas', titulo: 'Contas' },
          { id: 'titulos', titulo: 'Títulos' },
          { id: 'movimentos', titulo: 'Movimentos' },
        ]}
      />
      {aba === 'contas' ? <Contas /> : aba === 'titulos' ? <Titulos /> : <Movimentos />}
    </>
  );
}
