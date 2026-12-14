import { useEffect, useState } from 'react';
import { Botao } from '../componentes/Botao';
import { Campo } from '../componentes/Campo';
import { lerOpcoesDeAcesso } from '../api/cliente';
import { navegar, useCaminho } from '../app/roteador';
import { useControleSessao } from '../sessao/SessaoProvider';
import {
  ativarPrimeiroAcesso,
  cadastrarAparelho,
  definirSenhaPrimeiroAcesso,
  entrarComSenha,
  gerarCodigoDeAtivacao,
  lerConviteDoEndereco,
  MENSAGEM_ACESSO,
  recuperarSenha,
  recuperarFundadora,
  pedirRedefinicao,
  redefinirSenha,
  cadastrarConta,
  suportaPasskey,
  type MotivoAcesso,
} from './passkey';

/** Cabeçalho comum: nome e slogan da marca. */
function Cabecalho() {
  return (
    <>
      <h1>Grimorium</h1>
      <p className="slogan">Todo grande império começa com um plano.</p>
    </>
  );
}

/** Entrada diária por e-mail e senha. A chave de acesso (Passkey) segue no sistema, mas fora desta tela. */
export function TelaEntrar({ aoAtivar }: { aoAtivar?: (convite: string) => void }) {
  const { tentarDeNovo } = useControleSessao();
  const [ocupado, setOcupado] = useState(false);
  const [motivo, setMotivo] = useState<MotivoAcesso | null>(null);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [manter, setManter] = useState(false);
  const [googleLigado, setGoogleLigado] = useState(false);
  const googleNegado = new URLSearchParams(window.location.search).get('google') === 'negado';

  useEffect(() => {
    let vivo = true;
    lerOpcoesDeAcesso().then((o) => {
      if (vivo && o.google) setGoogleLigado(true);
    });
    return () => {
      vivo = false;
    };
  }, []);

  async function entrarSenha(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setMotivo(null);
    const r = await entrarComSenha(email.trim(), senha, undefined, manter);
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
        <label className="manter-conectada">
          <input type="checkbox" checked={manter} onChange={(e) => setManter(e.target.checked)} />{' '}
          Manter conectada neste aparelho (30 dias)
        </label>
        <Botao
          type="submit"
          disabled={ocupado || !email.includes('@') || senha.length < 1}
          aria-busy={ocupado}
        >
          {ocupado ? 'Entrando…' : 'Entrar'}
        </Botao>
      </form>
      {googleLigado ? (
        <p>
          <a
            className="botao botao-secundario"
            href={`/api/acesso/google${manter ? '?manter=1' : ''}`}
          >
            Entrar com o Google
          </a>
        </p>
      ) : null}
      {googleNegado ? (
        <p role="alert">
          Não foi possível entrar com essa conta Google. Ela precisa ter o mesmo e-mail de uma conta
          já autorizada no Grimorium.
        </p>
      ) : null}
      {motivo ? <p role="alert">{MENSAGEM_ACESSO[motivo]}</p> : null}
      <p className="nota">
        Use um aparelho só seu para manter a conexão. Em computador compartilhado, deixe a opção
        desmarcada e use Sair ao terminar.
      </p>
      <CriarConta />
      <EsqueciSenha />
      {aoAtivar ? <PrimeiroAcesso aoAtivar={aoAtivar} /> : null}
    </>
  );
}

/** Cadastro aberto: e-mail e senha (6+ caracteres). A conta nova começa com a sua própria empresa, vazia. */
function CriarConta() {
  const { tentarDeNovo } = useControleSessao();
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [repete, setRepete] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [motivo, setMotivo] = useState<MotivoAcesso | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    if (senha !== repete) return setAviso('As duas senhas não são iguais.');
    setAviso(null);
    setOcupado(true);
    setMotivo(null);
    const r = await cadastrarConta(nome.trim(), email.trim(), senha);
    setOcupado(false);
    setSenha('');
    setRepete('');
    if (r.ok) tentarDeNovo();
    else setMotivo(r.motivo);
  }

  return (
    <details className="criar-conta">
      <summary>Criar uma conta</summary>
      <form onSubmit={criar}>
        <p>
          Passo 1 de 2. Sua conta começa com uma empresa nova e vazia. Ela não enxerga os dados de
          nenhuma outra conta.
        </p>
        <Campo
          rotulo="Seu nome completo"
          autoComplete="name"
          value={nome}
          maxLength={120}
          onChange={(e) => setNome(e.target.value)}
        />
        <Campo
          rotulo="E-mail da nova conta"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Campo
          rotulo="Crie uma senha"
          ajuda="Pelo menos 6 caracteres. Quanto mais longa, mais segura."
          type="password"
          autoComplete="new-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
        <Campo
          rotulo="Repita a senha da nova conta"
          type="password"
          autoComplete="new-password"
          value={repete}
          onChange={(e) => setRepete(e.target.value)}
        />
        <Botao
          type="submit"
          disabled={ocupado || nome.trim().length < 3 || !email.includes('@') || senha.length < 6}
          aria-busy={ocupado}
        >
          {ocupado ? 'Criando…' : 'Criar conta e entrar'}
        </Botao>
        {aviso ? <p role="alert">{aviso}</p> : null}
        {motivo ? <p role="alert">{MENSAGEM_ACESSO[motivo]}</p> : null}
      </form>
    </details>
  );
}

