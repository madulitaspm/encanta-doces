import { DetalheTecnico } from '../../componentes/DetalheTecnico';
import { useConsulta } from '../../api/useConsulta';
import { useState } from 'react';
import { Botao } from '../../componentes/Botao';
import { validarHistorico, validarMetas, type MetaItem } from '../../api/validadoresConclusao';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { formatarCentavos, formatarPontosBase } from '../../formato/centavos';
import { formatarData } from '../minha-empresa/periodo';
import { AtalhosDeRegistro } from '../comum/AtalhosDeRegistro';

const CATEGORIA: Readonly<Record<string, string>> = {
  faturamento: 'Faturamento',
  vendas: 'Vendas',
  producao: 'Produção',
  personalizada: 'Personalizada',
};
const STATUS: Readonly<Record<string, string>> = {
  ativa: 'Em andamento',
  encerrada: 'Encerrada',
  cancelada: 'Cancelada',
};

/** Valor na unidade da meta (faturamento em reais; as demais em unidades). Só formata. */
export function valorDaMeta(m: Pick<MetaItem, 'categoria' | 'unidade'>, v: number): string {
  if (m.categoria === 'faturamento') return formatarCentavos(v);
  const unidade = m.categoria === 'personalizada' ? (m.unidade ?? '') : 'unidades';
  return `${v} ${unidade}`.trim();
}

function HistoricoMeta({ id }: { id: string }) {
  const { estado, recarregar } = useConsulta(`/api/metas/${id}/historico`, validarHistorico);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando histórico da meta">
      {(versoes) => (
        <ul className="lista-simples" aria-label="Histórico de versões da meta">
          {versoes.map((v) => (
            <li key={v.versao}>
              Versão {v.versao}: {String(v.dados.nome ?? '')} —{' '}
              {STATUS[String(v.dados.status ?? '')] ?? String(v.dados.status ?? '')}
            </li>
          ))}
        </ul>
      )}
    </Carga>
  );
}

function CartaoMeta({ m }: { m: MetaItem }) {
  const [historico, setHistorico] = useState(false);
  return (
    <li className="cartao">
      <header className="cartao-topo">
        <h3>{m.nome}</h3>
        <Etiqueta tom={m.conquista ? 'sucesso' : m.status === 'cancelada' ? 'neutro' : 'atencao'}>
          {m.conquista ? 'Meta atingida' : (STATUS[m.status] ?? m.status)}
        </Etiqueta>
      </header>
      <p className="nota">
        {CATEGORIA[m.categoria] ?? m.categoria} · de {formatarData(m.inicio)} a{' '}
        {formatarData(m.fim)}
      </p>
      <progress max={10000} value={m.progressoPb} aria-label={`Progresso de ${m.nome}`} />
      <p className="cartao-valor">
        {valorDaMeta(m, m.progresso)} de {valorDaMeta(m, m.alvo)} (
        {formatarPontosBase(m.progressoPb)})
      </p>
      <DetalheTecnico>
        Fonte: resultados já registrados (calculado pelo sistema, sem IA)
      </DetalheTecnico>
      <Botao variante="secundario" onClick={() => setHistorico((h) => !h)}>
        {historico ? 'Ocultar histórico' : 'Ver histórico de versões'}
      </Botao>
      {historico ? <HistoricoMeta id={m.id} /> : null}
    </li>
  );
}

/**
 * Metas e conquistas (só a proprietária). O progresso vem calculado do servidor a partir de
 * resultados efetivamente registrados; nada é inventado e uma conquista só aparece quando o
 * alvo foi de fato atingido. Criar ou alterar metas passa pela Central de Aprovações.
 */
export function Metas() {
  const { estado, recarregar } = useConsulta('/api/metas', validarMetas);
  return (
    <>
      <h1>Metas e conquistas</h1>
      <AtalhosDeRegistro rotulo="Registrar metas" ids={['meta', 'meta_registro']} />
      <p className="nota">
        Novas metas e progressos de metas personalizadas são registrados pelo{' '}
        <Link para="/informar">Informar</Link> e valem depois da sua aprovação. Ideias de metas:
        converse com o <Link para="/conselho/vendas">Estrategista</Link>.
      </p>
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando metas">
        {({ metas, conquistas }) =>
          metas.length === 0 ? (
            <EstadoVazio>Nenhuma meta cadastrada ainda.</EstadoVazio>
          ) : (
            <>
              <Secao titulo="Conquistas">
                {conquistas.length === 0 ? (
                  <EstadoVazio>Nenhuma meta atingida até agora.</EstadoVazio>
                ) : (
                  <ul className="lista-simples" aria-label="Conquistas">
                    {metas
                      .filter((m) => conquistas.includes(m.id))
                      .map((m) => (
                        <li key={m.id}>
                          {m.nome} — {valorDaMeta(m, m.alvo)}
                        </li>
                      ))}
                  </ul>
                )}
              </Secao>
              <Secao titulo="Acompanhamento">
                <ul className="lista-cartoes" aria-label="Metas">
                  {metas.map((m) => (
                    <CartaoMeta key={m.id} m={m} />
                  ))}
                </ul>
              </Secao>
            </>
          )
        }
      </Carga>
    </>
  );
}
