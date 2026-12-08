import type {
  AtendimentoEntrada,
  ClienteEntrada,
  ConteudoRegistroEntrada,
  MetaEntrada,
  MetaRegistroEntrada,
  MetricaConteudoEntrada,
  MaterialEntrada,
  MaterialVinculoEntrada,
  PedidoClienteEntrada,
  PedidoOrigemEntrada,
  CanalConfigEntrada,
  LimiteAutomacaoEntrada,
  EmpresaConfigEntrada,
  RespostaRapidaEntrada,
} from '@encanta/schemas';
import { CAMPOS_EMPRESA } from '@encanta/schemas';
import type { PropostaRascunho } from '../central/tipos';
import type { ContextoGuardiao } from './contexto';
import { montarRascunho } from './rascunho';

/**
 * Conteúdo e metas (fase de conclusão). Cada função só PROPÕE: a gravação é
 * do motor da Central, depois da decisão da proprietária. Nada é publicado ou enviado: o status
 * "publicado_manualmente" apenas registra o que a proprietária fez por fora; rascunhos de mensagem
 * ficam guardados e nunca saem do sistema. Ferramentas (catálogo): Feiticeiro `propor_conteudo`,
 * Estrategista `propor_campanha` (metas).
 */
type Registro = Record<string, unknown> & { versao: number };

async function alteracao(
  existente: Registro | null | undefined,
  id: string | undefined,
  versaoEsperada: number | undefined,
  rotulo: string,
) {
  const bloqueios: string[] = [];
  if (id && !existente) bloqueios.push(`${rotulo} inexistente nesta empresa.`);
  else if (existente && versaoEsperada !== existente.versao)
    bloqueios.push(
      `Versão desatualizada (atual ${existente.versao}): informe versao_esperada=${existente.versao} depois de conferir.`,
    );
  return bloqueios;
}

