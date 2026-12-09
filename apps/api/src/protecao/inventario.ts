import type { Permissao } from '../auth/rbac';

/**
 * INVENTÁRIO das rotas HTTP e do que cada uma pode carregar de dado protegido (C3).
 *
 * É verificado por teste contra `app.routes`: rota nova sem classificação aqui REPROVA a suíte
 * (negação por padrão no processo de desenvolvimento), e cada `permissao` é conferida contra o
 * RBAC. O filtro de saída (`filtro.ts`) vale para TODAS, mesmo as classificadas como sem dado
 * protegido: a classificação documenta, não substitui.
 *
 * Categorias de dado protegido: `cliente` (nome, contato, observações — D3/N1/N5),
 * `preco_venda` (preço de venda vigente — D5/N2), `texto_livre` (10 campos de N6).
 */
export type Categoria = 'cliente' | 'preco_venda' | 'texto_livre';

export interface RotaInventariada {
  metodo: 'GET' | 'POST';
  caminho: string;
  /** Permissão exigida pela rota (null = pública). */
  permissao: Permissao | null;
  /** Dados protegidos que a resposta (ou o eco do corpo) pode conter antes do filtro. */
  protegidos: readonly Categoria[];
  nota?: string;
}

const G = (
  caminho: string,
  permissao: Permissao | null,
  protegidos: Categoria[] = [],
  nota?: string,
) => ({ metodo: 'GET', caminho, permissao, protegidos, ...(nota ? { nota } : {}) }) as const;
const P = (caminho: string, permissao: Permissao, protegidos: Categoria[] = [], nota?: string) =>
  ({ metodo: 'POST', caminho, permissao, protegidos, ...(nota ? { nota } : {}) }) as const;

