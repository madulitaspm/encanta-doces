import { useState, type FormEvent } from 'react';
import { ErroApi } from '../api/erros';
import { Botao } from '../componentes/Botao';
import { Campo } from '../componentes/Campo';
import { useControleSessao, useSessaoAtiva } from '../sessao/SessaoProvider';
import { LIMITE_LOGO, RAMOS, lerComoBase64, mascararCnpj } from './ramos';

const aceitar = (b: unknown) => b;
const MENSAGENS: Record<string, string> = {
  CNPJ_INVALIDO:
    'Esse CNPJ não parece válido. Confira os números ou marque "Ainda não possuo CNPJ".',
  DESCREVA_O_RAMO: 'Conte em poucas palavras qual é o seu segmento.',
  DADOS_OBRIGATORIOS: 'Informe o nome fantasia e escolha pelo menos um ramo.',
  IMAGEM_INVALIDA: 'Use uma imagem PNG, JPEG ou WebP.',
  IMAGEM_GRANDE_DEMAIS: 'A imagem passa de 128 KB. Escolha uma menor.',
};

/**
 * Etapa 2 do cadastro: "Conhecendo sua empresa". Só aparece para a proprietária de uma empresa nova que
 * ainda não a concluiu (o servidor decide); nunca bloqueia quem já tinha empresa. Depois dela, a boas-vindas.
 */
export function CadastroEmpresa() {
  const { sessao, cliente } = useSessaoAtiva();
  const { tentarDeNovo } = useControleSessao();
  const [nome, setNome] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [semCnpj, setSemCnpj] = useState(false);
  const [ramos, setRamos] = useState<string[]>([]);
  const [outro, setOutro] = useState('');
  const [logo, setLogo] = useState<File | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [pronto, setPronto] = useState<string | null>(null);

  const alternar = (id: string) =>
    setRamos((r) => (r.includes(id) ? r.filter((x) => x !== id) : [...r, id]));

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (logo && logo.size > LIMITE_LOGO) return setErro(MENSAGENS['IMAGEM_GRANDE_DEMAIS']!);
    setEnviando(true);
    try {
      await cliente.enviar(
        '/api/empresa/perfil',
        {
          nome_fantasia: nome,
          ramos,
          ...(ramos.includes('outro') ? { ramo_outro: outro } : {}),
          ...(semCnpj ? { sem_cnpj: true } : cnpj.trim() ? { cnpj } : {}),
        },
        aceitar,
      );
      let aviso: string | null = null;
      if (logo) {
        try {
          await cliente.enviar(
            '/api/empresa/logo',
            { dados_base64: await lerComoBase64(logo) },
            aceitar,
          );
        } catch {
          aviso = 'O logotipo não foi enviado; você pode adicioná-lo depois em Minha empresa.';
        }
      }
      setPronto(aviso ?? '');
    } catch (x) {
      const codigo = x instanceof ErroApi ? x.codigo : undefined;
      setErro((codigo && MENSAGENS[codigo]) || 'Não foi possível salvar agora. Tente de novo.');
    } finally {
      setEnviando(false);
    }
  }

  if (pronto !== null)
    return (
      <main className="tela-neutra boas-vindas" id="conteudo">
        <h1>Bem-vinda{sessao.nomeExibicao ? `, ${sessao.nomeExibicao}` : ''}!</h1>
        <p className="boas-vindas-destaque">O grimório da {nome.trim()} está pronto.</p>
        <p>
          A partir de agora, você contará com ferramentas inteligentes e sete Guardiões para
          organizar sua confeitaria, acompanhar seus resultados e transformar seus objetivos em
          ações.
        </p>
        <h2>Por onde começar</h2>
        <ol>
          <li>Cadastre seus ingredientes e embalagens em Estoque.</li>
          <li>Monte suas receitas e produtos em Precificação.</li>
          <li>Registre seus pedidos e acompanhe o dinheiro em Pedidos e Financeiro.</li>
          <li>Converse com os Guardiões no Salão sempre que precisar de ajuda.</li>
        </ol>
        <p className="nota">Seu ambiente começa vazio: nada foi preenchido por nós.</p>
        {pronto ? <p role="status">{pronto}</p> : null}
        <Botao type="button" onClick={tentarDeNovo}>
          Começar
        </Botao>
      </main>
    );

  const podeEnviar =
    nome.trim().length >= 2 &&
    ramos.length > 0 &&
    (!ramos.includes('outro') || outro.trim().length >= 3);

  return (
    <main className="tela-neutra cadastro-empresa" id="conteudo">
      <h1>Conhecendo sua empresa</h1>
      <p>
        Passo 2 de 2. Leva menos de um minuto, e você pode completar o resto depois em Minha
        empresa.
      </p>
      <form onSubmit={(e) => void enviar(e)}>
        <Campo
          rotulo="Nome fantasia da empresa"
          value={nome}
          maxLength={80}
          onChange={(e) => setNome(e.target.value)}
        />
        <Campo
          rotulo="CNPJ (opcional)"
          inputMode="numeric"
          value={cnpj}
          disabled={semCnpj}
          onChange={(e) => setCnpj(mascararCnpj(e.target.value))}
        />
        <label className="manter-conectada">
          <input
            type="checkbox"
            checked={semCnpj}
            onChange={(e) => {
              setSemCnpj(e.target.checked);
              if (e.target.checked) setCnpj('');
            }}
          />{' '}
          Ainda não possuo CNPJ
        </label>
        <fieldset className="ramos">
          <legend>Ramo de atuação (escolha um ou mais)</legend>
          {RAMOS.map(([id, rotulo]) => (
            <label key={id}>
              <input type="checkbox" checked={ramos.includes(id)} onChange={() => alternar(id)} />{' '}
              {rotulo}
            </label>
          ))}
        </fieldset>
        {ramos.includes('outro') ? (
          <Campo
            rotulo="Descreva sua atividade"
            value={outro}
            maxLength={80}
            onChange={(e) => setOutro(e.target.value)}
          />
        ) : null}
        <Campo
          rotulo="Logotipo (opcional)"
          ajuda="PNG, JPEG ou WebP, até 128 KB. Você pode adicionar depois."
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => setLogo(e.target.files?.[0] ?? null)}
        />
        {erro ? <p role="alert">{erro}</p> : null}
        <Botao type="submit" disabled={!podeEnviar || enviando} aria-busy={enviando}>
          {enviando ? 'Preparando seu grimório…' : 'Concluir cadastro'}
        </Botao>
      </form>
    </main>
  );
}
