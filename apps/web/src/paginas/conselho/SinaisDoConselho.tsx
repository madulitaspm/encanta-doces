import { useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { inteiro, lista, obj, texto } from '../../api/validadores';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { EstadoVazio } from '../../componentes/estados';
import { nomeDoGuardiao } from '../central/rotulos';

const destinos: Record<string, { rotulo: string; rota: string }> = {
  aumentos_de_custo: {
    rotulo: 'Insumos com aumento de custo acima do limite',
    rota: '/precificacao',
  },
  prazos_financeiros: { rotulo: 'Alertas de vencimento financeiro', rota: '/financeiro' },
  estoque: { rotulo: 'Alertas de estoque e validade', rota: '/estoque' },
  atendimentos: { rotulo: 'Atendimentos abertos', rota: '/atendimento' },
  referencias_de_recompra: { rotulo: 'Históricos para conferir recompra', rota: '/atendimento' },
  campanhas_proximas: {
    rotulo: 'Campanhas previstas para os próximos sete dias',
    rota: '/conteudo',
  },
  publicacoes_atrasadas: { rotulo: 'Publicações previstas em atraso', rota: '/conteudo' },
  metas_com_prazo_atingido: { rotulo: 'Metas no fim do prazo sem alvo atingido', rota: '/metas' },
  compromissos_atrasados: { rotulo: 'Compromissos atrasados', rota: '/planner' },
};

const validarSinais = (bruto: unknown) =>
  lista(obj(bruto).sinais).map((v) => {
    const x = obj(v);
    return { guardiao: texto(x.guardiao), tipo: texto(x.tipo), quantidade: inteiro(x.quantidade) };
  });

export function SinaisDoConselho() {
  const [aberto, setAberto] = useState(false);
  const { estado, recarregar } = useConsulta(aberto ? '/api/conselho/sinais' : null, validarSinais);
  return (
    <details className="verificavel" onToggle={(e) => setAberto(e.currentTarget.open)}>
      <summary>Sinais da empresa</summary>
      {aberto ? (
        <Carga estado={estado} recarregar={recarregar} rotulo="Carregando sinais da empresa">
          {(sinais) =>
            sinais.length === 0 ? (
              <EstadoVazio>Nenhum sinal disponível para sua conta.</EstadoVazio>
            ) : (
              <ul className="lista-simples">
                {sinais.map((s) => {
                  const d = destinos[s.tipo];
                  return d ? (
                    <li key={s.tipo}>
                      {nomeDoGuardiao(s.guardiao)} ·{' '}
                      <Link para={d.rota}>
                        {d.rotulo} ({s.quantidade})
                      </Link>
                    </li>
                  ) : null;
                })}
              </ul>
            )
          }
        </Carga>
      ) : null}
    </details>
  );
}