const semNulos = (o: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export async function proporConteudo(
  ctx: ContextoGuardiao,
  e: ConteudoRegistroEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('propor_conteudo');
  const atual = e.conteudo_id ? await ctx.memoria.conteudoPorId(e.conteudo_id) : null;
  const bloqueios = await alteracao(atual, e.conteudo_id, e.versao_esperada, 'Conteúdo');
  if (e.campanha_id) {
    const c = await ctx.memoria.conteudoPorId(e.campanha_id);
    if (!c || c.categoria !== 'campanha')
      bloqueios.push('campanha_id não é uma campanha cadastrada.');
  }
  const id = e.conteudo_id ?? crypto.randomUUID();
  const dados = semNulos({
    id,
    categoria: e.categoria,
    titulo: e.titulo,
    plataforma: e.plataforma,
    formato: e.formato,
    dataPrevista: e.data_prevista ?? null,
    legenda: e.legenda ?? null,
    objetivo: e.objetivo ?? null,
    status: e.status,
    campanhaId: e.campanha_id ?? null,
    produtoId: e.produto_id ?? null,
    metaId: e.meta_id ?? null,
    versaoEsperada: atual?.versao ?? 0,
  });
  return montarRascunho(ctx, {
    chave: 'conteudo',
    actionType: atual ? 'conteudo.alterar' : 'conteudo.registrar',
    objetoTipo: 'conteudo',
    objetoId: id,
    expectedVersion: atual?.versao ?? 0,
    antes: atual,
    depois: dados,
    bloqueios,
    faltantes: e.data_prevista ? [] : ['data prevista (a confirmar)'],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'conteudo.salvar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: ['Registro de planejamento: o sistema não publica em redes sociais.'],
  });
}

/**
 * D04: métricas manuais. Só PROPÕE (Feiticeiro, `propor_conteudo`). A plataforma vem do próprio
 * conteúdo; nada é importado nem estimado e conversões exigem evidência (já validada no schema).
 */
export async function proporMetricaConteudo(
  ctx: ContextoGuardiao,
  e: MetricaConteudoEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('propor_conteudo');
  const c = await ctx.memoria.conteudoPorId(e.conteudo_id);
  const bloqueios: string[] = [];
  if (!c) bloqueios.push('Conteúdo inexistente nesta empresa.');
  else if (c.status === 'cancelado') bloqueios.push('Conteúdo cancelado não recebe métricas.');
  const id = crypto.randomUUID();
  const dados = semNulos({
    id,
    conteudoId: e.conteudo_id,
    plataforma: c ? String(c.plataforma) : undefined,
    periodoInicio: e.periodo_inicio,
    periodoFim: e.periodo_fim,
    alcance: e.alcance,
    visualizacoes: e.visualizacoes,
    curtidas: e.curtidas,
    comentarios: e.comentarios,
    compartilhamentos: e.compartilhamentos,
    conversoes: e.conversoes,
    evidencia: e.evidencia,
    evidenciaConversoes: e.evidencia_conversoes,
    substituiId: e.substitui_id,
  });
  return montarRascunho(ctx, {
    chave: 'metrica_conteudo',
    actionType: 'conteudo.registrar_metricas',
    objetoTipo: 'conteudo',
    objetoId: e.conteudo_id,
    expectedVersion: c?.versao ?? 0,
    antes: null,
    depois: dados,
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'metrica_conteudo.registrar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: ['Números informados pela proprietária, com evidência; nada foi importado.'],
  });
}

/**
 * D03: biblioteca de materiais (catálogo). Só PROPÕE (Feiticeiro, `propor_conteudo`). O sistema não
 * guarda nem altera o arquivo: registra metadados, onde está o original e o hash que o protege.
 * Promover referência a ativo aprovado ou trocar o hash de um aprovado é destacado na proposta.
 */
export async function proporMaterial(
  ctx: ContextoGuardiao,
  e: MaterialEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('propor_conteudo');
  const atual = e.material_id ? await ctx.memoria.materialPorId(e.material_id) : null;
  const bloqueios = await alteracao(atual, e.material_id, e.versao_esperada, 'Material');
  const premissas = ['Catálogo: o sistema não guarda nem altera o arquivo original.'];
  if (atual?.natureza === 'aprovado' && atual.sha256 && atual.sha256 !== (e.sha256 ?? null))
    premissas.push(
      'ATENÇÃO: muda o hash de um ativo aprovado. Só aprove se o arquivo oficial foi substituído de propósito.',
    );
  if (atual?.natureza === 'aprovado' && e.natureza === 'referencia')
    premissas.push('ATENÇÃO: um ativo aprovado volta a ser apenas referência.');
  if (e.natureza === 'aprovado' && atual?.natureza !== 'aprovado')
    premissas.push('Passa a valer como ativo OFICIAL aprovado da marca.');
  const id = e.material_id ?? crypto.randomUUID();
  const dados = semNulos({
    id,
    categoria: e.categoria,
    natureza: e.natureza,
    nome: e.nome,
    descricao: e.descricao ?? null,
    etiquetas: e.etiquetas ?? null,
    formatoArquivo: e.formato_arquivo ?? null,
    localizacao: e.localizacao ?? null,
    sha256: e.sha256 ?? null,
    status: e.status,
    versaoEsperada: atual?.versao ?? 0,
  });
  return montarRascunho(ctx, {
    chave: 'material',
    actionType: atual ? 'material.alterar' : 'material.registrar',
    objetoTipo: 'material',
    objetoId: id,
    expectedVersion: atual?.versao ?? 0,
    antes: atual,
    depois: dados,
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'material.salvar', obrigatorio: true, dados }],
    dependencias: [],
    premissas,
  });
}

