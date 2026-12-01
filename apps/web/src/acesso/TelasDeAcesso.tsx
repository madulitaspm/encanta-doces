import { useState } from 'react';
import { Botao } from '../componentes/Botao';
import { Campo } from '../componentes/Campo';
import { navegar, useCaminho } from '../app/roteador';
import { useControleSessao } from '../sessao/SessaoProvider';
import {
  cadastrarAparelho,
  entrarComPasskey,
  lerConviteDoEndereco,
  MENSAGEM_ACESSO,
  suportaPasskey,
  type MotivoAcesso,
} from './passkey';

/** Cabeçalho comum: nome, slogan da marca e aviso honesto de que é ambiente de TESTES com dados fictícios. */
function Cabecalho() {
  return (
    <>
      <h1>Encanta Doces</h1>
      <p className="slogan">Doces que encantam</p>
      <p className="faixa-teste" role="note">
        Ambiente de testes · dados fictícios
      </p>
    </>
  );
}

/** Entrada diária: um toque na chave de acesso do aparelho (digital, rosto ou PIN). Sem senha. */
export function TelaEntrar() {
  const { tentarDeNovo } = useControleSessao();
  const [ocupado, setOcupado] = useState(false);
  const [motivo, setMotivo] = useState<MotivoAcesso | null>(null);

  async function entrar() {
    setOcupado(true);
    setMotivo(null);
    const r = await entrarComPasskey();
    setOcupado(false);
    if (r.ok) tentarDeNovo();
    else setMotivo(r.motivo);
  }

  return (
    <>
      <Cabecalho />
      <p>
        Entre com a chave de acesso deste aparelho: basta tocar e confirmar com a digital, o rosto
        ou o PIN.
      </p>
      <Botao onClick={entrar} disabled={ocupado || !suportaPasskey()} aria-busy={ocupado}>
        {ocupado ? 'Confirmando…' : 'Entrar com a chave de acesso'}
      </Botao>
      {!suportaPasskey() ? (
        <p role="alert">{MENSAGEM_ACESSO['sem-suporte']}</p>
      ) : motivo ? (
        <p role="alert">{MENSAGEM_ACESSO[motivo]}</p>
      ) : null}
      <p className="nota">
        Primeiro acesso neste aparelho? Abra o link de convite que você recebeu. Ele vale uma vez
        só.
      </p>
    </>
  );
}

/** Cadastro do aparelho a partir do link de convite (o convite vem no fragmento do endereço). */
export function TelaConvite() {
  const { tentarDeNovo } = useControleSessao();
  const [convite] = useState<string | null>(() => lerConviteDoEndereco());
  const [nome, setNome] = useState('Meu aparelho');
  const [ocupado, setOcupado] = useState(false);
  const [motivo, setMotivo] = useState<MotivoAcesso | null>(null);

  async function cadastrar() {
    if (!convite) return;
    setOcupado(true);
    setMotivo(null);
    const r = await cadastrarAparelho(convite, nome);
    setOcupado(false);
    if (r.ok) {
      navegar('/');
      tentarDeNovo();
    } else setMotivo(r.motivo);
  }

  if (!convite)
    return (
      <>
        <Cabecalho />
        <p role="alert">
          Este endereço precisa do link de convite completo. Abra de novo o link que você recebeu,
          sem cortar nada no final.
        </p>
        <Botao variante="secundario" onClick={() => navegar('/')}>
          Ir para a entrada
        </Botao>
      </>
    );

  return (
    <>
      <Cabecalho />
      <p>
        Você recebeu um convite para cadastrar este aparelho. Escolha um nome, toque no botão e
        confirme com a digital, o rosto ou o PIN deste aparelho.
      </p>
      <Campo
        rotulo="Nome deste aparelho"
        value={nome}
        maxLength={60}
        onChange={(e) => setNome(e.target.value)}
        ajuda="Por exemplo: Tablet da loja ou Celular da Maria."
      />
      <Botao onClick={cadastrar} disabled={ocupado || !suportaPasskey()} aria-busy={ocupado}>
        {ocupado ? 'Criando…' : 'Criar chave de acesso'}
      </Botao>
      {!suportaPasskey() ? (
        <p role="alert">{MENSAGEM_ACESSO['sem-suporte']}</p>
      ) : motivo ? (
        <p role="alert">{MENSAGEM_ACESSO[motivo]}</p>
      ) : null}
      <p className="nota">
        Este convite vale uma vez só e por poucos minutos. Se algo falhar, peça um convite novo.
      </p>
    </>
  );
}

/** O que a tela "sem sessão" mostra em produção: convite (se o endereço for /convite) ou entrada. */
export function AcessoSemSessao() {
  const caminho = useCaminho();
  return caminho === '/convite' ? <TelaConvite /> : <TelaEntrar />;
}
