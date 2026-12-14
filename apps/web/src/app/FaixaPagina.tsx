import { arquivoDoAtivo, ativoPorId } from '../design/ativos';
import { useSessaoAtiva } from '../sessao/SessaoProvider';

/**
 * D16 — faixa ilustrada do topo de cada tela do universo Encanta Doces: frase à mão e mascotes
 * aprovados. É só decoração (não repete o título da página, que continua sendo o <h1> real).
 */
type Arte = 'faixa-mascote-a' | 'faixa-mascote-b' | 'faixa-mascote-c';

const FAIXAS: Readonly<Record<string, { frase: string; arte: Arte }>> = {
  'minha-empresa': { frase: 'Vamos adoçar mais um dia de conquistas?', arte: 'faixa-mascote-a' },
  planner: { frase: 'Organize hoje, conquiste amanhã', arte: 'faixa-mascote-b' },
  pedidos: { frase: 'Cada pedido, uma nova conquista!', arte: 'faixa-mascote-c' },
  vendas: { frase: 'Vender com carinho e clareza', arte: 'faixa-mascote-c' },
  producao: { frase: 'Receita certa, forno feliz', arte: 'faixa-mascote-a' },
  estoque: { frase: 'Tudo no lugar, nada vence', arte: 'faixa-mascote-b' },
  compras: { frase: 'Comprar bem é cuidar do lucro', arte: 'faixa-mascote-c' },
  receitas: { frase: 'Cada receita, um carinho', arte: 'faixa-mascote-b' },
  precificacao: { frase: 'Preço justo, doce com orgulho', arte: 'faixa-mascote-a' },
  financeiro: { frase: 'Dinheiro organizado, mente tranquila', arte: 'faixa-mascote-c' },
  fechamentos: { frase: 'Mês a mês, sem susto', arte: 'faixa-mascote-b' },
  metas: { frase: 'Sonhe, planeje, conquiste', arte: 'faixa-mascote-a' },
  caderneta: { frase: 'Cada anotação, um acerto com carinho', arte: 'faixa-mascote-c' },
  atelie: { frase: 'Artes que encantam, do seu jeito', arte: 'faixa-mascote-b' },
  comercial: { frase: 'Enxergar para vender melhor', arte: 'faixa-mascote-c' },
  conteudo: { frase: 'Ideias que dão água na boca', arte: 'faixa-mascote-a' },
  copy: { frase: 'Palavras que adoçam', arte: 'faixa-mascote-b' },
  atendimento: { frase: 'Atender com carinho', arte: 'faixa-mascote-c' },
  materiais: { frase: 'Tudo à mão, tudo no tom', arte: 'faixa-mascote-a' },
  central: { frase: 'Você decide, o sistema prepara', arte: 'faixa-mascote-a' },
  informar: { frase: 'Conte uma vez, o sistema cuida', arte: 'faixa-mascote-c' },
  usuarios: { frase: 'Cada pessoa com o seu acesso', arte: 'faixa-mascote-a' },
  sessao: { frase: 'Seu acesso, sob o seu controle', arte: 'faixa-mascote-a' },
  preferencias: { frase: 'Do seu jeitinho', arte: 'faixa-mascote-b' },
};

/** Telas que ganham a faixa, a partir do id da rota (detalhes herdam a faixa da lista). */
const HERDA: Readonly<Record<string, string>> = {
  pedido: 'pedidos',
  conta: 'financeiro',
  titulo: 'financeiro',
  receita: 'receitas',
  'producao-detalhe': 'producao',
  compra: 'compras',
  fechamento: 'fechamentos',
  lote: 'estoque',
  'central-proposta': 'central',
};

/** Título do banner quando difere do nome da tela (protótipo aprovado: "Pedidos e vendas"). */
const TITULO_DA_FAIXA: Readonly<Record<string, string>> = {
  pedidos: 'Pedidos e vendas',
  vendas: 'Pedidos e vendas',
};

/**
 * Tema Grimorium (protótipo aprovado): banner esmeralda com a ilustração do módulo (arquivos copiados
 * sem alteração do protótipo, ver docs/ATIVOS_GRIMORIUM_MANIFESTO.json) e subtítulo empresarial.
 * Vale para qualquer confeitaria; não menciona marca, mascote nem nome de pessoa.
 */
