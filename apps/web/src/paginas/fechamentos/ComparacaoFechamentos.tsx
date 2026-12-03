import { useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import {
  validarComparacaoFechamentos,
  type FechamentoResumo,
  type LinhaComparacaoFechamento,
} from '../../api/validadoresConclusao';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao } from '../../componentes/Secao';
import { SemInformacao } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { formatarCentavos } from '../../formato/centavos';
import { formatarData } from '../minha-empresa/periodo';
import { rotuloPeriodicidade } from './Fechamentos';

const valor = (v: number | null, u: 'centavos' | 'quantidade') =>
  v === null ? <SemInformacao /> : u === 'centavos' ? formatarCentavos(v) : String(v);

const TEXTO_SENTIDO = {
  subiu: 'Subiu',
  caiu: 'Caiu',
  igual: 'Igual',
  sem_comparacao: 'Sem comparação',
} as const;

/**
 * D13/D14: compara dois fechamentos aprovados. Os números vêm do servidor (sem IA e sem recalcular
 * aqui); dado ausente aparece como "Não informado", nunca como zero.
 */
export function ComparacaoFechamentos({ lista }: { lista: FechamentoResumo[] }) {
  const [base, setBase] = useState('');
  const [atual, setAtual] = useState('');
  const pronto = base !== '' && atual !== '' && base !== atual;
  const { estado, recarregar } = useConsulta(
    pronto
      ? `/api/fechamentos-comparar?base=${encodeURIComponent(base)}&atual=${encodeURIComponent(atual)}`
      : null,
    validarComparacaoFechamentos,
  );
  const opcoes = lista.map((f) => (
    <option key={f.id} value={f.id}>
      {rotuloPeriodicidade(f.periodicidade)} {formatarData(f.inicio)} a {formatarData(f.fim)} (nº{' '}
      {f.numero})
    </option>
  ));
  return (
    <Secao titulo="Comparar dois fechamentos">
      <p className="nota">
        Escolha o fechamento de referência e o que quer comparar. Quem calcula é o sistema; ausência
        de dado nunca é tratada como zero.
      </p>
      <div className="grupo-filtros" role="group" aria-label="Escolha dos fechamentos">
        <label>
          Referência
          <select value={base} onChange={(e) => setBase(e.target.value)}>
            <option value="">Escolher…</option>
            {opcoes}
          </select>
        </label>
        <label>
          Comparar com
          <select value={atual} onChange={(e) => setAtual(e.target.value)}>
            <option value="">Escolher…</option>
            {opcoes}
          </select>
        </label>
      </div>
      {base !== '' && base === atual ? (
        <p className="nota">Escolha dois fechamentos diferentes.</p>
      ) : null}
      <Carga estado={estado} recarregar={recarregar} rotulo="Comparando fechamentos">
        {(c) => (
          <>
            <Tabela
              legenda="Comparação entre fechamentos"
              linhas={c.linhas}
              chave={(l: LinhaComparacaoFechamento) => l.chave}
              colunas={[
                { id: 'm', titulo: 'Indicador', celula: (l) => l.rotulo },
                { id: 'b', titulo: 'Referência', celula: (l) => valor(l.base, l.unidade) },
                { id: 'a', titulo: 'Comparado', celula: (l) => valor(l.atual, l.unidade) },
                { id: 'd', titulo: 'Diferença', celula: (l) => valor(l.diferenca, l.unidade) },
                {
                  id: 'p',
                  titulo: 'Variação',
                  celula: (l) =>
                    l.variacaoPercentual === null ? (
                      <SemInformacao />
                    ) : (
                      `${String(l.variacaoPercentual).replace('.', ',')}%`
                    ),
                },
                {
                  id: 's',
                  titulo: 'Sentido',
                  celula: (l) => (
                    <Etiqueta tom={l.sentido === 'sem_comparacao' ? 'atencao' : 'neutro'}>
                      {TEXTO_SENTIDO[l.sentido]}
                    </Etiqueta>
                  ),
                },
              ]}
            />
            {c.observacoes.length > 0 ? (
              <ul className="lista-simples" aria-label="Observações da comparação">
                {c.observacoes.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </Carga>
    </Secao>
  );
}