export const INVENTARIO_DE_ROTAS: readonly RotaInventariada[] = [
  G('/api/saude', null, [], 'Pública; sem dado da empresa.'),
  G('/api/sessao', 'sessao:ler'),
  G('/api/auditoria', 'auditoria:ler', [], 'Só campos estruturais (sem texto livre).'),
  P('/api/tarefas', 'tarefas:enfileirar'),
  P(
    '/api/entradas',
    'entradas:criar',
    [],
    'Resposta só com ids; o conteúdo enviado não é devolvido.',
  ),
  G(
    '/api/entradas/:id',
    'entradas:ler',
    ['cliente', 'texto_livre'],
    'Título e perguntas do grupo (texto de guardião); só entradas da própria autora/autor sem financeiro:ler.',
  ),
  G(
    '/api/conselho/sinais',
    'entradas:ler',
    [],
    'Contagens pelos escopos das salas e permissões de cada módulo; no-store.',
  ),
  G('/api/conselho/salas', 'entradas:ler', [], 'Salas permitidas ao perfil (D1); no-store.'),
  P(
    '/api/conversas',
    'entradas:criar',
    [],
    'Cria conversa própria; sala fora do perfil = 404 uniforme.',
  ),
  G(
    '/api/tabula/rodadas',
    'entradas:ler',
    ['texto_livre'],
    'Só as rodadas da própria pessoa; no-store.',
  ),
  G(
    '/api/tabula/rodadas/:id',
    'entradas:ler',
    ['texto_livre'],
    'Só da própria pessoa (404 uniforme); no-store.',
  ),
  P('/api/tabula/rodadas', 'entradas:criar'),
  P(
    '/api/tabula/rodadas/:id/avancar',
    'entradas:criar',
    ['texto_livre'],
    'Etapa idempotente, só para autor e salas do perfil; no-store.',
  ),
  P('/api/tabula/rodadas/:id/falas', 'entradas:criar'),
  P('/api/tabula/rodadas/:id/concluir', 'entradas:criar'),
  G('/api/conversas', 'entradas:ler', [], 'Só as conversas da própria pessoa; no-store.'),
  G('/api/agentes', 'entradas:ler', [], 'Estado dos agentes (modo, modelo); sem dado da empresa.'),
  G(
    '/api/agentes/consumo',
    'auditoria:ler',
    [],
    'Consumo do dia contra os limites; só a proprietária.',
  ),
  G(
    '/api/conversas/:id',
    'entradas:ler',
    ['texto_livre'],
    'Texto da PRÓPRIA autora/autor e situação da entrada; terceiros = 404 (C5/C7); no-store.',
  ),
  P(
    '/api/conversas/:id/mensagens',
    'entradas:criar',
    [],
    'Só a autora/o autor; texto vira entrada simulada; no-store.',
  ),
  P(
    '/api/conversas/:id/retomar/:resposta',
    'entradas:criar',
    [],
    'Reenfileira só tarefa interrompida da própria pessoa.',
  ),
  G(
    '/api/auditoria/leituras',
    'auditoria:ler',
    [],
    'Trilha de leitura (C6): só ids; exclusiva da proprietária.',
  ),
  G('/api/memoria/insumos', 'memoria:ler'),
  G('/api/memoria/insumos/:id', 'memoria:ler'),
  G(
    '/api/memoria/produtos',
    'cardapio:ler',
    ['preco_venda'],
    'Só leitura; preço de venda só para quem o filtro permite.',
  ),
  G('/api/memoria/receitas', 'receitas:ler', ['preco_venda']),
  G('/api/memoria/receitas/:id', 'receitas:ler', ['preco_venda']),
  P(
    '/api/calculos/rendimento',
    'receitas:ler',
    [],
    'Cálculo puro sobre o corpo enviado; sem leitura de dado da empresa.',
  ),
  P(
    '/api/calculos/ficha',
    'receitas:ler',
    [],
    'Cálculo puro sobre o corpo enviado; sem leitura de dado da empresa.',
  ),
  G(
    '/api/aprovacoes',
    'aprovacoes:ler',
    ['cliente', 'preco_venda', 'texto_livre'],
    'Exclusiva da proprietária (RBAC).',
  ),
  G(
    '/api/aprovacoes/grupos/:id',
    'aprovacoes:ler',
    ['cliente', 'preco_venda', 'texto_livre'],
    'Exclusiva da proprietária (RBAC).',
  ),
  G(
    '/api/aprovacoes/propostas/:id',
    'aprovacoes:ler',
    ['cliente', 'preco_venda', 'texto_livre'],
    'Exclusiva da proprietária (RBAC).',
  ),
  P('/api/aprovacoes/propostas/:id/decisao', 'aprovacoes:decidir', ['texto_livre']),
  P('/api/aprovacoes/lote', 'aprovacoes:decidir', ['texto_livre']),
  P('/api/aprovacoes/grupos/:id/correcao', 'aprovacoes:decidir', ['cliente', 'texto_livre']),
  P('/api/aprovacoes/propostas/:id/execucao/retomar', 'aprovacoes:decidir', ['texto_livre']),
  // Acesso por passkey (ambiente remoto de testes): as 4 primeiras são PÚBLICAS (sem sessão), limitadas por tentativa e só
  // existem no modo `sessao`; nunca devolvem dado da empresa (opções WebAuthn, perfil e códigos de erro).
  {
    metodo: 'POST',
    caminho: '/api/acesso/passkey/registro/opcoes',
    permissao: null,
    protegidos: [],
    nota: 'Pública; convite de uso único; sem dado da empresa.',
  },
  {
    metodo: 'POST',
    caminho: '/api/acesso/passkey/registro/verificar',
    permissao: null,
    protegidos: [],
    nota: 'Pública; convite + desafio de uso único.',
  },
  {
    metodo: 'POST',
    caminho: '/api/acesso/passkey/entrada/opcoes',
    permissao: null,
    protegidos: [],
    nota: 'Pública; só opções WebAuthn.',
  },
  {
    metodo: 'POST',
    caminho: '/api/acesso/passkey/entrada/verificar',
    permissao: null,
    protegidos: [],
    nota: 'Pública; assinatura da passkey + desafio de uso único.',
  },
  G(
    '/api/acesso/usuarios',
    'configuracoes:alterar',
    [],
    'Só a proprietária; contagens e datas, sem segredos.',
  ),
  G('/api/acesso/aparelhos', 'sessao:ler', [], 'Só os aparelhos e sessões da PRÓPRIA pessoa.'),
  P('/api/acesso/sair', 'sessao:ler'),
  P('/api/acesso/sair-todos', 'sessao:ler'),
  P('/api/acesso/sessoes/:id/revogar', 'sessao:ler', [], 'Só sessão da própria pessoa.'),
  P(
    '/api/acesso/credenciais/:id/revogar',
    'sessao:ler',
    [],
    'Só da própria pessoa; exige passkey confirmada há ≤ 10 min.',
  ),
  P(
    '/api/acesso/convites',
    'sessao:ler',
    [],
    'Para si; para outra pessoa só a proprietária, na própria empresa; exige passkey confirmada.',
  ),
  P(
    '/api/acesso/usuarios/:identificador/revogar-tudo',
    'sessao:ler',
    [],
    'Só a proprietária, na própria empresa; exige passkey confirmada.',
  ),
  G('/api/estoque', 'estoque:ler'),
  G('/api/estoque/lotes', 'estoque:ler'),
  G(
    '/api/estoque/lotes/:id',
    'estoque:ler',
    ['texto_livre'],
    'Exceção operacional: motivo/evidência de movimentos e confirmações.',
  ),
  G(
    '/api/estoque/movimentos',
    'estoque:ler',
    ['texto_livre'],
    'Exceção operacional: motivo/evidência de movimentos de estoque.',
  ),
  G('/api/compras', 'compras:ler'),
  G('/api/compras/:id', 'compras:ler'),
  G('/api/fornecedores', 'compras:ler', [], 'Contato do FORNECEDOR (não é dado de cliente).'),
  G(
    '/api/producoes',
    'producao:ler',
    ['texto_livre'],
    'Exceção operacional: evidência da produção.',
  ),
  G(
    '/api/producoes/:id',
    'producao:ler',
    ['texto_livre'],
    'Exceção operacional: evidência da produção.',
  ),
  G(
    '/api/alertas',
    'alertas:ler',
    ['cliente', 'texto_livre'],
    'Exceção operacional: `detalhes` de alertas de estoque; o filtro ainda remove cliente dentro dele.',
  ),
  G('/api/pedidos', 'pedidos:ler', ['cliente']),
  G('/api/pedidos/:id', 'pedidos:ler', ['cliente', 'texto_livre']),
  G('/api/entregas/:id', 'pedidos:ler', ['texto_livre']),
  G('/api/ocorrencias-entrega', 'pedidos:ler', ['texto_livre']),
  G('/api/financeiro/contas', 'financeiro:ler'),
  G('/api/financeiro/contas/:id', 'financeiro:ler', ['texto_livre']),
  G('/api/financeiro/titulos', 'financeiro:ler', ['texto_livre']),
  G('/api/financeiro/titulos/:id', 'financeiro:ler', ['texto_livre']),
  G('/api/financeiro/movimentos', 'financeiro:ler', ['texto_livre']),
  G('/api/minha-memoria', 'sessao:ler', ['texto_livre'], 'Só as notas da própria pessoa.'),
  P('/api/minha-memoria', 'sessao:ler', [], 'Feedback privado vinculado a uma sala permitida.'),
  P('/api/minha-memoria/:id/corrigir', 'sessao:ler', [], 'Só nota própria e versão atual.'),
  P(
    '/api/minha-memoria/:id/esquecer',
    'sessao:ler',
    [],
    'Apaga só nota da própria pessoa; outra = 404.',
  ),
  G('/api/financeiro/relatorio', 'financeiro:ler', ['texto_livre']),
  G('/api/indicadores', 'indicadores:ler'),
  G('/api/precificacao/lucro', 'financeiro:ler'),
  G('/api/conteudos', 'conteudo:ler', ['texto_livre']),
  G('/api/conteudos/:id/historico', 'conteudo:ler', ['texto_livre']),
  G('/api/metricas-conteudo', 'conteudo:ler', ['texto_livre']),
  G('/api/materiais', 'conteudo:ler', ['texto_livre']),
  G('/api/estoque/lotes/:id/rastreio', 'estoque:ler', ['texto_livre']),
  G('/api/canais', 'clientes:ler', ['texto_livre']),
  G('/api/respostas-rapidas', 'clientes:ler', ['texto_livre']),
  G('/api/respostas-rapidas/:id/preparar', 'clientes:ler', ['cliente', 'texto_livre']),
  G('/api/estoque/inventarios', 'estoque:ler'),
  G('/api/estoque/inventarios/:id', 'estoque:ler', ['texto_livre']),
  G('/api/empresa/configuracao', 'sessao:ler', ['texto_livre']),
  G(
    '/api/caderneta',
    'clientes:ler',
    ['cliente'],
    'Caderneta Encantada (leitura): exige também financeiro:ler.',
  ),
  G(
    '/api/caderneta/lembretes',
    'clientes:ler',
    ['cliente'],
    'PRÉVIA dos lembretes de cobrança (nada é enviado; envio desativado); exige também financeiro:ler.',
  ),
  G(
    '/api/caderneta/pix',
    'clientes:ler',
    [],
    'Gera o código Pix (sem gravar a chave); exige também financeiro:ler.',
  ),
  G(
    '/api/caderneta/clientes/:id',
    'clientes:ler',
    ['cliente'],
    'Caderneta Encantada (leitura): exige também financeiro:ler.',
  ),
  G('/api/clientes/analise', 'clientes:ler', ['cliente', 'texto_livre']),
  G('/api/clientes/:id/historico', 'clientes:ler', ['cliente', 'texto_livre']),
  G('/api/materiais/:id', 'conteudo:ler', ['texto_livre']),
  G('/api/clientes', 'clientes:ler', ['cliente', 'texto_livre']),
  G('/api/atendimentos', 'clientes:ler', ['cliente', 'texto_livre']),
  G('/api/metas', 'financeiro:ler', ['texto_livre']),
  G('/api/automacao/historico', 'auditoria:ler'),
  G('/api/automacao/limites', 'clientes:ler'),
  G('/api/comercial/inteligencia', 'financeiro:ler', ['texto_livre']),
  G('/api/metas/:id/historico', 'financeiro:ler', ['texto_livre']),
  G('/api/fechamentos', 'indicadores:ler'),
  G('/api/campanhas/conferencia', 'conteudo:ler'),
  G('/api/social/contas', 'conteudo:ler'),
  G('/api/social/publicacoes', 'conteudo:ler', ['texto_livre']),
  G('/api/social/painel', 'conteudo:ler'),
  G('/api/social/metricas', 'conteudo:ler'),
  G('/api/social/tendencias', 'conteudo:ler'),
  G('/api/atendimento/central', 'clientes:ler', ['cliente', 'texto_livre']),
  P(
    '/api/social/copy',
    'conteudo:ler',
    ['texto_livre'],
    'Roteiro de legenda calculado sem IA; nada é gravado.',
  ),
  P(
    '/api/social/copy/estudio',
    'conteudo:ler',
    ['texto_livre', 'preco_venda'],
    'Estúdio de copy sem IA; preço só se a política do perfil permitir; nada é gravado.',
  ),
  G('/api/social/whatsapp/resumo', 'clientes:ler'),
  G('/api/social/whatsapp/conversa', 'clientes:ler', ['cliente', 'texto_livre']),
  P(
    '/api/social/whatsapp/enviar',
    'clientes:ler',
    ['cliente', 'texto_livre'],
    'Só no modo simulado; registra e decide, não envia; modelos tarifados bloqueados.',
  ),
  P('/api/social/whatsapp/atendimento', 'clientes:ler', ['cliente']),
  P(
    '/api/social/simulador/token',
    'conteudo:ler',
    [],
    'Só no modo simulado; só metadados de validade, nunca o token.',
  ),
  P(
    '/api/materiais/arquivos/validar',
    'conteudo:ler',
    [],
    'Valida tipo pelos bytes, tamanho e SHA-256; grava só com o binding privado.',
  ),
  P(
    '/api/materiais/arquivos/confirmar',
    'conteudo:ler',
    [],
    'Confirma o objeto pelo binding do R2.',
  ),
  G(
    '/api/materiais/arquivos/:sha256/url',
    'conteudo:ler',
    [],
    'Só ativo aprovado e ativo da própria empresa; URL de 15 min.',
  ),
  P(
    '/api/social/simulador/webhook-whatsapp',
    'clientes:ler',
    ['cliente', 'texto_livre'],
    'Só no modo simulado; exige assinatura HMAC; o webhook público segue desativado.',
  ),
  P(
    '/api/social/simulador/mensagem',
    'clientes:ler',
    ['cliente', 'texto_livre'],
    'Só no modo simulado: registra mensagem FICTÍCIA recebida (equivale ao webhook, desativado).',
  ),
  G('/api/fechamentos-comparar', 'indicadores:ler'),
  G('/api/fechamentos/:id', 'indicadores:ler'),
  G('/api/fechamentos/:id/operacao', 'indicadores:ler'),
  G('/api/compromissos', 'alertas:ler', ['texto_livre']),
  G('/api/rotinas', 'alertas:ler', ['texto_livre']),
  G('/api/alertas/prazos', 'alertas:ler', ['texto_livre']),
  P(
    '/api/simulacoes/equilibrio-mix',
    'financeiro:ler',
    [],
    'Simulação do ponto de equilíbrio por mix (histórico ou cenário informado); sem texto livre.',
  ),
  P(
    '/api/simulacoes/promocao',
    'indicadores:ler',
    [],
    'Simulação sobre dados da empresa; sem texto livre.',
  ),
];