const GRIMORIUM: Readonly<Record<string, { arte: string; frase: string }>> = {
  'minha-empresa': { arte: 'visao-geral', frase: 'Todo grande império começa com um plano.' },
  planner: { arte: 'planner', frase: 'Organize o dia, conquiste o mês.' },
  pedidos: { arte: 'pedidos', frase: 'Pedidos, clientes e cobranças num só lugar.' },
  vendas: { arte: 'pedidos', frase: 'Vendas acompanhadas com clareza.' },
  producao: { arte: 'operacao', frase: 'Receitas, produção e rendimento sob controle.' },
  estoque: { arte: 'estoque', frase: 'Ingredientes, lotes e validades em ordem.' },
  compras: { arte: 'compras', frase: 'Compre bem, cuide da margem.' },
  receitas: { arte: 'livro', frase: 'O livro de encantamentos da sua cozinha.' },
  precificacao: { arte: 'precificacao', frase: 'Preço justo, margem saudável.' },
  financeiro: { arte: 'livro', frase: 'Equilíbrio entre vendas, custos e crescimento.' },
  fechamentos: { arte: 'livro', frase: 'Mês a mês, sem sustos.' },
  metas: { arte: 'metas', frase: 'Grandes conquistas começam com boas metas.' },
  caderneta: { arte: 'livro', frase: 'Cada compra anotada, cada pagamento conferido.' },
  atelie: { arte: 'conteudo', frase: 'Artes que contam a sua história.' },
  comercial: { arte: 'metas', frase: 'Enxergar para vender melhor.' },
  conteudo: { arte: 'conteudo', frase: 'Ideias que despertam o apetite.' },
  copy: { arte: 'conteudo', frase: 'Palavras que convidam a comprar.' },
  atendimento: { arte: 'atendimento', frase: 'Atender bem é fidelizar.' },
  materiais: { arte: 'estoque', frase: 'Tudo à mão, no tom da marca.' },
  central: { arte: 'visao-geral', frase: 'Os Guardiões recomendam. Você decide.' },
  informar: { arte: 'visao-geral', frase: 'Conte uma vez, o sistema organiza.' },
  usuarios: { arte: 'visao-geral', frase: 'Cada pessoa com o seu acesso.' },
  sessao: { arte: 'visao-geral', frase: 'Seu acesso, sob o seu controle.' },
  preferencias: { arte: 'visao-geral', frase: 'Do seu jeito.' },
};

const TITULO_GRIMORIUM: Readonly<Record<string, string>> = {
  producao: 'Operação',
};

export function FaixaPagina({
  rotaId,
  titulo,
}: {
  rotaId: string | undefined;
  /** Título grande do banner (o <h1> real da página continua no conteúdo, só para leitores de tela). */
  titulo?: string | undefined;
}) {
  const { sessao } = useSessaoAtiva();
  const chave = rotaId ? (HERDA[rotaId] ?? rotaId) : undefined;
  const g = sessao.tema !== 'encanta' && chave ? GRIMORIUM[chave] : undefined;
  if (g && chave) {
    const nome = (TITULO_GRIMORIUM[chave] ?? TITULO_DA_FAIXA[chave] ?? titulo) || '';
    return (
      <div className="faixa faixa-grimorium" aria-hidden="true" data-faixa={chave}>
        <div className="faixa-texto">
          {nome ? <span className="faixa-titulo">{nome}</span> : null}
          <span className="faixa-frase">{g.frase}</span>
        </div>
        <img className="faixa-arte" src={`/assets/grimorium/banner-${g.arte}.webp`} alt="" />
      </div>
    );
  }
  const f = chave ? FAIXAS[chave] : undefined;
  if (!f) return null;
  const ativo = ativoPorId(f.arte);
  const arquivo = ativo ? arquivoDoAtivo(ativo) : null;
  return (
    <div className="faixa" aria-hidden="true" data-faixa={chave}>
      <div className="faixa-texto">
        {(chave && TITULO_DA_FAIXA[chave]) || titulo ? (
          <span className="faixa-titulo">{(chave && TITULO_DA_FAIXA[chave]) || titulo}</span>
        ) : null}
        <span className="faixa-frase">{f.frase}</span>
      </div>
      {arquivo ? <img className="faixa-arte" src={arquivo} alt="" /> : null}
    </div>
  );
}