export async function proporMaterialVinculo(
  ctx: ContextoGuardiao,
  e: MaterialVinculoEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('propor_conteudo');
  const c = await ctx.memoria.conteudoPorId(e.conteudo_id);
  const mt = await ctx.memoria.materialPorId(e.material_id);
  const bloqueios: string[] = [];
  if (!c) bloqueios.push('Conteúdo inexistente nesta empresa.');
  if (!mt) bloqueios.push('Material inexistente nesta empresa.');
  else if (e.acao === 'vincular' && mt.status !== 'ativo')
    bloqueios.push('Material arquivado não pode ser vinculado.');
  const dados = { conteudoId: e.conteudo_id, materialId: e.material_id, acao: e.acao };
  return montarRascunho(ctx, {
    chave: 'material_vinculo',
    actionType: e.acao === 'vincular' ? 'material.vincular' : 'material.desvincular',
    objetoTipo: 'conteudo',
    objetoId: e.conteudo_id,
    expectedVersion: c?.versao ?? 0,
    antes: null,
    depois: dados,
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'material.vincular', obrigatorio: true, dados }],
    dependencias: [],
    premissas:
      mt?.natureza === 'referencia' && e.acao === 'vincular'
        ? ['O material é só REFERÊNCIA (não é ativo oficial aprovado).']
        : [],
  });
}

export async function proporMeta(ctx: ContextoGuardiao, e: MetaEntrada): Promise<PropostaRascunho> {
  ctx.usar('propor_campanha');
  const atual = e.meta_id ? await ctx.memoria.metaPorId(e.meta_id) : null;
  const bloqueios = await alteracao(atual, e.meta_id, e.versao_esperada, 'Meta');
  if (e.fim < e.inicio) bloqueios.push('O fim do período é anterior ao início.');
  if (e.categoria === 'personalizada' && !e.unidade)
    bloqueios.push('Meta personalizada exige a unidade (ex.: seguidores, encomendas).');
  const id = e.meta_id ?? crypto.randomUUID();
  const dados = semNulos({
    id,
    categoria: e.categoria,
    nome: e.nome,
    inicio: e.inicio,
    fim: e.fim,
    alvo: e.alvo,
    unidade: e.unidade ?? null,
    status: e.status,
    foraDoFechamento: e.fora_do_fechamento ?? Boolean(atual?.fora_do_fechamento),
    versaoEsperada: atual?.versao ?? 0,
  });
  return montarRascunho(ctx, {
    chave: 'meta',
    actionType: 'meta.definir',
    objetoTipo: 'meta',
    objetoId: id,
    expectedVersion: atual?.versao ?? 0,
    antes: atual,
    depois: dados,
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length ? [] : [{ etapa: 1, tipo: 'meta.salvar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: [
      'O progresso é calculado pelo sistema a partir de resultados registrados; nenhuma conquista é presumida.',
    ],
  });
}

export async function proporMetaRegistro(
  ctx: ContextoGuardiao,
  e: MetaRegistroEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('propor_campanha');
  const meta = await ctx.memoria.metaPorId(e.meta_id);
  const bloqueios: string[] = [];
  if (!meta) bloqueios.push('Meta inexistente nesta empresa.');
  else if (meta.categoria !== 'personalizada')
    bloqueios.push(
      'Só metas personalizadas recebem progresso manual; as demais usam os registros do sistema.',
    );
  else if (meta.status !== 'ativa') bloqueios.push(`Meta já "${String(meta.status)}".`);
  const id = crypto.randomUUID();
  const dados = { id, metaId: e.meta_id, data: e.data, valor: e.valor, evidencia: e.evidencia };
  return montarRascunho(ctx, {
    chave: 'meta_registro',
    actionType: 'meta.registrar_progresso',
    objetoTipo: 'meta',
    objetoId: e.meta_id,
    expectedVersion: meta?.versao ?? 0,
    antes: null,
    depois: dados,
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'meta_registro.registrar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: ['Progresso informado pela proprietária, com evidência.'],
  });
}

const CAMPOS_CANAL = [
  ['tom', 'tom'],
  ['horario_atendimento', 'horarioAtendimento'],
  ['mensagem_saudacao', 'mensagemSaudacao'],
  ['mensagem_fora_horario', 'mensagemForaHorario'],
  ['mensagem_encerramento', 'mensagemEncerramento'],
  ['orientacoes', 'orientacoes'],
] as const;

/**
 * D06: configuração de canal (Mensageiro, `propor_cliente`). Só PROPÕE. Campo omitido mantém o valor
 * atual; texto vazio limpa. Nenhuma mensagem é enviada: são textos de apoio ao rascunho.
 */
export async function proporCanalConfig(
  ctx: ContextoGuardiao,
  e: CanalConfigEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('propor_cliente');
  const atual = await ctx.memoria.canalConfigPorCanal(e.canal);
  const bloqueios = await alteracao(atual, atual ? 'x' : undefined, e.versao_esperada, 'Canal');
  if (!atual && e.versao_esperada !== undefined)
    bloqueios.push('Canal ainda não configurado: não informe versão esperada.');
  const dados: Record<string, unknown> = {
    id: atual ? String(atual.id) : crypto.randomUUID(),
    canal: e.canal,
    versaoEsperada: atual?.versao ?? 0,
  };
  for (const [entrada, coluna] of CAMPOS_CANAL) {
    const novo = e[entrada];
    const antigo = atual ? (atual[entrada] as string | null) : null;
    dados[coluna] = novo === undefined ? antigo : novo === '' ? null : novo;
  }
  return montarRascunho(ctx, {
    chave: 'canal_config',
    actionType: atual ? 'canal.alterar_configuracao' : 'canal.configurar',
    objetoTipo: 'canal_config',
    objetoId: String(dados.id),
    expectedVersion: atual?.versao ?? 0,
    antes: atual ?? null,
    depois: dados,
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'canal_config.salvar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: ['Configuração de texto: nada é enviado a ninguém por este registro.'],
  });
}

/**
 * D05: vincula um pedido já existente a um cliente cadastrado, por IDENTIFICADOR. Só propõe (Mensageiro,
 * `propor_cliente`); nunca por semelhança de nome. O vínculo é único e imutável por pedido.
 */
export async function proporPedidoCliente(
  ctx: ContextoGuardiao,
  e: PedidoClienteEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('propor_cliente');
  const cliente = await ctx.memoria.clientePorId(e.cliente_id);
  const pedido = await ctx.memoria.pedido(e.pedido_id);
  const bloqueios: string[] = [];
  if (!cliente) bloqueios.push('Cliente inexistente nesta empresa.');
  else if (!cliente.ativo) bloqueios.push('Cliente inativo.');
  if (!pedido) bloqueios.push('Pedido inexistente nesta empresa.');
  const dados = { pedidoId: e.pedido_id, clienteId: e.cliente_id };
  return montarRascunho(ctx, {
    chave: 'pedido_cliente',
    actionType: 'pedido.vincular_cliente',
    objetoTipo: 'pedido',
    objetoId: e.pedido_id,
    expectedVersion: pedido?.versao ?? 0,
    antes: null,
    depois: dados,
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'pedido_cliente.vincular', obrigatorio: true, dados }],
    dependencias: [],
    premissas: ['Vínculo por identificador; definitivo (não pode ser trocado depois).'],
  });
}

