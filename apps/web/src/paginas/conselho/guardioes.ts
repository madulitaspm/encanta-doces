/**
 * D16 — apresentação dos sete Guardiões (carta e Salão). Texto de apresentação + a lista de ferramentas
 * autorizadas COPIADA do catálogo do servidor (ferramentasDisponiveis, perfil Proprietária). Um teste
 * (apps/api/test/d16-capacidades-guardioes.test.ts) garante que esta lista não se afasta do catálogo:
 * a interface não concede nem inventa capacidade.
 */
export type TipoFerramenta = 'leitura' | 'calculo' | 'proposta' | 'guardiao' | 'memoria';
export interface FerramentaAutorizada {
  nome: string;
  tipo: TipoFerramenta;
}
export interface ApresentacaoGuardiao {
  id: string;
  /** 1 a 7 (ordem oficial do Documento Mestre). */
  numero: number;
  nome: string;
  especialidade: string;
  descricao: string;
  elemento: string;
  frase: string;
  competencias: readonly string[];
  ferramentas: readonly FerramentaAutorizada[];
}
export const GUARDIOES_D16: readonly ApresentacaoGuardiao[] = [
  {
    id: 'precificacao',
    numero: 1,
    nome: 'Alquimista do Lucro',
    especialidade: 'Precificação e margem',
    descricao: 'Calcula custos, margens e sugere preços justos.',
    elemento: 'Ouro',
    frase: 'Cada preço, uma conta justa.',
    competencias: ['Calcula custos e margens', 'Sugere preços justos', 'Simula promoções'],
    ferramentas: [
      {
        nome: 'ver_produtos',
        tipo: 'leitura',
      },
      {
        nome: 'listar_receitas',
        tipo: 'leitura',
      },
      {
        nome: 'ver_receita',
        tipo: 'leitura',
      },
      {
        nome: 'listar_insumos',
        tipo: 'leitura',
      },
      {
        nome: 'listar_compras',
        tipo: 'leitura',
      },
      {
        nome: 'listar_fornecedores',
        tipo: 'leitura',
      },
      {
        nome: 'ver_lucro_produtos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_indicadores',
        tipo: 'leitura',
      },
      {
        nome: 'calcular_ficha_tecnica',
        tipo: 'calculo',
      },
      {
        nome: 'simular_promocao',
        tipo: 'calculo',
      },
      {
        nome: 'propor_entrada',
        tipo: 'proposta',
      },
      {
        nome: 'consultar_guardiao',
        tipo: 'guardiao',
      },
      {
        nome: 'lembrar',
        tipo: 'memoria',
      },
    ],
  },
  {
    id: 'financeiro',
    numero: 2,
    nome: 'Protetor do Tesouro',
    especialidade: 'Financeiro e caixa',
    descricao: 'Protege o caixa, as contas e os fechamentos.',
    elemento: 'Esmeralda',
    frase: 'O tesouro guardado é sonho garantido.',
    competencias: ['Protege caixa e contas', 'Lê fechamentos', 'Vigia vencimentos'],
    ferramentas: [
      {
        nome: 'listar_compras',
        tipo: 'leitura',
      },
      {
        nome: 'listar_pedidos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_pedido',
        tipo: 'leitura',
      },
      {
        nome: 'ver_contas',
        tipo: 'leitura',
      },
      {
        nome: 'ver_titulos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_movimentos_financeiros',
        tipo: 'leitura',
      },
      {
        nome: 'ver_indicadores',
        tipo: 'leitura',
      },
      {
        nome: 'ver_fechamentos',
        tipo: 'leitura',
      },
      {
        nome: 'listar_compromissos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_alertas_de_prazo',
        tipo: 'leitura',
      },
      {
        nome: 'simular_promocao',
        tipo: 'calculo',
      },
      {
        nome: 'propor_entrada',
        tipo: 'proposta',
      },
      {
        nome: 'consultar_guardiao',
        tipo: 'guardiao',
      },
      {
        nome: 'lembrar',
        tipo: 'memoria',
      },
    ],
  },
  {
    id: 'producao',
    numero: 3,
    nome: 'Mestre das Receitas',
    especialidade: 'Produção e estoque',
    descricao: 'Cuida das receitas, da produção e do estoque.',
    elemento: 'Fogo',
    frase: 'Receita certa, forno feliz.',
    competencias: ['Cuida das receitas', 'Planeja a produção', 'Vigia estoque e validade'],
    ferramentas: [
      {
        nome: 'listar_receitas',
        tipo: 'leitura',
      },
      {
        nome: 'ver_receita',
        tipo: 'leitura',
      },
      {
        nome: 'listar_insumos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_estoque',
        tipo: 'leitura',
      },
      {
        nome: 'listar_lotes',
        tipo: 'leitura',
      },
      {
        nome: 'listar_compras',
        tipo: 'leitura',
      },
      {
        nome: 'listar_fornecedores',
        tipo: 'leitura',
      },
      {
        nome: 'listar_producoes',
        tipo: 'leitura',
      },
      {
        nome: 'listar_pedidos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_pedido',
        tipo: 'leitura',
      },
      {
        nome: 'ver_inventario',
        tipo: 'leitura',
      },
      {
        nome: 'ver_fechamentos',
        tipo: 'leitura',
      },
      {
        nome: 'listar_compromissos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_alertas_de_prazo',
        tipo: 'leitura',
      },
      {
        nome: 'ver_alertas_de_estoque',
        tipo: 'leitura',
      },
      {
        nome: 'propor_entrada',
        tipo: 'proposta',
      },
      {
        nome: 'consultar_guardiao',
        tipo: 'guardiao',
      },
      {
        nome: 'lembrar',
        tipo: 'memoria',
      },
    ],
  },
  {
    id: 'atendimento',
    numero: 4,
    nome: 'Mensageiro dos Encantos',
    especialidade: 'Atendimento e pedidos',
    descricao: 'Cuida das conversas e do pós-venda dos clientes.',
    elemento: 'Rosa',
    frase: 'Cada cliente, um encanto.',
    competencias: ['Lê conversas e clientes', 'Prepara respostas', 'Cuida do pós-venda'],
    ferramentas: [
      {
        nome: 'ver_produtos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_estoque',
        tipo: 'leitura',
      },
      {
        nome: 'listar_lotes',
        tipo: 'leitura',
      },
      {
        nome: 'listar_pedidos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_pedido',
        tipo: 'leitura',
      },
      {
        nome: 'ver_indicadores',
        tipo: 'leitura',
      },
      {
        nome: 'listar_clientes',
        tipo: 'leitura',
      },
      {
        nome: 'listar_atendimentos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_respostas_rapidas',
        tipo: 'leitura',
      },
      {
        nome: 'ver_canais',
        tipo: 'leitura',
      },
      {
        nome: 'ver_historico_cliente',
        tipo: 'leitura',
      },
      {
        nome: 'listar_compromissos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_alertas_de_prazo',
        tipo: 'leitura',
      },
      {
        nome: 'ver_alertas_de_estoque',
        tipo: 'leitura',
      },
      {
        nome: 'simular_promocao',
        tipo: 'calculo',
      },
      {
        nome: 'propor_entrada',
        tipo: 'proposta',
      },
      {
        nome: 'consultar_guardiao',
        tipo: 'guardiao',
      },
      {
        nome: 'consultar_metodo',
        tipo: 'calculo',
      },
      {
        nome: 'lembrar',
        tipo: 'memoria',
      },
    ],
  },
  {
    id: 'conteudo',
    numero: 5,
    nome: 'Feiticeiro da Criatividade',
    especialidade: 'Conteúdo e marca',
    descricao: 'Cria textos, campanhas e publicações com a voz da marca.',
    elemento: 'Arcano',
    frase: 'Da ideia nasce o encanto.',
    competencias: ['Cria textos e campanhas', 'Organiza materiais', 'Confere campanhas'],
    ferramentas: [
      {
        nome: 'ver_produtos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_conteudos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_social',
        tipo: 'leitura',
      },
      {
        nome: 'ver_conferencia_campanhas',
        tipo: 'leitura',
      },
      {
        nome: 'ver_metricas_conteudo',
        tipo: 'leitura',
      },
      {
        nome: 'listar_materiais',
        tipo: 'leitura',
      },
      {
        nome: 'ver_estoque',
        tipo: 'leitura',
      },
      {
        nome: 'ver_alertas_de_estoque',
        tipo: 'leitura',
      },
      {
        nome: 'propor_entrada',
        tipo: 'proposta',
      },
      {
        nome: 'consultar_guardiao',
        tipo: 'guardiao',
      },
      {
        nome: 'consultar_metodo',
        tipo: 'calculo',
      },
      {
        nome: 'lembrar',
        tipo: 'memoria',
      },
    ],
  },
  {
    id: 'vendas',
    numero: 6,
    nome: 'Estrategista das Conquistas',
    especialidade: 'Vendas e metas',
    descricao: 'Acompanha vendas, metas e oportunidades comerciais.',
    elemento: 'Rubi',
    frase: 'Quem mede, conquista.',
    competencias: ['Acompanha vendas e metas', 'Lê a inteligência comercial', 'Confere campanhas'],
    ferramentas: [
      {
        nome: 'ver_produtos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_inteligencia_comercial',
        tipo: 'leitura',
      },
      {
        nome: 'ver_conferencia_campanhas',
        tipo: 'leitura',
      },
      {
        nome: 'ver_metas',
        tipo: 'leitura',
      },
      {
        nome: 'ver_estoque',
        tipo: 'leitura',
      },
      {
        nome: 'listar_lotes',
        tipo: 'leitura',
      },
      {
        nome: 'ver_lucro_produtos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_indicadores',
        tipo: 'leitura',
      },
      {
        nome: 'ver_fechamentos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_alertas_de_estoque',
        tipo: 'leitura',
      },
      {
        nome: 'simular_promocao',
        tipo: 'calculo',
      },
      {
        nome: 'propor_entrada',
        tipo: 'proposta',
      },
      {
        nome: 'consultar_guardiao',
        tipo: 'guardiao',
      },
      {
        nome: 'consultar_metodo',
        tipo: 'calculo',
      },
      {
        nome: 'lembrar',
        tipo: 'memoria',
      },
    ],
  },
  {
    id: 'planner',
    numero: 7,
    nome: 'Sábio do Tempo e da Memória',
    especialidade: 'Planner e memória',
    descricao: 'Guarda a agenda, a memória do Conselho e resume as decisões.',
    elemento: 'Tempo',
    frase: 'O que se lembra, se cumpre.',
    competencias: ['Guarda agenda e prazos', 'Mantém a memória', 'Resume as decisões'],
    ferramentas: [
      {
        nome: 'ver_metas',
        tipo: 'leitura',
      },
      {
        nome: 'listar_receitas',
        tipo: 'leitura',
      },
      {
        nome: 'ver_receita',
        tipo: 'leitura',
      },
      {
        nome: 'listar_insumos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_estoque',
        tipo: 'leitura',
      },
      {
        nome: 'listar_lotes',
        tipo: 'leitura',
      },
      {
        nome: 'listar_pedidos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_pedido',
        tipo: 'leitura',
      },
      {
        nome: 'ver_contas',
        tipo: 'leitura',
      },
      {
        nome: 'ver_titulos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_movimentos_financeiros',
        tipo: 'leitura',
      },
      {
        nome: 'ver_indicadores',
        tipo: 'leitura',
      },
      {
        nome: 'ver_fechamentos',
        tipo: 'leitura',
      },
      {
        nome: 'listar_compromissos',
        tipo: 'leitura',
      },
      {
        nome: 'ver_alertas_de_prazo',
        tipo: 'leitura',
      },
      {
        nome: 'ver_alertas_de_estoque',
        tipo: 'leitura',
      },
      {
        nome: 'simular_promocao',
        tipo: 'calculo',
      },
      {
        nome: 'propor_entrada',
        tipo: 'proposta',
      },
      {
        nome: 'consultar_guardiao',
        tipo: 'guardiao',
      },
      {
        nome: 'consultar_metodo',
        tipo: 'calculo',
      },
      {
        nome: 'lembrar',
        tipo: 'memoria',
      },
    ],
  },
];

export const apresentacaoDe = (id: string): ApresentacaoGuardiao | undefined =>
  GUARDIOES_D16.find((g) => g.id === id);
