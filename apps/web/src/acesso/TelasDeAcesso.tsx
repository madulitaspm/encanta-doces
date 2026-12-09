import { useState } from 'react';
import { Botao } from '../componentes/Botao';
import { Campo } from '../componentes/Campo';
import { navegar, useCaminho } from '../app/roteador';
import { useControleSessao } from '../sessao/SessaoProvider';
import {
  ativarPrimeiroAcesso,
  cadastrarAparelho,
  definirSenhaPrimeiroAcesso,
  entrarComPasskey,
  entrarComSenha,
  gerarCodigoDeAtivacao,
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
export function TelaEntrar({ aoAtivar }: { aoAtivar?: (convite: string) => void }) {
  const { tentarDeNovo } = useControleSessao();
  const [ocupado, setOcupado] = useState(false);
  const [motivo, setMotivo] = useState<MotivoAcesso | null>(null);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');

  async function entrar() {
    setOcupado(true);
    setMotivo(null);
    const r = await entrarComPasskey();
    setOcupado(false);
    if (r.ok) tentarDeNovo();
    else setMotivo(r.motivo);
  }

  async function entrarSenha(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setMotivo(null);
    const r = await entrarComSenha(email.trim(), senha);
    setOcupado(false);
    setSenha('');
    if (r.ok) tentarDeNovo();
    else setMotivo(r.motivo);
  }

  return (
    <>
      <Cabecalho />
      <form onSubmit={entrarSenha} className="entrar-senha">
        <Campo
          rotulo="E-mail"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Campo
          rotulo="Senha"
          type="password"
          autoComplete="current-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
        <Botao
          type="submit"
          disabled={ocupado || !email.includes('@') || senha.length < 1}
          aria-busy={ocupado}
        >
          {ocupado ? 'Entrando…' : 'Entrar'}
        </Botao>
      </form>
      <p>
        Ou entre com a chave de acesso deste aparelho: basta tocar e confirmar com a digital, o
        rosto ou o PIN.
      </p>
      <Botao
        variante="secundario"
        onClick={entrar}
        disabled={ocupado || !suportaPasskey()}
        aria-busy={ocupado}
      >
        {ocupado ? 'Confirmando…' : 'Entrar com a chave de acesso'}
      </Botao>
      {motivo ? (
        <p role="alert">{MENSAGEM_ACESSO[motivo]}</p>
      ) : !suportaPasskey() ? (
        <p className="nota">{MENSAGEM_ACESSO['sem-suporte']}</p>
      ) : null}
      <p className="nota">
        Primeiro acesso neste aparelho? Abra o link de convite que você recebeu. Ele vale uma vez
        só.
      </p>
      {aoAtivar ? <PrimeiroAcesso aoAtivar={aoAtivar} /> : null}
    </>
  );
}

/** Primeiro acesso da proprietária: código de ativação (painel da Cloudflare) → convite comum → Passkey. */
function PrimeiroAcesso({ aoAtivar }: { aoAtivar: (convite: string) => void }) {
  const { tentarDeNovo } = useControleSessao();
  const [codigo, setCodigo] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [repete, setRepete] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [motivo, setMotivo] = useState<MotivoAcesso | null>(null);
  const [sugerido, setSugerido] = useState<string | null>(null);
  const [avisoSenha, setAvisoSenha] = useState<string | null>(null);

  async function ativar() {
    setOcupado(true);
    setMotivo(null);
    const r = await ativarPrimeiroAcesso(codigo);
    setOcupado(false);
    setCodigo('');
    if (r.ok) aoAtivar(r.convite);
    else setMotivo(r.motivo);
  }

  async function criarSenha() {
    if (senha !== repete) {
      setMotivo(null);
      setAvisoSenha('As duas senhas não são iguais.');
      return;
    }
    setAvisoSenha(null);
    setOcupado(true);
    setMotivo(null);
    const r = await definirSenhaPrimeiroAcesso(codigo, email.trim(), senha);
    setOcupado(false);
    setSenha('');
    setRepete('');
    if (r.ok) {
      setCodigo('');
      tentarDeNovo();
    } else setMotivo(r.motivo);
  }

  return (
    <details className="primeiro-acesso">
      <summary>Primeiro acesso da proprietária</summary>
      <p>
        Digite o código de ativação que você cadastrou no painel da Cloudflare. Ele só vale até a
        sua primeira senha ou chave de acesso ser criada.
      </p>
      <p>
        Ainda não tem um código?{' '}
        <Botao variante="secundario" onClick={() => setSugerido(gerarCodigoDeAtivacao())}>
          Gerar um código seguro
        </Botao>
      </p>
      {sugerido ? (
        <p role="note">
          Copie este código, cadastre-o no painel da Cloudflare (com a data limite) e guarde-o:{' '}
          <code>{sugerido}</code>. Ele não é enviado nem salvo por esta tela.
        </p>
      ) : null}
      <Campo
        rotulo="Código de ativação"
        type="password"
        autoComplete="off"
        value={codigo}
        onChange={(e) => setCodigo(e.target.value)}
      />
      <Campo
        rotulo="Seu e-mail"
        type="email"
        autoComplete="username"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Campo
        rotulo="Crie sua senha"
        ajuda="Pelo menos 12 caracteres. Uma frase longa funciona bem."
        type="password"
        autoComplete="new-password"
        value={senha}
        onChange={(e) => setSenha(e.target.value)}
      />
      <Campo
        rotulo="Repita a senha"
        type="password"
        autoComplete="new-password"
        value={repete}
        onChange={(e) => setRepete(e.target.value)}
      />
      <Botao
        onClick={criarSenha}
        disabled={ocupado || codigo.trim().length < 24 || !email.includes('@') || senha.length < 12}
        aria-busy={ocupado}
      >
        {ocupado ? 'Conferindo…' : 'Criar minha senha e entrar'}
      </Botao>
      <p className="nota">Prefere usar só uma chave de acesso (digital, rosto ou PIN)?</p>
      <Botao
        variante="secundario"
        onClick={ativar}
        disabled={ocupado || codigo.trim().length < 24}
        aria-busy={ocupado}
      >
        {ocupado ? 'Conferindo…' : 'Continuar com chave de acesso'}
      </Botao>
      {avisoSenha ? <p role="alert">{avisoSenha}</p> : null}
      {motivo ? <p role="alert">{MENSAGEM_ACESSO[motivo]}</p> : null}
    </details>
  );
}

/** Cadastro do aparelho a partir do link de convite (o convite vem no fragmento do endereço). */
export function TelaConvite({ conviteInicial }: { conviteInicial?: string }) {
  const { tentarDeNovo } = useControleSessao();
  const [convite] = useState<string | null>(() => conviteInicial ?? lerConviteDoEndereco());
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
  const [ativado, setAtivado] = useState<string | null>(null);
  if (ativado) return <TelaConvite conviteInicial={ativado} />;
  return caminho === '/convite' ? <TelaConvite /> : <TelaEntrar aoAtivar={setAtivado} />;
}
