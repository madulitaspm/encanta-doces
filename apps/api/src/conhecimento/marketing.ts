/**
 * Conhecimento de marketing por especialidade (Encanta Doces).
 *
 * ORIGEM: instruções do repositório coreyhaines31/marketingskills (MIT, © 2025 Corey Haines),
 * commit 7f27586ad939437a79600c5643278073cdbc089d, pastas skills/{copywriting, copy-editing, social,
 * content-strategy, marketing-plan, marketing-psychology, offers, sales-enablement,
 * customer-research, attribution, churn-prevention, marketing-ideas}. Os textos abaixo são
 * ADAPTAÇÃO em português para uma confeitaria brasileira (condensada; não é cópia integral).
 * Aviso de licença: docs/LICENCAS_TERCEIROS.md.
 *
 * Uso: NUNCA carregar tudo. `buscarMetodos` devolve só 1–3 cartões curtos, escolhidos pela
 * especialidade do Guardião e pelas palavras da tarefa. É conteúdo estático (sem dados da empresa,
 * sem escopo de leitura): serve de método; os números e fatos vêm sempre das ferramentas de leitura.
 */
import type { IdGuardiao } from '@encanta/guardians';

export type EspecialidadeMarketing =
  | 'copywriting'
  | 'revisao_de_texto'
  | 'redes_sociais'
  | 'estrategia_de_conteudo'
  | 'plano_de_marketing'
  | 'psicologia_de_marketing'
  | 'ofertas'
  | 'apoio_a_vendas'
  | 'pesquisa_de_clientes'
  | 'atribuicao'
  | 'retencao_e_recompra'
  | 'ideias_de_marketing'
  | 'marketing_de_produto';

export interface CartaoMetodo {
  readonly id: EspecialidadeMarketing;
  readonly titulo: string;
  /** Guardiões que recebem este método (Feiticeiro=conteudo, Estrategista=vendas, Mensageiro=atendimento). */
  readonly guardioes: readonly IdGuardiao[];
  readonly palavras: readonly string[];
  readonly fonte: string;
  readonly texto: string;
}

const REPO = 'coreyhaines31/marketingskills@7f27586';
const REGRA_GERAL =
  'Regras da casa: use só fatos confirmados (preço, prazo, ingrediente, promoção vêm das ferramentas); nunca invente depoimento, número, urgência ou escassez; promessa sem prova vira pergunta, não afirmação.';