/**
 * F05: registra a ORIGEM verificável de um pedido (cupom, referência registrada ou link rastreado)
 * ligada a uma campanha. É a única base para atribuir venda a campanha. Só propõe; a campanha é
 * conferida de novo na decisão (guarda do efeito). Definitivo por pedido.
 */
export async function proporPedidoOrigem(
  ctx: ContextoGuardiao,
  e: PedidoOrigemEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('propor_cliente');
  const pedido = await ctx.memoria.pedido(e.pedido_id);
  const bloqueios: string[] = [];
  if (!pedido) bloqueios.push('Pedido inexistente nesta empresa.');
  const dados = {
    pedidoId: e.pedido_id,
    campanhaId: e.campanha_id,
    evidenciaTipo: e.evidencia_tipo,
    referencia: e.referencia,
  };
  return montarRascunho(ctx, {
    chave: 'pedido_origem',
    actionType: 'pedido.registrar_origem',
    objetoTipo: 'pedido',
    objetoId: e.pedido_id,
    expectedVersion: pedido?.versao ?? 0,
    antes: null,
    depois: dados,
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'pedido_origem.registrar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: [
      'A origem é uma evidência registrada (cupom, referência ou link rastreado); definitiva por pedido. Coincidência de datas não é evidência.',
    ],
  });
}

