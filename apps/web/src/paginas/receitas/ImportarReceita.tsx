import { useRef, useState } from 'react';
import { ErroApi } from '../../api/erros';
import { validarConversaCriada, validarMensagemEnviada } from '../../api/validadores03e';
import { useAnexos } from '../../anexos/anexos';
import { Link } from '../../app/roteador';
import { AnexosCampo } from '../../componentes/AnexosCampo';
import { Botao } from '../../componentes/Botao';
import { Secao } from '../../componentes/Secao';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { novaChave } from '../conselho/Conselho';

const PEDIDO =
  'Importe a receita do documento anexado. Confira nome, ingredientes, quantidades e unidades, rendimento, modo de preparo, tempos, validade e armazenamento. Diga o que faltou ou ficou ambíguo e peça só isso. Veja se já existe receita ou ingrediente equivalente antes de propor. Não invente nada que o documento não traga.';

/**
 * Importação de receitas por documento (Livro de Encantamentos). Cria uma conversa com o Mestre das
 * Receitas, lê os arquivos UMA vez e pede a conferência. O cadastro só vira proposta na Central:
 * nada é salvo sem a aprovação da pessoa.
 */
export function ImportarReceita() {
  const { sessao, cliente } = useSessaoAtiva();
  const anexos = useAnexos(cliente);
  const [trabalhando, setTrabalhando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [conversa, setConversa] = useState<string | null>(null);
  const trava = useRef(false);
  const chave = useRef<string | null>(null);
  if (!pode(sessao, 'entradas:criar')) return null;

  const importar = async () => {
    if (trava.current) return;
    if (!anexos.itens.some((i) => i.estado === 'preparado' || i.estado === 'pronto'))
      return setAviso('Anexe pelo menos um documento com a receita.');
    trava.current = true;
    setTrabalhando(true);
    setAviso(null);
    try {
      const id =
        conversa ??
        (await cliente.enviar('/api/conversas', { sala: 'producao' }, validarConversaCriada)).id;
      setConversa(id);
      if (!(await anexos.enviar('livro', id))) {
        setAviso(
          'Algum documento não foi lido. Remova-o ou envie outro e tente de novo: nada foi pedido à Mestre das Receitas ainda.',
        );
        return;
      }
      chave.current ??= novaChave();
      await cliente.enviar(
        `/api/conversas/${id}/mensagens`,
        { texto: PEDIDO, chave_idempotencia: chave.current },
        validarMensagemEnviada,
      );
      chave.current = null;
      setAviso('Pedido enviado. Acompanhe a resposta na conversa com a Mestre das Receitas.');
    } catch (x) {
      const e = x instanceof ErroApi ? x : new ErroApi('rede');
      if (e.tipo !== 'cancelado')
        setAviso(
          e.tipo === 'nao-encontrado'
            ? 'A sala de Produção não está disponível para o seu perfil.'
            : 'Não foi possível concluir agora. Tente de novo; o mesmo envio não duplica.',
        );
    } finally {
      trava.current = false;
      setTrabalhando(false);
    }
  };

  return (
    <Secao titulo="Importar receita de um documento">
      <p className="nota">
        Anexe a receita (PDF, TXT ou CSV). A Mestre das Receitas lê o texto, aponta o que falta e,
        se você confirmar, propõe o cadastro na Central de Aprovações. Nada é salvo sem a sua
        aprovação.
      </p>
      <AnexosCampo
        itens={anexos.itens}
        desabilitado={trabalhando}
        aoEscolher={anexos.escolher}
        aoRemover={(c) => void anexos.remover(c)}
      />
      <div className="linha-botoes">
        <Botao disabled={trabalhando} onClick={() => void importar()}>
          {trabalhando ? 'Lendo o documento…' : 'Pedir a importação'}
        </Botao>
        {conversa ? <Link para="/conselho/producao">Abrir a conversa</Link> : null}
      </div>
      {aviso ? (
        <p className="nota" role="status">
          {aviso}
        </p>
      ) : null}
    </Secao>
  );
}
