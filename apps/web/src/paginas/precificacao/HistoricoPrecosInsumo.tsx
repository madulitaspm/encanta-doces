import { useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { inteiro, inteiroOuNulo, lista, obj, texto, textoOuNulo } from '../../api/validadores';
import { validarInsumos } from '../../api/validadores03c';
import { Carga } from '../../componentes/Carga';
import { Secao } from '../../componentes/Secao';
import { Tabela } from '../../componentes/Tabela';
import { EstadoVazio, SemInformacao } from '../../componentes/estados';
import { formatarCentavos, formatarPontosBase } from '../../formato/centavos';
import { formatarMilesimos } from '../../formato/quantidade';
import { formatarData } from '../minha-empresa/periodo';

function validarHistorico(bruto: unknown) {
  return lista(obj(bruto).historico_precos).map((item) => {
    const linha = obj(item);
    return {
      id: texto(linha.id),
      fornecedorId: textoOuNulo(linha.fornecedor_id ?? null),
      fornecedor: textoOuNulo(linha.fornecedor_nome ?? linha.fornecedor_texto ?? null),
      data: texto(linha.data_referencia),
      quantidade: inteiro(linha.conteudo_milesimos),
      dimensao: texto(linha.dimensao),
      preco: inteiro(linha.preco_centavos),
      qualidade: texto(linha.qualidade),
      variacaoPb: inteiroOuNulo(linha.variacao_pb ?? null),
      unitarioMilicentavos: inteiroOuNulo(linha.preco_unitario_milicentavos ?? null),
    };
  });
}

/** Milésimos de centavo por unidade-base → "R$ 0,0125/g" (4 casas; sem ponto flutuante). */
function formatarUnitario(milicentavos: number, dimensao: string): string {
  const base = unidadeBase[dimensao] ?? '';
  const inteiros = Math.floor(milicentavos / 100000);
  const frac = String(milicentavos % 100000)
    .padStart(5, '0')
    .slice(0, 4);
  return `R$ ${inteiros.toLocaleString('pt-BR')},${frac}/${base}`;
}

const unidadeBase: Record<string, string> = { massa: 'g', volume: 'mL', unidade: 'un.' };

function PrecosDoInsumo({ insumo }: { insumo: string }) {
  const [fornecedor, setFornecedor] = useState('');
  const { estado, recarregar } = useConsulta(
    `/api/memoria/insumos/${encodeURIComponent(insumo)}`,
    validarHistorico,
  );
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando histórico de preços">
      {(historico) => {
        if (historico.length === 0) return <EstadoVazio>Nenhum preço registrado.</EstadoVazio>;
        const fornecedores = new Map<string, string>();
        for (const linha of historico) {
          if (linha.fornecedorId && linha.fornecedor)
            fornecedores.set(linha.fornecedorId, linha.fornecedor);
        }
        return (
          <>
            {fornecedores.size > 0 ? (
              <div className="grupo-filtros">
                <label htmlFor="precos-fornecedor">Fornecedor do histórico</label>
                <select
                  id="precos-fornecedor"
                  value={fornecedor}
                  onChange={(e) => setFornecedor(e.target.value)}
                >
                  <option value="">Todos os registros</option>
                  {[...fornecedores].map(([id, nome]) => (
                    <option key={id} value={id}>
                      {nome}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            {new Set(historico.map((p) => p.dimensao)).size > 1 ? (
              <p role="alert">
                Este insumo tem preços em unidades incompatíveis (massa, volume ou unidade): eles
                não são comparados entre si.
              </p>
            ) : null}
            <p className="nota">
              Este é o histórico de compras e preços registrados, não o custo atual da ficha. A
              variação compara o preço por quantidade entre compras confirmadas do mesmo fornecedor.
            </p>
            <Tabela
              legenda="Histórico de preços do insumo"
              linhas={historico.filter((p) => !fornecedor || p.fornecedorId === fornecedor)}
              chave={(p) => p.id}
              colunas={[
                { id: 'data', titulo: 'Data', celula: (p) => formatarData(p.data) },
                {
                  id: 'fornecedor',
                  titulo: 'Fornecedor',
                  celula: (p) =>
                    p.fornecedorId ? (
                      p.fornecedor
                    ) : p.fornecedor ? (
                      `${p.fornecedor} (referência manual)`
                    ) : (
                      <SemInformacao />
                    ),
                },
                {
                  id: 'quantidade',
                  titulo: 'Quantidade',
                  celula: (p) => formatarMilesimos(p.quantidade, unidadeBase[p.dimensao]),
                },
                {
                  id: 'preco',
                  titulo: 'Preço registrado',
                  numerica: true,
                  celula: (p) => formatarCentavos(p.preco),
                },
                {
                  id: 'unitario',
                  titulo: 'Preço por unidade-base',
                  numerica: true,
                  celula: (p) =>
                    p.unitarioMilicentavos === null ? (
                      <SemInformacao />
                    ) : (
                      formatarUnitario(p.unitarioMilicentavos, p.dimensao)
                    ),
                },
                {
                  id: 'qualidade',
                  titulo: 'Qualidade',
                  celula: (p) => (p.qualidade === 'confirmado' ? 'Confirmado' : 'Estimado'),
                },
                {
                  id: 'variacao',
                  titulo: 'Variação',
                  numerica: true,
                  celula: (p) =>
                    p.variacaoPb === null ? <SemInformacao /> : formatarPontosBase(p.variacaoPb),
                },
              ]}
            />
          </>
        );
      }}
    </Carga>
  );
}

export function HistoricoPrecosInsumo() {
  const [insumo, setInsumo] = useState('');
  const { estado, recarregar } = useConsulta('/api/memoria/insumos', validarInsumos);
  return (
    <Secao titulo="Histórico de preços por fornecedor">
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando insumos">
        {(insumos) =>
          insumos.length === 0 ? (
            <EstadoVazio>Nenhum insumo cadastrado.</EstadoVazio>
          ) : (
            <>
              <div className="grupo-filtros">
                <label htmlFor="precos-insumo">Insumo do histórico</label>
                <select
                  id="precos-insumo"
                  value={insumo}
                  onChange={(e) => setInsumo(e.target.value)}
                >
                  <option value="">Selecione…</option>
                  {insumos.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.nome}
                    </option>
                  ))}
                </select>
              </div>
              {insumo ? <PrecosDoInsumo key={insumo} insumo={insumo} /> : null}
            </>
          )
        }
      </Carga>
    </Secao>
  );
}