/** Cliente (Mensageiro, `propor_cliente`): só PROPÕE; dados pessoais seguem na proposta da Central. */
export async function proporCliente(
  ctx: ContextoGuardiao,
  e: ClienteEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('propor_cliente');
  const atual = e.cliente_id ? await ctx.memoria.clientePorId(e.cliente_id) : null;
  const bloqueios = await alteracao(atual, e.cliente_id, e.versao_esperada, 'Cliente');
  const id = e.cliente_id ?? crypto.randomUUID();
  const dados = semNulos({
    id,
    nome: e.cliente_nome,
    contato: e.cliente_contato ?? null,
    observacoes: e.cliente_observacoes ?? null,
    canal: e.canal ?? null,
    ativo: e.ativo,
    versaoEsperada: atual?.versao ?? 0,
  });
  return montarRascunho(ctx, {
    chave: 'cliente',
    actionType: atual ? 'cliente.alterar' : 'cliente.registrar',
    objetoTipo: 'cliente',
    objetoId: id,
    expectedVersion: atual?.versao ?? 0,
    antes: null,
    depois: dados,
    bloqueios,
    faltantes: e.cliente_contato ? [] : ['contato (opcional, a confirmar)'],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'cliente.salvar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: ['Cadastro manual: nenhum canal externo é consultado nem acionado.'],
  });
}

export async function proporAtendimento(
  ctx: ContextoGuardiao,
  e: AtendimentoEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('propor_cliente');
  const cliente = await ctx.memoria.clientePorId(e.cliente_id);
  const atual = e.atendimento_id ? await ctx.memoria.atendimentoPorId(e.atendimento_id) : null;
  const bloqueios = await alteracao(atual, e.atendimento_id, e.versao_esperada, 'Atendimento');
  if (!cliente) bloqueios.push('Cliente inexistente nesta empresa.');
  const id = e.atendimento_id ?? crypto.randomUUID();
  const dados = semNulos({
    id,
    clienteId: e.cliente_id,
    canal: e.canal,
    data: e.data,
    observacoes: e.observacoes,
    rascunho: e.cliente_mensagem_rascunho ?? null,
    status: e.status,
    pedidoId: e.pedido_id ?? null,
    versaoEsperada: atual?.versao ?? 0,
  });
  return montarRascunho(ctx, {
    chave: 'atendimento',
    actionType: atual ? 'atendimento.alterar' : 'atendimento.registrar',
    objetoTipo: 'cliente',
    objetoId: e.cliente_id,
    expectedVersion: atual?.versao ?? 0,
    antes: null,
    depois: dados,
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'atendimento.salvar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: [
      'Registro manual do atendimento. O rascunho de mensagem fica guardado e NUNCA é enviado pelo sistema.',
    ],
  });
}

/**
 * D10: configuração descritiva da empresa (Planner, `propor_prazo`). Só PROPÕE. Campo omitido mantém o
 * valor atual; texto/lista vazios limpam. Sem campos financeiros nem regras de negócio.
 */
export async function proporEmpresaConfig(
  ctx: ContextoGuardiao,
  e: EmpresaConfigEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('propor_prazo');
  const atual = await ctx.memoria.empresaConfig(e.dominio);
  const bloqueios = await alteracao(
    atual,
    atual ? 'x' : undefined,
    e.versao_esperada,
    'Configuração',
  );
  if (!atual && e.versao_esperada !== undefined)
    bloqueios.push('Domínio ainda não configurado: não informe versão esperada.');
  const antigo = (atual ? JSON.parse(atual.dados) : {}) as Record<string, unknown>;
  const novo: Record<string, unknown> = { ...antigo };
  for (const campo of CAMPOS_EMPRESA[e.dominio]) {
    const v = (e as Record<string, unknown>)[campo];
    if (v === undefined) continue;
    if (v === '' || (Array.isArray(v) && v.length === 0)) delete novo[campo];
    else novo[campo] = v;
  }
  const dados = { dominio: e.dominio, versaoEsperada: atual?.versao ?? 0, dados: novo };
  return montarRascunho(ctx, {
    chave: 'empresa_config',
    actionType: atual ? 'empresa.alterar_configuracao' : 'empresa.configurar',
    objetoTipo: 'empresa_config',
    objetoId: e.dominio,
    expectedVersion: atual?.versao ?? 0,
    antes: atual ? { dominio: e.dominio, ...antigo } : null,
    depois: { dominio: e.dominio, ...novo },
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'empresa_config.salvar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: [
      'Configuração descritiva: não altera preços, custos, estoque nem regras financeiras aprovadas.',
    ],
  });
}

