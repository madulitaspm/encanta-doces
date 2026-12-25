import { useEffect, useState } from 'react';
import { Botao } from '../componentes/Botao';
import { Campo } from '../componentes/Campo';
import { lerOpcoesDeAcesso } from '../api/cliente';
import { navegar, useCaminho } from '../app/roteador';
import { useControleSessao } from '../sessao/SessaoProvider';
import {
  cadastrarAparelho,
  entrarComSenha,
  lerConviteDoEndereco,
  MENSAGEM_ACESSO,
  recuperarFundadora,
  pedirRedefinicao,
  redefinirSenha,
  cadastrarConta,
  concluirCadastroPorLink,
  concluirPorAccess,
  entrarPorAccess,
  definirNovaSenhaPorLink,
  pedirLinkDeSenha,
  reenviarLinkDeCadastro,
  suportaPasskey,
  verificarLinkDeCadastro,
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

/** Modo Cloudflare Access: sem senha, código ou chave de acesso do Grimorium. A Cloudflare identifica; o servidor valida. */
function TelaEntrarAccess() {
  const { tentarDeNovo } = useControleSessao();
  const [fase, setFase] = useState<'entrando' | 'onboarding' | 'erro'>('entrando');
  const [motivo, setMotivo] = useState<MotivoAcesso | null>(null);
  const [email, setEmail] = useState('');
  const [nome, setNome] = useState('');
  const [empresa, setEmpresa] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function tentar() {
    setFase('entrando');
    setMotivo(null);
    const r = await entrarPorAccess();
    if (!r.ok) {
      setMotivo(r.motivo);
      setFase('erro');
    } else if (r.estado === 'onboarding') {
      setEmail(r.email ?? '');
      setFase('onboarding');
    } else tentarDeNovo();
  }
  useEffect(() => {
    void tentar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function concluir(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    const r = await concluirPorAccess(nome.trim(), empresa);
    setOcupado(false);
    if (r.ok) tentarDeNovo();
    else {
      setMotivo(r.motivo);
      setFase('erro');
    }
  }

  return (
    <>
      <Cabecalho />
      {fase === 'entrando' ? <p aria-busy="true">Confirmando sua identidade…</p> : null}
      {fase === 'onboarding' ? (
        <form onSubmit={concluir} className="entrar-senha">
          <p>Compra confirmada para {email}. Falta só dizer como te chamar.</p>
          <Campo rotulo="Seu nome" value={nome} onChange={(e) => setNome(e.target.value)} />
          <Campo
            rotulo="Nome da sua confeitaria (opcional)"
            value={empresa}
            onChange={(e) => setEmpresa(e.target.value)}
          />
          <Botao type="submit" disabled={ocupado || nome.trim().length < 2} aria-busy={ocupado}>
            {ocupado ? 'Criando…' : 'Criar meu Grimorium'}
          </Botao>
        </form>
      ) : null}
      {fase === 'erro' && motivo ? (
        <>
          <p role="alert">{MENSAGEM_ACESSO[motivo]}</p>
          <Botao type="button" variante="secundario" onClick={() => void tentar()}>
            Tentar de novo
          </Botao>
        </>
      ) : null}
    </>
  );
}

/** Escolhe a tela pelo que o servidor informa: Access (sem credenciais próprias) ou o fluxo antigo (rollback). */
export function TelaEntrar() {
  const [opcoes, setOpcoes] = useState<Awaited<ReturnType<typeof lerOpcoesDeAcesso>> | null>(null);
  useEffect(() => {
    let vivo = true;
    lerOpcoesDeAcesso().then((o) => {
      if (vivo) setOpcoes(o);
    });
    return () => {
      vivo = false;
    };
  }, []);
  if (!opcoes) return <p aria-busy="true">Carregando…</p>;
  return opcoes.access && !opcoes.acessoLegado ? (
    <TelaEntrarAccess />
  ) : (
    <TelaEntrarSenha opcoes={opcoes} />
  );
}

/** Entrada diária por e-mail e senha. A chave de acesso (Passkey) segue no sistema, mas fora desta tela. */
function TelaEntrarSenha({ opcoes }: { opcoes: Awaited<ReturnType<typeof lerOpcoesDeAcesso>> }) {
  const { tentarDeNovo } = useControleSessao();
  const [ocupado, setOcupado] = useState(false);
  const [motivo, setMotivo] = useState<MotivoAcesso | null>(null);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [manter, setManter] = useState(false);
  const googleLigado = opcoes.google;
  const exigeCompra = opcoes.exigeCompra;
  const googleNegado = new URLSearchParams(window.location.search).get('google') === 'negado';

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
      {exigeCompra ? <ComprouSemLink /> : <CriarConta />}
      <EsqueciSenha />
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

/** Recuperação EXCEPCIONAL (fora da jornada pública): só pelo endereço /recuperacao-excepcional, para a Fundadora quando o e-mail ainda não está configurado. Nada disto é exigido no login diário. */
function RecuperacaoExcepcional() {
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
      : await redefinirSenha(limpo, email.trim(), senha);
    setOcupado(false);
    setSenha('');
    setRepete('');
    if (r.ok) {
      setCodigo('');
      tentarDeNovo();
    } else setMotivo(r.motivo);
  }

  return (
    <details className="esqueci-senha" open>
      <summary>Recuperação excepcional</summary>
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

/** Quem comprou e ainda não tem o e-mail com o botão: reenvio do link, sempre com a mesma resposta. */
function ComprouSemLink() {
  const [email, setEmail] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [motivo, setMotivo] = useState<MotivoAcesso | null>(null);

  async function reenviar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setMotivo(null);
    const r = await reenviarLinkDeCadastro(email.trim());
    setOcupado(false);
    if (r.ok) setEnviado(true);
    else setMotivo(r.motivo);
  }

  return (
    <details className="criar-conta">
      <summary>Comprei o Grimorium</summary>
      <form onSubmit={reenviar}>
        <p>
          Depois que a Hotmart confirma a compra, enviamos ao e-mail da compra um botão para criar a
          sua conta. Não chegou? Confira o spam ou peça de novo abaixo.
        </p>
        <Campo
          rotulo="E-mail usado na compra"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Botao type="submit" disabled={ocupado || !email.includes('@')} aria-busy={ocupado}>
          {ocupado ? 'Enviando…' : 'Enviar o link de novo'}
        </Botao>
        {enviado ? (
          <p role="status">
            Se existir uma compra aprovada com esse e-mail, o link chega em instantes.
          </p>
        ) : null}
        {motivo ? <p role="alert">{MENSAGEM_ACESSO[motivo]}</p> : null}
      </form>
    </details>
  );
}

/** "Esqueci minha senha": só o e-mail; a resposta é sempre a mesma e o link de uso único vai à caixa de entrada. */
function EsqueciSenha() {
  const [email, setEmail] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [motivo, setMotivo] = useState<MotivoAcesso | null>(null);

  async function pedir(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setMotivo(null);
    const r = await pedirLinkDeSenha(email.trim());
    setOcupado(false);
    if (r.ok) setEnviado(true);
    else setMotivo(r.motivo);
  }

  return (
    <details className="esqueci-senha">
      <summary>Esqueci minha senha</summary>
      <form onSubmit={pedir}>
        <p>
          Informe o e-mail da sua conta. Se ele estiver cadastrado, enviamos um link seguro para
          você criar uma nova senha. O link vale uma vez só e por pouco tempo.
        </p>
        <Campo
          rotulo="E-mail da sua conta"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Botao type="submit" disabled={ocupado || !email.includes('@')} aria-busy={ocupado}>
          {ocupado ? 'Enviando…' : 'Enviar link para o meu e-mail'}
        </Botao>
        {enviado ? (
          <p role="status">
            Pedido recebido. Se houver uma conta com esse e-mail, o link chega em instantes. Confira
            também o spam.
          </p>
        ) : null}
        {motivo ? <p role="alert">{MENSAGEM_ACESSO[motivo]}</p> : null}
      </form>
    </details>
  );
}

/** Abre pelo botão do e-mail da compra (`/criar-conta#token`): senha, nome e empresa. */
export function TelaCriarConta({ tokenInicial }: { tokenInicial?: string }) {
  const { tentarDeNovo } = useControleSessao();
  const [token] = useState<string | null>(() => tokenInicial ?? lerConviteDoEndereco());
  const [emailDaCompra, setEmailDaCompra] = useState<string | null>(null);
  const [verificado, setVerificado] = useState(false);
  const [nome, setNome] = useState('');
  const [empresa, setEmpresa] = useState('');
  const [senha, setSenha] = useState('');
  const [repete, setRepete] = useState('');
  const [manter, setManter] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [motivo, setMotivo] = useState<MotivoAcesso | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    verificarLinkDeCadastro(token).then((r) => {
      if (!vivo) return;
      setVerificado(true);
      if (r.ok) setEmailDaCompra(r.email);
      else setMotivo(r.motivo);
    });
    return () => {
      vivo = false;
    };
  }, [token]);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    if (senha !== repete) return setAviso('As duas senhas não são iguais.');
    setAviso(null);
    setOcupado(true);
    setMotivo(null);
    const r = await concluirCadastroPorLink({ token, nome: nome.trim(), empresa, senha, manter });
    setOcupado(false);
    setSenha('');
    setRepete('');
    if (r.ok) {
      navegar('/');
      tentarDeNovo();
    } else setMotivo(r.motivo);
  }

  if (!token || (verificado && !emailDaCompra))
    return (
      <>
        <Cabecalho />
        <p role="alert">{MENSAGEM_ACESSO[motivo ?? 'link-invalido']}</p>
        <Botao variante="secundario" onClick={() => navegar('/')}>
          Ir para a entrada
        </Botao>
      </>
    );

  return (
    <>
      <Cabecalho />
      <form onSubmit={criar} className="entrar-senha">
        <p>
          Compra confirmada
          {emailDaCompra ? (
            <>
              {' '}
              para <strong>{emailDaCompra}</strong>
            </>
          ) : null}
          . Crie sua senha e conte o nome da sua confeitaria: o planner nasce pronto para você.
        </p>
        <Campo
          rotulo="Seu nome completo"
          autoComplete="name"
          value={nome}
          maxLength={120}
          onChange={(e) => setNome(e.target.value)}
        />
        <Campo
          rotulo="Nome da sua confeitaria"
          value={empresa}
          maxLength={80}
          onChange={(e) => setEmpresa(e.target.value)}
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
          rotulo="Repita a senha"
          type="password"
          autoComplete="new-password"
          value={repete}
          onChange={(e) => setRepete(e.target.value)}
        />
        <label className="manter-conectada">
          <input type="checkbox" checked={manter} onChange={(e) => setManter(e.target.checked)} />{' '}
          Manter conectada neste aparelho (30 dias)
        </label>
        <Botao
          type="submit"
          disabled={ocupado || !verificado || nome.trim().length < 3 || senha.length < 6}
          aria-busy={ocupado}
        >
          {ocupado ? 'Criando…' : 'Criar minha conta e entrar'}
        </Botao>
        {aviso ? <p role="alert">{aviso}</p> : null}
        {motivo ? <p role="alert">{MENSAGEM_ACESSO[motivo]}</p> : null}
      </form>
    </>
  );
}

/** Abre pelo botão do e-mail de recuperação (`/nova-senha#token`). */
export function TelaNovaSenha({ tokenInicial }: { tokenInicial?: string }) {
  const { tentarDeNovo } = useControleSessao();
  const [token] = useState<string | null>(() => tokenInicial ?? lerConviteDoEndereco());
  const [senha, setSenha] = useState('');
  const [repete, setRepete] = useState('');
  const [manter, setManter] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [motivo, setMotivo] = useState<MotivoAcesso | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    if (senha !== repete) return setAviso('As duas senhas não são iguais.');
    setAviso(null);
    setOcupado(true);
    setMotivo(null);
    const r = await definirNovaSenhaPorLink(token, senha, manter);
    setOcupado(false);
    setSenha('');
    setRepete('');
    if (r.ok) {
      navegar('/');
      tentarDeNovo();
    } else setMotivo(r.motivo);
  }

  if (!token)
    return (
      <>
        <Cabecalho />
        <p role="alert">{MENSAGEM_ACESSO['link-invalido']}</p>
        <Botao variante="secundario" onClick={() => navegar('/')}>
          Ir para a entrada
        </Botao>
      </>
    );

  return (
    <>
      <Cabecalho />
      <form onSubmit={salvar} className="entrar-senha">
        <p>Escolha a sua nova senha. Os outros aparelhos conectados serão desconectados.</p>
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
        <label className="manter-conectada">
          <input type="checkbox" checked={manter} onChange={(e) => setManter(e.target.checked)} />{' '}
          Manter conectada neste aparelho (30 dias)
        </label>
        <Botao type="submit" disabled={ocupado || senha.length < 6} aria-busy={ocupado}>
          {ocupado ? 'Salvando…' : 'Salvar nova senha e entrar'}
        </Botao>
        {aviso ? <p role="alert">{aviso}</p> : null}
        {motivo ? <p role="alert">{MENSAGEM_ACESSO[motivo]}</p> : null}
      </form>
    </>
  );
}

/** Recuperação excepcional da Fundadora (sem link na jornada pública). */
export function TelaRecuperacaoExcepcional() {
  return (
    <>
      <Cabecalho />
      <RecuperacaoExcepcional />
    </>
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
  if (caminho === '/convite') return <TelaConvite />;
  if (caminho === '/criar-conta') return <TelaCriarConta />;
  if (caminho === '/nova-senha') return <TelaNovaSenha />;
  if (caminho === '/recuperacao-excepcional') return <TelaRecuperacaoExcepcional />;
  return <TelaEntrar />;
}