/** "Esqueci minha senha": enquanto não há e-mail de recuperação, vale o código temporário do painel da Cloudflare. */
function EsqueciSenha() {
  const { tentarDeNovo } = useControleSessao();
  const [codigo, setCodigo] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [repete, setRepete] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [motivo, setMotivo] = useState<MotivoAcesso | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [fundadora, setFundadora] = useState(false);
  const [vincular, setVincular] = useState(false);
  const [desativar, setDesativar] = useState(false);
  const [pedido, setPedido] = useState(false);

  async function pedir() {
    setOcupado(true);
    const r = await pedirRedefinicao(email.trim());
    setOcupado(false);
    if (r.ok) setPedido(true);
    else setMotivo(r.motivo);
  }

  async function redefinir(e: React.FormEvent) {
    e.preventDefault();
    if (senha !== repete) return setAviso('As duas senhas não são iguais.');
    setAviso(null);
    setOcupado(true);
    setMotivo(null);
    const limpo = codigo.replace(/[\s-]/g, '');
    // Código curto = emitido pela Fundadora; longo = segredo temporário da Cloudflare (recuperação da própria proprietária).
    const r = fundadora
      ? await recuperarFundadora({
          codigo,
          email: email.trim(),
          senha,
          vincular,
          desativarOutras: vincular && desativar,
        })
      : limpo.length < 24
        ? await redefinirSenha(limpo, email.trim(), senha)
        : await recuperarSenha(codigo, email.trim(), senha);
    setOcupado(false);
    setSenha('');
    setRepete('');
    if (r.ok) {
      setCodigo('');
      tentarDeNovo();
    } else setMotivo(r.motivo);
  }

  return (
    <details className="esqueci-senha">
      <summary>Esqueci minha senha</summary>
      <form onSubmit={redefinir}>
        <p>
          Peça à administração do Grimorium um <strong>código de redefinição</strong> (vale 30
          minutos e só pode ser usado uma vez), digite-o abaixo com o seu e-mail e escolha a nova
          senha.
        </p>
        <p>
          Ainda não pediu? Informe o e-mail abaixo e toque em{' '}
          <button
            type="button"
            className="link-botao"
            onClick={pedir}
            disabled={ocupado || !email.includes('@')}
          >
            Pedir redefinição à administração
          </button>
          . A administração confere que é você e entrega o código por outro canal.
        </p>
        {pedido ? (
          <p role="status">
            Pedido registrado. Se houver uma conta com esse e-mail, a administração verá o pedido.
          </p>
        ) : null}
        <details className="ajuda-tecnica">
          <summary>Sou a proprietária e não tenho esse código</summary>
          <p>
            A redefinição usa um código temporário que só você cria, no painel da Cloudflare
            (Workers e Pages, encanta-doces, Settings, Variables and Secrets). Crie os segredos{' '}
            <strong>CODIGO_PRIMEIRO_ACESSO</strong> (24 caracteres ou mais) e{' '}
            <strong>CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE</strong> (uma data até 7 dias à frente, como{' '}
            <strong>2026-12-17T23:59:00Z</strong>), clique em Deploy e volte aqui. Depois de entrar,
            apague os dois segredos.
          </p>
        </details>
        <details className="ajuda-tecnica">
          <summary>Sou a Fundadora e perdi o acesso</summary>
          <p>
            No painel da Cloudflare (Workers e Pages, encanta-doces, Settings, Variables and
            Secrets) crie o segredo <strong>CODIGO_FUNDADORA</strong> (24 caracteres ou mais) e,
            para ligar sua conta à empresa Encanta Doces já existente, o segredo{' '}
            <strong>ENCANTA_EMPRESA_ID</strong>. Clique em Deploy, marque a opção abaixo e use esse
            código no campo seguinte. Depois de entrar, apague o segredo.
          </p>
          <label>
            <input
              type="checkbox"
              checked={fundadora}
              onChange={(e) => setFundadora(e.target.checked)}
            />{' '}
            Estou usando o código secreto da Fundadora
          </label>
          {fundadora ? (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={vincular}
                  onChange={(e) => setVincular(e.target.checked)}
                />{' '}
                Vincular minha conta à empresa Encanta Doces existente
              </label>
              {vincular ? (
                <label>
                  <input
                    type="checkbox"
                    checked={desativar}
                    onChange={(e) => setDesativar(e.target.checked)}
                  />{' '}
                  Desativar (sem apagar) outras proprietárias dessa empresa
                </label>
              ) : null}
            </>
          ) : null}
        </details>
        <Campo
          rotulo="Código de redefinição ou código temporário"
          type="password"
          autoComplete="off"
          value={codigo}
          onChange={(e) => setCodigo(e.target.value)}
        />
        <Campo
          rotulo="E-mail da sua conta"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Campo
          rotulo="Nova senha"
          ajuda="Pelo menos 6 caracteres. Quanto mais longa, mais segura."
          type="password"
          autoComplete="new-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
        <Campo
          rotulo="Repita a nova senha"
          type="password"
          autoComplete="new-password"
          value={repete}
          onChange={(e) => setRepete(e.target.value)}
        />
        <Botao
          type="submit"
          disabled={
            ocupado ||
            codigo.replace(/[\s-]/g, '').length < 12 ||
            !email.includes('@') ||
            senha.length < 6
          }
          aria-busy={ocupado}
        >
          {ocupado ? 'Conferindo…' : 'Redefinir minha senha e entrar'}
        </Botao>
        {aviso ? <p role="alert">{aviso}</p> : null}
        {motivo ? <p role="alert">{MENSAGEM_ACESSO[motivo]}</p> : null}
      </form>
    </details>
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
        ajuda="Pelo menos 6 caracteres. Quanto mais longa, mais segura."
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
        disabled={ocupado || codigo.trim().length < 24 || !email.includes('@') || senha.length < 6}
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
