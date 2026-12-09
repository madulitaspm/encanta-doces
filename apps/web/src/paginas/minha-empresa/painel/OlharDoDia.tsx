import { Link } from '../../../app/roteador';
import { contagemDe, usePendencias } from '../../../app/Pendencias';
import { rotuloContagem } from '../../../formato/contagem';
import { arquivoDoAtivo, ativoPorId } from '../../../design/ativos';
import { useId } from 'react';
import { DetalheTecnico } from '../../../componentes/DetalheTecnico';

function Arte({ id }: { id: string }) {
  const ativo = ativoPorId(id);
  const arquivo = ativo ? arquivoDoAtivo(ativo) : null;
  return arquivo ? <img className="olhar-arte" src={arquivo} alt="" /> : null;
}

function CartaoOlhar({
  tom,
  titulo,
  arte,
  texto,
  acao,
}: {
  tom: 'rosa' | 'mel';
  titulo: string;
  arte: string;
  texto: string;
  acao: { para: string; rotulo: string } | null;
}) {
  const id = useId();
  return (
    <article className="olhar-cartao" aria-labelledby={id}>
      <h3 id={id} className={`olhar-titulo olhar-${tom}`}>
        {titulo}
      </h3>
      <div className="olhar-corpo">
        <Arte id={arte} />
        <p>{texto}</p>
      </div>
      {acao ? (
        <Link para={acao.para} className="botao botao-secundario">
          {acao.rotulo}
        </Link>
      ) : null}
    </article>
  );
}

/**
 * "Seu dia em um olhar" (protótipo aprovado): três atalhos para o que pede atenção. Só texto que a
 * própria tela sabe de verdade: a contagem de aprovações vem da mesma fonte do menu e da Central.
 */
export function OlharDoDia({ verAgenda, verAlertas }: { verAgenda: boolean; verAlertas: boolean }) {
  const { permitido, estado } = usePendencias();
  const pend = permitido ? contagemDe(estado) : null;
  const rotulo = pend ? rotuloContagem(pend.contagem) : null;
  const unico = pend?.contagem.tipo === 'exata' && pend.contagem.quantidade === 1;
  if (!verAgenda && !verAlertas && !permitido) return null;
  return (
    <section className="olhar" aria-labelledby="olhar-titulo">
      <h2 id="olhar-titulo" className="olhar-cabeca">
        <span aria-hidden="true">♡ </span>Seu dia em um olhar
      </h2>
      <div className="olhar-grade">
        {verAgenda ? (
          <CartaoOlhar
            tom="rosa"
            titulo="Agenda de hoje"
            arte="icone-calendario"
            texto="Veja os compromissos e prazos da semana logo abaixo."
            acao={{ para: '/planner', rotulo: 'Abrir o Planner' }}
          />
        ) : null}
        {verAlertas ? (
          <CartaoOlhar
            tom="mel"
            titulo="Atenção especial"
            arte="icone-prancheta"
            texto="Alertas de estoque, validade e vencimentos ficam nos detalhes desta página."
            acao={{ para: '/estoque', rotulo: 'Ver estoque' }}
          />
        ) : null}
        {permitido ? (
          <CartaoOlhar
            tom="rosa"
            titulo="Central de aprovações"
            arte="icone-carimbo"
            texto={
              rotulo === null
                ? 'Propostas que aguardam a sua decisão.'
                : `${rotulo} ${unico ? 'proposta aguardando você' : 'propostas aguardando você'}.`
            }
            acao={{ para: '/central', rotulo: 'Abrir a Central' }}
          />
        ) : null}
      </div>
      <DetalheTecnico>
        Fonte: aprovações pendentes (/api/aprovacoes); os demais cartões são atalhos para telas
        reais.
      </DetalheTecnico>
    </section>
  );
}
