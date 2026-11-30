// Semeia um mundo FICTÍCIO de exemplo no ambiente de teste, só pelas rotas reais da API
// (entrada → Central de Aprovações → decisão → execução). Nada de dado real; nomes marcados "fictício".
// Deixa de PROPÓSITO algumas propostas pendentes para a proprietária praticar a aprovação.
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const hojeSP = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const somaDias = (d, n) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

export async function semearMundoDeExemplo(base, codigoDeAcesso = null) {
  // No modo de rede local toda requisição exige o cookie do código de acesso desta sessão.
  let cookie = null;
  if (codigoDeAcesso) {
    const e = await fetch(`${base}/api/teste/entrar?codigo=${codigoDeAcesso}`, {
      redirect: 'manual',
    });
    cookie = e.headers.get('set-cookie')?.split(';')[0] ?? null;
    if (!cookie) throw new Error('o código de acesso da sessão não foi aceito');
  }
  const chamar = async (rota, usuario = 'dev-proprietaria', metodo = 'GET', corpo) => {
    const r = await fetch(base + rota, {
      method: metodo,
      headers: {
        'x-dev-usuario': usuario,
        'content-type': 'application/json',
        ...(cookie ? { cookie } : {}),
      },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    });
    return { status: r.status, corpo: await r.json().catch(() => null) };
  };
  const processar = async (n = 4) => {
    for (let i = 0; i < n; i++) {
      await fetch(`${base}/__scheduled?cron=*/10+*+*+*+*`).catch(() => {});
      await dorme(500);
    }
  };
  const enviar = async (conteudo, usuario = 'dev-proprietaria') => {
    const r = await chamar('/api/entradas', usuario, 'POST', { tipo: 'estruturada', conteudo });
    if (r.status !== 202 && r.status !== 200)
      throw new Error(`entrada recusada (${r.status}) ${JSON.stringify(r.corpo)}`);
    await processar(4);
    const e = await chamar(`/api/entradas/${r.corpo.entrada_id}`, usuario);
    const grupoId = e.corpo?.grupo?.id;
    if (!grupoId) throw new Error(`a entrada não gerou propostas: ${JSON.stringify(e.corpo)}`);
    return (await chamar(`/api/aprovacoes/grupos/${grupoId}`)).corpo;
  };
  const aprovar = async (grupo) => {
    const lote = grupo.propostas
      .filter(
        (p) => p.individual === 0 && p.estado_decisao === 'pendente' && p.bloqueios.length === 0,
      )
      .map((p) => ({ id: p.id, versao: p.versao }));
    if (lote.length) {
      const r = await chamar('/api/aprovacoes/lote', 'dev-proprietaria', 'POST', {
        propostas: lote,
      });
      if (r.status !== 200)
        throw new Error(`aprovação em lote recusada (${r.status}) ${JSON.stringify(r.corpo)}`);
      await processar(4);
    }
    for (const p of grupo.propostas.filter((x) => x.individual === 1)) {
      const d = (await chamar(`/api/aprovacoes/propostas/${p.id}`)).corpo.proposta;
      const r = await chamar(
        `/api/aprovacoes/propostas/${p.id}/decisao`,
        'dev-proprietaria',
        'POST',
        {
          acao: 'aprovar',
          versao: d.versao,
        },
      );
      if (r.status !== 200)
        throw new Error(`decisão recusada (${r.status}) ${JSON.stringify(r.corpo)}`);
      await processar(4);
    }
  };
  const fluxo = async (c) => aprovar(await enviar(c));

  const jaTem = (await chamar('/api/compromissos')).corpo?.compromissos?.some((c) =>
    String(c.descricao ?? '').startsWith('Conferir as etiquetas'),
  );
  if (jaTem) {
    console.log(
      'Os dados de exemplo já existem neste banco. Para recomeçar: "zerar" e "preparar".',
    );
    return;
  }

  const hoje = hojeSP();
  const ins = {
    leite: 'Leite condensado (fictício)',
    choco: 'Chocolate em pó 50% (fictício)',
    creme: 'Creme de leite (fictício)',
    manteiga: 'Manteiga (fictício)',
    coco: 'Coco ralado (fictício)',
    pote: 'Pote 200 ml (fictício)',
  };
  const etapa = (m) => console.log(`  • ${m}`);
  console.log('Criando a empresa de exemplo (dados FICTÍCIOS)…');

  etapa('parâmetros de custo (valor da hora)');
  await fluxo({ tipo: 'parametros', valor_hora_centavos: 2500 });

  etapa('receita "Brigadeiro de colher" e preços dos insumos');
  await fluxo({
    tipo: 'receita',
    nome: 'Brigadeiro de colher (fictício)',
    produto: { nome: 'Brigadeiro de colher (fictício)' },
    preparo:
      'Cozinhar leite condensado, chocolate e manteiga até o ponto; envasar. (texto fictício)',
    rendimento_unidades: 12,
    tempo_minutos: 45,
    perda_pb: 300,
    energia_centavos: 250,
    preco_venda_centavos: 1400,
    itens: [
      { nome: ins.leite, quantidade: '2', unidade: 'un' },
      { nome: ins.choco, quantidade: '200', unidade: 'g' },
      { nome: ins.creme, quantidade: '1', unidade: 'un' },
      { nome: ins.manteiga, quantidade: '50', unidade: 'g' },
      { nome: ins.pote, quantidade: '12', unidade: 'un', tipo: 'embalagem' },
    ],
  });
  const precos = [
    [ins.leite, 600, '1', 'un'],
    [ins.choco, 2200, '1000', 'g'],
    [ins.creme, 350, '1', 'un'],
    [ins.manteiga, 4500, '1000', 'g'],
    [ins.pote, 120, '1', 'un'],
  ];
  for (const [insumo, preco, conteudo, unidade] of precos)
    await fluxo({
      tipo: 'preco_insumo',
      insumo,
      preco_centavos: preco,
      conteudo,
      unidade,
      data_referencia: hoje,
      novo_confirmado: true,
    });

  etapa('compra de insumos (entra no estoque com validade)');
  await fluxo({
    tipo: 'compra',
    fornecedor: 'Atacado Doce Mundo (fictício)',
    novo_fornecedor_confirmado: true,
    numero: '1001',
    serie: '1',
    data_compra: hoje,
    itens: [
      {
        insumo: ins.leite,
        quantidade: '24',
        unidade: 'un',
        preco_total_centavos: 14400,
        validade: somaDias(hoje, 180),
        conservacao_adequada: true,
      },
      {
        insumo: ins.choco,
        quantidade: '2000',
        unidade: 'g',
        preco_total_centavos: 4400,
        validade: somaDias(hoje, 240),
        conservacao_adequada: true,
      },
      {
        insumo: ins.creme,
        quantidade: '12',
        unidade: 'un',
        preco_total_centavos: 4200,
        validade: somaDias(hoje, 90),
        conservacao_adequada: true,
      },
      {
        insumo: ins.manteiga,
        quantidade: '1000',
        unidade: 'g',
        preco_total_centavos: 4500,
        validade: somaDias(hoje, 60),
        conservacao_adequada: true,
      },
      {
        insumo: ins.pote,
        quantidade: '60',
        unidade: 'un',
        preco_total_centavos: 7200,
        conservacao_adequada: true,
      },
    ],
  });

  etapa('contas e saldo inicial');
  await fluxo({
    tipo: 'conta_financeira',
    nome: 'Caixa da loja (fictício)',
    tipo_conta: 'caixa_fisico',
  });
  await fluxo({
    tipo: 'conta_financeira',
    nome: 'Conta Pix (fictício)',
    tipo_conta: 'conta_pagamento',
  });
  const contas = (await chamar('/api/financeiro/contas')).corpo.contas;
  const pix = contas.find((c) => c.nome === 'Conta Pix (fictício)');
  await fluxo({
    tipo: 'saldo_inicial',
    conta_id: pix.id,
    data_referencia: hoje,
    valor_centavos: 50000,
    evidencia: 'Extrato fictício de exemplo',
  });

  const rec = (await chamar('/api/memoria/receitas')).corpo.receitas.find((r) =>
    r.nome.startsWith('Brigadeiro de colher'),
  );
  const insumos = (await chamar('/api/memoria/insumos')).corpo.insumos;
  const idDe = (nome) => insumos.find((i) => i.nome === nome)?.id;

  etapa('uma produção realizada (baixa o estoque e cria lote do produto)');
  await fluxo({
    tipo: 'producao_realizada',
    receita_id: rec.id,
    unidades_produzidas: 12,
    data_fabricacao: hoje,
    validade: somaDias(hoje, 7),
    conservacao_adequada: true,
    evidencia: 'Registro fictício da produção de exemplo',
    consumos: [
      { insumo_id: idDe(ins.leite), quantidade: '2', unidade: 'un' },
      { insumo_id: idDe(ins.choco), quantidade: '200', unidade: 'g' },
      { insumo_id: idDe(ins.creme), quantidade: '1', unidade: 'un' },
      { insumo_id: idDe(ins.manteiga), quantidade: '50', unidade: 'g' },
      { insumo_id: idDe(ins.pote), quantidade: '12', unidade: 'un' },
    ],
  });

  etapa('um pedido de cliente, com recebimento e entrega');
  await fluxo({
    tipo: 'pedido',
    cliente: { nome: 'Cliente Exemplo Um (fictício)', contato: '(00) 00000-0000 (fictício)' },
    canal: 'WhatsApp (fictício)',
    data_pedido: hoje,
    data_entrega_prevista: somaDias(hoje, 1),
    modalidade: 'retirada',
    observacoes: 'Pedido de exemplo (fictício)',
    itens: [
      { produto: 'Brigadeiro de colher (fictício)', produto_id: rec.produto_id, quantidade: 4 },
    ],
  });
  const pedido = (await chamar('/api/pedidos')).corpo.pedidos[0];
  const det = (await chamar(`/api/pedidos/${pedido.id}`)).corpo;
  await fluxo({
    tipo: 'recebimento',
    conta_id: pix.id,
    data: hoje,
    valor_centavos: 5600,
    evidencia: 'Comprovante fictício de exemplo',
    pedido_id: pedido.id,
  });
  await fluxo({
    tipo: 'entrega',
    pedido_id: pedido.id,
    data_efetiva: hoje,
    evidencia: 'Retirada fictícia no balcão',
    itens: [{ pedido_item_id: det.itens[0].id, quantidade: 4 }],
  });

  etapa('PENDENTES para você praticar a aprovação');
  // 1) a equipe de Produção envia uma receita nova → fica na Central aguardando a proprietária.
  await enviar(
    {
      tipo: 'receita',
      nome: 'Beijinho de colher (fictício)',
      produto: { nome: 'Beijinho de colher (fictício)' },
      preparo: 'Cozinhar leite condensado, coco e manteiga; envasar. (texto fictício)',
      rendimento_unidades: 12,
      tempo_minutos: 40,
      perda_pb: 300,
      energia_centavos: 250,
      preco_venda_centavos: 1400,
      itens: [
        { nome: ins.leite, quantidade: '2', unidade: 'un' },
        { nome: ins.coco, quantidade: '100', unidade: 'g' },
        { nome: ins.manteiga, quantidade: '50', unidade: 'g' },
        { nome: ins.pote, quantidade: '12', unidade: 'un', tipo: 'embalagem' },
      ],
    },
    'dev-producao',
  );
  // 2) uma segunda compra e uma tarefa, também sem decisão.
  await enviar({
    tipo: 'compra',
    fornecedor: 'Atacado Doce Mundo (fictício)',
    numero: '1002',
    serie: '1',
    data_compra: hoje,
    itens: [
      {
        insumo: ins.leite,
        quantidade: '12',
        unidade: 'un',
        preco_total_centavos: 7400,
        validade: somaDias(hoje, 200),
        conservacao_adequada: true,
      },
    ],
  });
  await enviar({
    tipo: 'compromisso',
    tipo_compromisso: 'tarefa',
    descricao: 'Conferir as etiquetas dos potes (exemplo fictício)',
    prazo: somaDias(hoje, 3),
  });
  await processar(3);
  console.log(
    '\nDados de exemplo prontos (todos FICTÍCIOS). Há propostas pendentes na Central de Aprovações.',
  );
}
