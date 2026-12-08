import { useConsulta } from '../../api/useConsulta';
import {
  validarMetricasSociais,
  validarPainelSocial,
  validarTendencias,
} from '../../api/validadoresConclusao';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';

const ESTADO: Record<string, string> = {
  agendada: 'Agendadas',
  publicada: 'Publicadas',
  incerta: 'Resultado incerto',
  requer_intervencao: 'Exigem sua intervenção',
  cancelada: 'Canceladas',
  falhou: 'Com falha',
  publicando: 'Publicando',
};
const SUGESTAO: Record<string, { texto: string; para: string; acao: string }> = {
  mensagem_sem_resposta: {
    texto: 'Mensagem de cliente sem resposta',
    para: '/atendimento',
    acao: 'Abrir a caixa de mensagens',
  },
  conteudo_sem_agenda: {
    texto: 'Conteúdo aprovado sem publicação agendada',
    para: '/informar?form=social_agendar',
    acao: 'Agendar publicação',
  },
  resultado_incerto: {
    texto: 'Publicação com resultado incerto',
    para: '/informar?form=social_resolver',
    acao: 'Resolver',
  },
  recompra_em_atraso: {
    texto: 'Cliente com recompra esperada em atraso',
    para: '/atendimento',
    acao: 'Ver clientes',
  },
};

/**
 * Painel das redes: publicações por estado, o que exige decisão, mensagens novas, tokens a renovar,
 * métricas (dado simulado fora dos totais) e as SUGESTÕES AUTOMÁTICAS geradas pelo Cron. Só leitura:
 * cada sugestão leva a um formulário/tela e a decisão continua na Central. Integrações externas
 * seguem desativadas (o aviso do servidor é exibido).
 */
export function RedesESugestoes() {
  const painel = useConsulta('/api/social/painel', validarPainelSocial);
  const metricas = useConsulta('/api/social/metricas', validarMetricasSociais);
  const tendencias = useConsulta('/api/social/tendencias', validarTendencias);
  return (
    <Secao titulo="Redes sociais e sugestões automáticas">
      <Carga
        estado={painel.estado}
        recarregar={painel.recarregar}
        rotulo="Carregando painel das redes"
      >
        {(p) => (
          <>
            <p className="nota">
              {p.aviso} Modo: {p.modo === 'simulado' ? 'simulado' : p.modo}.
            </p>
            <ul className="lista-simples" aria-label="Publicações por situação">
              {Object.entries(p.porEstado).map(([e, n]) => (
                <li key={e}>
                  {ESTADO[e] ?? e}: {n}
                </li>
              ))}
              {Object.keys(p.porEstado).length === 0 ? <li>Nenhuma publicação ainda.</li> : null}
            </ul>
            {p.exigemDecisao > 0 ? (
              <p role="status">
                {p.exigemDecisao} publicação(ões) exigem sua decisão. Veja a{' '}
                <Link para="/central">Central de aprovações</Link>.
              </p>
            ) : null}
            <p>Mensagens novas nas redes: {p.mensagensNovas}</p>
            {p.tokensARenovar.length > 0 ? (
              <p role="status">
                Contas com acesso perto de vencer: {p.tokensARenovar.map((t) => t.nome).join(', ')}.
              </p>
            ) : null}
            <h3>Sugestões automáticas</h3>
            {p.sugestoes.length === 0 ? (
              <EstadoVazio>Nenhuma sugestão aberta agora.</EstadoVazio>
            ) : (
              <ul className="lista-simples" aria-label="Sugestões automáticas">
                {p.sugestoes.map((s) => {
                  const d = SUGESTAO[s.tipo];
                  return (
                    <li key={`${s.tipo}-${s.itemId}`}>
                      {d?.texto ?? s.tipo} {d ? <Link para={d.para}>{d.acao}</Link> : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </Carga>
      <Carga estado={metricas.estado} recarregar={metricas.recarregar} rotulo="Carregando métricas">
        {(m) => (
          <p className="nota">
            Alcance real registrado: {m.totalRealAlcance ?? 'sem dado real'} ({m.registros}{' '}
            registro(s), {m.simulados} simulado(s) fora do total). {m.aviso}
          </p>
        )}
      </Carga>
      <Carga
        estado={tendencias.estado}
        recarregar={tendencias.recarregar}
        rotulo="Carregando tendências"
      >
        {(t) => <p className="nota">Tendências: {t.explicacao}</p>}
      </Carga>
    </Secao>
  );
}