export const CARTOES: readonly CartaoMetodo[] = [
  {
    id: 'copywriting',
    titulo: 'Copywriting para confeitaria',
    guardioes: ['conteudo', 'vendas', 'atendimento'],
    palavras: [
      'legenda',
      'texto',
      'copy',
      'anúncio',
      'chamada',
      'slogan',
      'escrever',
      'mensagem',
      'título',
    ],
    fonte: `${REPO}/skills/copywriting`,
    texto:
      'Clareza antes de criatividade: se precisar decodificar a frase, perdeu o cliente. Benefício antes de característica ("bolo que chega inteiro à festa", não "massa com 5 camadas"). Seja específico ("serve 12 fatias", "pronto em 48 h"). Use a linguagem do cliente (como ele pede no WhatsApp), não a da empresa. Uma ideia por texto, um chamado à ação (CTA) claro: "Peça até quinta". Toda afirmação precisa ter base: se não tiver, diga o que falta para poder afirmar (ex.: avaliação, selo). Evite clichês de texto gerado ("mais do que um doce, uma experiência"), exclamações em excesso e frases de efeito vazias. ' +
      REGRA_GERAL,
  },
  {
    id: 'revisao_de_texto',
    titulo: 'Revisão de texto em sete passadas',
    guardioes: ['conteudo', 'atendimento'],
    palavras: ['revisar', 'revisão', 'melhorar', 'editar', 'ajustar', 'corrigir', 'reescrever'],
    fonte: `${REPO}/skills/copy-editing`,
    texto:
      'Revise em sete passadas, uma de cada vez: 1) Clareza (alguém entende de primeira?); 2) Voz e tom (soa como a Encanta Doces: carinhosa, direta); 3) "E daí?" (cada frase mostra o benefício para o cliente); 4) Prova (dado, avaliação, foto real; sem prova, suavize); 5) Especificidade (troque vago por número ou exemplo); 6) Emoção (a lembrança, a festa, o presente); 7) Risco zero (prazo, troca, como pedir, sem letras miúdas). Corte palavras de enchimento, frases longas e CTA escondido. Depois de cada passada, confira se as anteriores continuam boas. Entregue o texto revisado e uma linha dizendo o que mudou.',
  },
  {
    id: 'redes_sociais',
    titulo: 'Conteúdo orgânico para Instagram, Facebook e WhatsApp',
    guardioes: ['conteudo', 'vendas'],
    palavras: [
      'instagram',
      'facebook',
      'post',
      'reels',
      'stories',
      'story',
      'carrossel',
      'calendário',
      'redes',
      'hashtag',
      'gancho',
    ],
    fonte: `${REPO}/skills/social`,
    texto:
      'História e conexão vêm primeiro; tática de plataforma só amplifica. Defina 3–5 pilares (ex.: bastidores da cozinha 30%, educativo/dicas 25%, produtos e encomendas 20%, clientes e festas 20%, promoção no máximo 5–10%). A primeira linha decide se leem o resto: use gancho de curiosidade, história ou valor ("o erro que racha o brigadeiro"). Reaproveite: uma receita vira reel, carrossel passo a passo, stories de enquete e legenda. Planeje em lote semanal (2–3 h) e deixe o calendário na Central para aprovação. Responda comentários e mensagens no mesmo dia; comentário de qualidade vale mais que post extra. Respeite limites de caracteres e formato de cada plataforma. ' +
      REGRA_GERAL,
  },
  {
    id: 'estrategia_de_conteudo',
    titulo: 'Estratégia de conteúdo',
    guardioes: ['conteudo', 'vendas'],
    palavras: [
      'estratégia',
      'pilares',
      'temas',
      'conteúdo',
      'frequência',
      'planejamento editorial',
      'funil',
    ],
    fonte: `${REPO}/skills/content-strategy`,
    texto:
      'Trate conteúdo como produto: cada peça serve a um objetivo e a uma etapa do cliente (descobrir, considerar, decidir, repetir a compra). Separe conteúdo que se busca (como conservar bolo, quantos doces por pessoa) do que se compartilha (bastidores, histórias, antes/depois). Escolha poucos pilares e vá fundo. Fontes de ideias: perguntas reais do atendimento, pedidos recorrentes, datas sazonais (Páscoa, Dia das Mães, festas juninas, Natal), avaliações. Meça com o que já existe (pedidos, alcance real) sem atribuir vendas por palpite.',
  },
  {
    id: 'plano_de_marketing',
    titulo: 'Plano de marketing enxuto',
    guardioes: ['vendas', 'planner'],
    palavras: ['plano', 'planejar', 'trimestre', 'metas', 'orçamento', 'prioridade', 'marketing'],
    fonte: `${REPO}/skills/marketing-plan`,
    texto:
      'Organize o plano pelo funil AARRR adaptado: Aquisição (quem ainda não conhece), Ativação (primeira compra), Retenção (recompra), Indicação (quem traz amigos) e Receita (ticket médio, combos). Marque cada ação com a etapa e priorize pelo impacto esperado versus esforço. Compare sempre com a meta e a margem reais (ferramentas de metas e lucro) e respeite caixa e capacidade de produção. Defina o que será medido antes de começar. Proponha poucas ações por ciclo; o plano entra pela Central, nunca como ordem automática.',
  },
  {
    id: 'psicologia_de_marketing',
    titulo: 'Psicologia aplicada a vendas de doces',
    guardioes: ['vendas', 'conteudo'],
    palavras: [
      'psicologia',
      'gatilho',
      'persuasão',
      'decisão',
      'comportamento',
      'preço',
      'ancoragem',
      'prova social',
    ],
    fonte: `${REPO}/skills/marketing-psychology`,
    texto:
      'Use com ética, nunca para enganar. Prova social real (fotos de clientes com permissão, avaliações verdadeiras). Ancoragem honesta: mostre o kit completo antes do item avulso. Efeito de preço zero: brinde de verdade (um docinho de cortesia) pesa mais que desconto pequeno. Aversão à perda: "últimas vagas de encomenda para a data" só quando for verdade (capacidade da produção). Exposição repetida: presença constante e leve. Menos escolhas convertem mais: 3 opções de kit, não 12. Pense em segunda ordem: a promoção prejudica a margem ou a produção do mês?',
  },
  {
    id: 'ofertas',
    titulo: 'Desenho de ofertas, combos e campanhas',
    guardioes: ['vendas', 'conteudo'],
    palavras: [
      'oferta',
      'combo',
      'kit',
      'promoção',
      'campanha',
      'desconto',
      'bônus',
      'garantia',
      'pacote',
    ],
    fonte: `${REPO}/skills/offers`,
    texto:
      'Valor = resultado desejado × probabilidade percebida ÷ (demora × esforço). Mexa nas quatro alavancas antes de baixar preço: resultado (festa perfeita), confiança (fotos reais, prazo cumprido), rapidez (data de entrega clara) e facilidade (retirada/entrega simples, pedido pelo WhatsApp). Oferta completa tem: o que entrega, bônus (embalagem de presente, cartão), garantia honesta (troca se chegar danificado, se a política existir), motivo para agir agora (data limite REAL) e um nome. Nunca crie escassez ou prazo falsos. Antes de propor desconto, confira a margem do produto (ver_lucro_produtos): contribuição, lucro e markup são distintos; sem custo conhecido, a margem é "indisponível", não zero.',
  },
  {
    id: 'apoio_a_vendas',
    titulo: 'Apoio a vendas e tratamento de objeções',
    guardioes: ['atendimento', 'vendas'],
    palavras: [
      'objeção',
      'objecoes',
      'caro',
      'preço alto',
      'orçamento',
      'negociar',
      'fechar',
      'convencer',
      'resposta pronta',
    ],
    fonte: `${REPO}/skills/sales-enablement`,
    texto:
      'Material de venda que quem atende confia e consegue usar: curto, situacional e defensável. Para objeções (preço, prazo, "vou pensar", comparação com outro doceiro): 1) reconheça sem discutir; 2) entenda o motivo real com uma pergunta; 3) responda com fato verificável (ingredientes, tamanho, serviço); 4) ofereça o próximo passo simples. Exemplo: "Entendo! O valor inclui [fato confirmado]. Quer que eu monte uma opção menor para caber no seu orçamento?". Nunca prometa desconto, prazo ou ingrediente que a empresa não confirmou; o que exigir exceção vai para a Central.',
  },
  {
    id: 'pesquisa_de_clientes',
    titulo: 'Pesquisa com clientes',
    guardioes: ['vendas', 'atendimento', 'conteudo'],
    palavras: [
      'cliente',
      'pesquisa',
      'avaliação',
      'feedback',
      'perfil',
      'persona',
      'dor',
      'desejo',
      'entrevista',
    ],
    fonte: `${REPO}/skills/customer-research`,
    texto:
      'Aprenda o que o cliente diz, com as palavras dele. Fontes: conversas de atendimento, avaliações, perguntas frequentes, comentários e pedidos repetidos. Extraia: situação (festa, presente), problema que tentava resolver, alternativas, o que o fez escolher e objeções. Ranqueie temas por frequência × intensidade e cite exemplos reais (sem expor dados pessoais). Sem avaliações ainda? Faça 3 perguntas curtas no pós-venda em vez de inventar persona. Persona é hipótese até ser confirmada por dados; marque o que é suposição.',
  },
  {
    id: 'atribuicao',
    titulo: 'Atribuição sem inventar resultados',
    guardioes: ['vendas'],
    palavras: [
      'atribuição',
      'atribuir',
      'resultado',
      'retorno',
      'roi',
      'origem',
      'canal',
      'funcionou',
      'medir',
    ],
    fonte: `${REPO}/skills/attribution`,
    texto:
      'Atribuição mostra correlação, não prova de causa. Para pequena empresa, o melhor sinal é a pergunta no pedido: "Como nos conheceu?" (autodeclarado), registrada junto ao pedido. Não some cliques e vendas por palpite; quando as fontes divergem, apresente cada uma e diga o nível de confiança e as lacunas. Se não houver vínculo registrado entre post e venda, diga "sem atribuição conhecida" e sugira como passar a registrar (cupom, pergunta no pedido). Nunca declare que uma publicação "vendeu X".',
  },
  {
    id: 'retencao_e_recompra',
    titulo: 'Retenção e recompra de clientes',
    guardioes: ['vendas', 'atendimento'],
    palavras: [
      'recompra',
      'retenção',
      'fidelizar',
      'reativar',
      'inativo',
      'voltar',
      'sumiu',
      'fidelidade',
      'pós-venda',
    ],
    fonte: `${REPO}/skills/churn-prevention`,
    texto:
      'Em confeitaria o "cancelamento" é o cliente que some. Sinais: passou do intervalo habitual entre pedidos, parou de responder, reclamou sem resolução. Ações em ordem: pós-venda gentil (como foi?), lembrete da próxima data comemorativa do cliente, oferta de recompra relevante ao que ele já pediu, e uma pergunta aberta ao inativo ("o que faria você voltar?"). Ofertas de retorno só dentro da margem e aprovadas na Central; contate apenas quem consentiu receber mensagens e respeite a janela de atendimento do WhatsApp. Meça por clientes que voltaram, não por mensagens enviadas.',
  },
  {
    id: 'ideias_de_marketing',
    titulo: 'Banco de ideias de marketing',
    guardioes: ['conteudo', 'vendas'],
    palavras: [
      'ideia',
      'ideias',
      'sugestão',
      'inspiração',
      'criativo',
      'tendência',
      'novidade',
      'o que postar',
    ],
    fonte: `${REPO}/skills/marketing-ideas`,
    texto:
      'Escolha ideias pelo objetivo, orçamento e prazo, não por moda. Baixo custo e rápidas: bastidores do preparo, "monte seu kit" com enquete, mini-degustação para vizinhos, parceria com fornecedor/loja local, indicação com brinde simbólico, calendário sazonal antecipado (encomendas abertas 3–4 semanas antes), sorteio com regras claras, conteúdo de cliente com autorização. Entregue 3–5 ideias, cada uma com objetivo, esforço, o que precisa ser aprovado e como medir. Tendências externas só com pesquisa autorizada; sem ela, diga que não há dados.',
  },
  {
    id: 'marketing_de_produto',
    titulo: 'Marketing de produto e posicionamento',
    guardioes: ['vendas', 'conteudo', 'planner'],
    palavras: [
      'posicionamento',
      'diferencial',
      'público',
      'publico',
      'proposta de valor',
      'marca',
      'produto novo',
      'lançamento',
      'cardápio',
      'linha de produtos',
    ],
    fonte: `${REPO}/skills/product-marketing`,
    texto:
      'Antes de criar qualquer texto ou campanha, deixe claro o contexto da marca em poucas linhas: quem compra (festas, presentes, rotina), qual problema resolve, por que é diferente (receita, ingredientes, entrega, atendimento), prova que existe (avaliações reais, fotos, tempo de casa) e o tom de voz. Use só o que está cadastrado (produtos, ingredientes, valores) e marque como "a confirmar" o que não estiver. Para lançamento de produto: público, promessa, prova, preço e margem (confirme em ver_lucro_produtos), data, canais e como medir. Registre o contexto aprovado na memória (lembrar) para não perguntar de novo.',
  },
];

