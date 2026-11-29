import { useState } from 'react';
import type { GrupoCompleto, PropostaCompleta } from '../../api/validadores';
import { Botao } from '../../componentes/Botao';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { FormularioEntrada } from '../informar/FormularioEntrada';
import { CORRECAO_POR_ACAO, formularioPorId, propostaAberta } from '../informar/formularios';
import { nomeDaAcao } from './rotulos';

/**
 * Correção e recálculo de uma proposta (03D). A correção NÃO edita a proposta nem dado interno:
 * ela envia ao servidor a entrada corrigida (formulário do tipo, com os mesmos contratos de
 * Informar). O servidor invalida as propostas ABERTAS do grupo (com a versão lida aqui), reprocessa
 * e gera uma nova revisão, que volta a aguardar uma NOVA decisão humana. O histórico é preservado
 * e nenhuma execução acontece sem aprovação. Só os tipos com semântica definida têm formulário;
 * os demais ficam bloqueados, com o motivo explicado.
 */
export function CorrecaoProposta({
  proposta,
  grupo,
  ocupado,
  aoCorrigir,
}: {
  proposta: PropostaCompleta;
  grupo: GrupoCompleto | null;
  ocupado: boolean;
  aoCorrigir: () => void;
}) {
  const { sessao } = useSessaoAtiva();
  const [aberto, setAberto] = useState(false);
  const [feito, setFeito] = useState(false);

  if (!pode(sessao, 'aprovacoes:decidir')) return null;
  if (!propostaAberta(proposta))
    return (
      <p className="nota">
        Esta proposta não está mais aberta: não há o que corrigir. Se algo estiver errado, registre
        uma nova entrada.
      </p>
    );
  if (grupo === null)
    return <p className="nota">Carregue as dependências da proposta para habilitar a correção.</p>;

  const abertas = grupo.propostas.filter(propostaAberta);
  const def = CORRECAO_POR_ACAO[proposta.tipoAcao];
  const formulario = def ? formularioPorId(def.formulario) : undefined;
  const todasSuportadas = abertas.every((p) => CORRECAO_POR_ACAO[p.tipoAcao] !== undefined);

  if (!def || !formulario || !todasSuportadas)
    return (
      <div>
        <Botao variante="secundario" disabled title="Correção por formulário indisponível">
          Corrigir e recalcular (indisponível)
        </Botao>
        <p className="nota">
          Ainda não há formulário de correção para &ldquo;{nomeDaAcao(proposta.tipoAcao)}&rdquo;
          {todasSuportadas ? '' : ' (o grupo tem outras propostas abertas sem formulário)'}: a regra
          de recálculo deste tipo não está definida. Nada é editado diretamente; rejeite com o
          motivo ou aguarde o formulário.
        </p>
      </div>
    );

  if (feito)
    return (
      <div className="estado estado-ok" role="status">
        <p>
          <strong>Correção enviada.</strong> O servidor invalida a versão aberta e gera uma nova
          revisão, que volta a aguardar a sua decisão. O histórico é preservado e nada é executado
          sem uma nova aprovação. Atualize a lista para ver a revisão.
        </p>
        <Botao
          variante="secundario"
          onClick={() => {
            setFeito(false);
            setAberto(false);
            aoCorrigir();
          }}
        >
          Atualizar a lista
        </Botao>
      </div>
    );

  if (!aberto)
    return (
      <div>
        <Botao variante="secundario" disabled={ocupado} onClick={() => setAberto(true)}>
          Corrigir e recalcular
        </Botao>
        <p className="nota">
          Abre o formulário do tipo, já preenchido com o que a proposta mostra. A correção gera uma
          nova revisão e exige nova decisão.
        </p>
      </div>
    );

  // Versões das propostas abertas do grupo: se alguma mudou, o servidor recusa (nada é invalidado).
  const versoes = Object.fromEntries(abertas.map((p) => [p.id, p.versao]));
  return (
    <div className="confirmacao" role="group" aria-label={`Corrigir ${formulario.titulo}`}>
      <h4>Corrigir: {formulario.titulo}</h4>
      <p className="nota">
        Os valores mostrados vêm da proposta. Mude só o que está errado; o servidor recalcula tudo o
        que depende deles.
      </p>
      <FormularioEntrada
        formulario={formulario}
        inicial={def.inicial(proposta)}
        travados={def.travados}
        destino={(conteudo, chave) => ({
          caminho: `/api/aprovacoes/grupos/${grupo.grupo.id}/correcao`,
          corpo: { conteudo, versoes, chave_idempotencia: chave },
        })}
        rotuloEnviar="Enviar correção"
        aoEnviado={() => setFeito(true)}
        aoRecarregar={aoCorrigir}
        aoCancelar={() => setAberto(false)}
      />
    </div>
  );
}
