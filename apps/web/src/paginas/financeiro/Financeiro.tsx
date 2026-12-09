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
import { AtalhosDeRegistro } from '../comum/AtalhosDeRegistro';
import {
  idCurto,
  rotuloEstadoTitulo,
  rotuloNaturezaTitulo,
  rotuloTipoConta,
  rotuloTipoMovimento,
} from '../comum/rotulos03c';
import { formatarData, inicioDoMes, validarPeriodo } from '../minha-empresa/periodo';
import { dataNoFuso } from '../minha-empresa/periodo';
import { useAgora } from '../../app/relogio';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { validarRelatorioFinanceiro } from '../../api/validadoresConclusao';
import { Botao } from '../../componentes/Botao';
import { Campo } from '../../componentes/Campo';
import { CartaoIndicador } from '../../componentes/CartaoIndicador';
import { ResumoDaTela } from '../../componentes/ResumoDaTela';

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

function Relatorio() {
  const { sessao } = useSessaoAtiva();
  const agora = useAgora();
  const [hoje] = useState(() => dataNoFuso(agora(), sessao.fuso));
  const [inicio, setInicio] = useState(() => inicioDoMes(hoje));
  const [fim, setFim] = useState(hoje);
  const [aplicado, setAplicado] = useState({ de: inicioDoMes(hoje), ate: hoje });
  const erroPeriodo = validarPeriodo(inicio, fim);
  const { estado, recarregar } = useConsulta(
    `/api/financeiro/relatorio?de=${aplicado.de}&ate=${aplicado.ate}`,
    validarRelatorioFinanceiro,
  );
  return (
    <>
      <form
        className="periodo"
        onSubmit={(e) => {
          e.preventDefault();
          if (!erroPeriodo) setAplicado({ de: inicio, ate: fim });
        }}
      >
        <Campo rotulo="De" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
        <Campo rotulo="Até" type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
        <Botao variante="secundario" type="submit">
          Atualizar relatório
        </Botao>
      </form>
      {erroPeriodo ? <p role="alert">{erroPeriodo}</p> : null}
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando o relatório">
        {(r) => (
          <>
            <Tabela
              legenda="Resultado de caixa do período"
              linhas={[
                { id: 'e', nome: 'Entradas', valor: r.entradasCentavos },
                { id: 's', nome: 'Saídas', valor: r.saidasCentavos },
                { id: 'r', nome: 'Resultado do caixa', valor: r.resultadoCentavos },
              ]}
              chave={(l) => l.id}
              colunas={[
                { id: 'n', titulo: 'Item', celula: (l) => l.nome },
                {
                  id: 'v',
                  titulo: 'Valor',
                  numerica: true,
                  celula: (l) => formatarCentavos(l.valor),
                },
              ]}
            />
            <Tabela
              legenda="Movimentos por tipo"
              linhas={r.porTipo}
              chave={(l) => l.tipo}
              colunas={[
                { id: 't', titulo: 'Tipo', celula: (l) => rotuloTipoMovimento(l.tipo) },
                { id: 'q', titulo: 'Quantidade', numerica: true, celula: (l) => l.quantidade },
                {
                  id: 'v',
                  titulo: 'Efeito no caixa',
                  numerica: true,
                  celula: (l) => formatarCentavos(l.deltaCentavos),
                },
              ]}
            />
            <Tabela
              legenda="Títulos em aberto (hoje)"
              linhas={r.emAberto}
              chave={(l) => l.natureza}
              colunas={[
                { id: 'n', titulo: 'Natureza', celula: (l) => rotuloNaturezaTitulo(l.natureza) },
                { id: 'q', titulo: 'Títulos', numerica: true, celula: (l) => l.titulos },
                {
                  id: 'v',
                  titulo: 'Em aberto',
                  numerica: true,
                  celula: (l) => formatarCentavos(l.emAbertoCentavos),
                },
              ]}
            />
            <p className="nota">
              Calculado pelo servidor sobre registros aprovados. Transferências entre contas não
              entram como receita nem despesa.
            </p>
          </>
        )}
      </Carga>
    </>
  );
}

function ResumoFinanceiro() {
  const contas = useConsulta('/api/financeiro/contas', validarContas);
  const titulos = useConsulta('/api/financeiro/titulos', validarTitulos);
  const nContas =
    contas.estado.tipo === 'ok' ? contas.estado.dados.filter((c) => c.ativa).length : null;
  const nAbertos =
    titulos.estado.tipo === 'ok'
      ? titulos.estado.dados.filter((t) => t.estado === 'aberto').length
      : null;
  return (
    <ResumoDaTela rotulo="Resumo do financeiro">
      <CartaoIndicador titulo="Contas ativas" icone="moeda" fonte="Contas (/api/financeiro/contas)">
        <p className="cartao-valor">{nContas ?? <SemInformacao motivo="carregando" />}</p>
        <p className="nota">Contas empresariais em uso.</p>
      </CartaoIndicador>
      <CartaoIndicador
        titulo="Títulos em aberto"
        icone="caderno"
        fonte="Títulos (/api/financeiro/titulos)"
      >
        <p className="cartao-valor">{nAbertos ?? <SemInformacao motivo="carregando" />}</p>
        <p className="nota">
          A receber e a pagar ainda não quitados. Valores ficam na aba Títulos.
        </p>
      </CartaoIndicador>
    </ResumoDaTela>
  );
}

type Aba = 'contas' | 'titulos' | 'movimentos' | 'relatorio';

/** Financeiro (03C), só para quem tem `financeiro:ler`. Somente leitura; escritas pela Central. */
export function Financeiro() {
  const [aba, setAba] = useState<Aba>('contas');
  return (
    <>
      <h1>Financeiro</h1>
      <p className="nota">
        Contas empresariais, títulos e movimentos de caixa. Lançamentos entram pela Central de
        aprovações. Saldo desconhecido não é mostrado como zero.
      </p>
      <ResumoFinanceiro />
      <AtalhosDeRegistro
        rotulo="Registrar no financeiro"
        ids={['titulo', 'saldo_inicial', 'transferencia', 'conta_financeira']}
      />
      <Abas
        rotulo="Áreas do financeiro"
        ativa={aba}
        aoMudar={setAba}
        abas={[
          { id: 'contas', titulo: 'Contas' },
          { id: 'titulos', titulo: 'Títulos' },
          { id: 'movimentos', titulo: 'Movimentos' },
          { id: 'relatorio', titulo: 'Relatório' },
        ]}
      />
      {aba === 'contas' ? (
        <Contas />
      ) : aba === 'titulos' ? (
        <Titulos />
      ) : aba === 'movimentos' ? (
        <Movimentos />
      ) : (
        <Relatorio />
      )}
    </>
  );
}