const normalizar = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

/** Cartões disponíveis a um Guardião (os demais nunca recebem o conhecimento de marketing). */
export const cartoesDo = (guardiao: IdGuardiao): CartaoMetodo[] =>
  CARTOES.filter((c) => c.guardioes.includes(guardiao));

/**
 * Recupera só o necessário: pontua pelas palavras da tarefa (título e palavras-chave), respeita a
 * especialidade do Guardião e limita a 3 cartões. `especialidade` força um cartão específico.
 */
export const buscarMetodos = (
  guardiao: IdGuardiao,
  tarefa: string,
  opcoes: { especialidade?: EspecialidadeMarketing; limite?: number } = {},
): CartaoMetodo[] => {
  const base = cartoesDo(guardiao);
  const limite = Math.min(Math.max(opcoes.limite ?? 2, 1), 3);
  if (opcoes.especialidade) return base.filter((c) => c.id === opcoes.especialidade);
  const t = normalizar(tarefa);
  return base
    .map((c) => ({
      c,
      pontos:
        c.palavras.reduce((n, p) => (t.includes(normalizar(p)) ? n + 2 : n), 0) +
        (t.includes(normalizar(c.titulo.split(' ')[0] ?? '')) ? 1 : 0),
    }))
    .filter((x) => x.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos)
    .slice(0, limite)
    .map((x) => x.c);
};

export const ESPECIALIDADES = CARTOES.map((c) => c.id) as [
  EspecialidadeMarketing,
  ...EspecialidadeMarketing[],
];