/**
 * D06: modelo de resposta rápida (Mensageiro, `propor_cliente`). Só PROPÕE; nada é enviado. Variáveis
 * limitadas às autorizadas (validadas no esquema). Criar: título + texto; alterar: `resposta_id`.
 */
export async function proporRespostaRapida(
  ctx: ContextoGuardiao,
  e: RespostaRapidaEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('propor_cliente');
  const atual = e.resposta_id ? await ctx.memoria.respostaRapida(e.resposta_id) : null;
  const bloqueios = await alteracao(
    atual,
    e.resposta_id ? 'x' : undefined,
    e.versao_esperada,
    'Resposta rápida',
  );
  if (e.resposta_id && !atual) bloqueios.push('Resposta rápida inexistente nesta empresa.');
  const titulo = e.titulo ?? atual?.titulo ?? '';
  if (!e.resposta_id) {
    const igual = await ctx.memoria.respostaRapidaPorTitulo(titulo);
    if (igual) bloqueios.push('Já existe uma resposta rápida com este título.');
  }
  const dados = {
    id: atual?.id ?? crypto.randomUUID(),
    versaoEsperada: atual?.versao ?? 0,
    titulo,
    texto: e.texto ?? atual?.texto ?? '',
    canal: e.canal ?? (atual?.canal as string | null | undefined) ?? null,
    ativa: e.ativa === undefined ? (atual ? atual.ativa === 1 : true) : e.ativa,
  };
  return montarRascunho(ctx, {
    chave: 'resposta_rapida',
    actionType: atual ? 'resposta_rapida.alterar' : 'resposta_rapida.criar',
    objetoTipo: 'resposta_rapida',
    objetoId: dados.id,
    expectedVersion: atual?.versao ?? 0,
    antes: atual ?? null,
    depois: dados,
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'resposta_rapida.salvar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: ['Modelo de texto: nada é enviado a ninguém. Variáveis só as autorizadas.'],
  });
}

/**
 * Limite de sugestão automática (Mensageiro, `propor_cliente`). Só PROPÕE. Sem limite a regra fica
 * inativa; definir/alterar/desativar passa pela Central. Nenhum valor padrão é sugerido aqui.
 */
export async function proporLimiteAutomacao(
  ctx: ContextoGuardiao,
  e: LimiteAutomacaoEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('propor_cliente');
  const atual = await ctx.memoria.limiteAutomacao(e.chave);
  const bloqueios: string[] = [];
  if (!atual && e.acao === 'desativar') bloqueios.push('Este limite já está desativado.');
  if (!atual && e.versao_esperada !== undefined)
    bloqueios.push('Limite ainda não definido: não informe versão esperada.');
  if (atual && e.versao_esperada !== atual.versao)
    bloqueios.push(
      `Versão desatualizada (atual ${atual.versao}): informe versao_esperada=${atual.versao} depois de conferir.`,
    );
  const dados = {
    chave: e.chave,
    acao: e.acao,
    valor: e.acao === 'definir' ? (e.valor ?? null) : null,
    versaoEsperada: atual?.versao ?? 0,
  };
  return montarRascunho(ctx, {
    chave: 'limite_automacao',
    actionType: e.acao === 'definir' ? 'automacao.definir_limite' : 'automacao.desativar_limite',
    objetoTipo: 'limite_automacao',
    objetoId: e.chave,
    expectedVersion: atual?.versao ?? 0,
    antes: atual ?? null,
    depois: dados,
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'limite_automacao.salvar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: ['Só configuração: nada é enviado nem publicado. Sem limite, a regra fica inativa.'],
  });
}
