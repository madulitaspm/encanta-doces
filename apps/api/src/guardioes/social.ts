import type { SocialEntrada } from '@encanta/schemas';
import type { PropostaRascunho } from '../central/tipos';
import type { ContextoGuardiao } from './contexto';
import { montarRascunho } from './rascunho';
import { impressaoPublicacao } from '../social/hash';
import { instanteLocal } from '../social/tempo';

/**
 * M01–M14: o Feiticeiro (`propor_conteudo`) só PROPÕE. Aprovar a proposta aprova a versão exata da
 * publicação; quem publica é a fila (Cron), nunca o Guardião. Integrações externas seguem desativadas.
 */
export async function proporSocial(
  ctx: ContextoGuardiao,
  e: SocialEntrada,
  agora: number = Date.now(),
): Promise<PropostaRascunho> {
  ctx.usar('propor_conteudo');
  const m = ctx.memoria;
  const bloqueios: string[] = [];
  const exige = (campo: unknown, nome: string) => {
    if (campo === undefined || campo === '') bloqueios.push(`${nome} é obrigatório nesta ação.`);
  };
  const id = crypto.randomUUID();
  let dados: Record<string, unknown> = {};
  let antes: unknown = null;
  let objetoId = id;
  let actionType = `social.${e.acao}`;
  const premissas = [
    'Integrações externas desativadas: a publicação roda só no modo simulado até autorização específica.',
  ];

  if (e.acao === 'conta') {
    exige(e.plataforma, 'plataforma');
    exige(e.nome, 'nome');
    dados = { id, plataforma: e.plataforma, nome: e.nome, modo: 'simulado' };
  } else if (e.acao === 'agendar') {
    exige(e.conteudo_id, 'conteudo_id');
    exige(e.conta_id, 'conta_id');
    exige(e.data, 'data');
    exige(e.hora, 'hora');
    const conteudo = e.conteudo_id ? await m.conteudoPorId(e.conteudo_id) : null;
    const conta = e.conta_id ? await m.socialContaPorId(e.conta_id) : null;
    if (e.conteudo_id && !conteudo) bloqueios.push('Conteúdo inexistente nesta empresa.');
    if (e.conta_id && !conta) bloqueios.push('Conta inexistente nesta empresa.');
    if (conta && conta.ativa !== 1) bloqueios.push('Conta desativada.');
    let legenda = '';
    let material: Record<string, unknown> | null = null;
    if (conteudo) {
      if (conteudo.categoria !== 'publicacao')
        bloqueios.push('Só publicações (não campanhas) são agendadas.');
      if (['cancelado', 'publicado'].includes(String(conteudo.status)))
        bloqueios.push('Conteúdo cancelado ou já publicado.');
      legenda = typeof conteudo.legenda === 'string' ? conteudo.legenda.trim() : '';
      if (!legenda) bloqueios.push('O conteúdo não tem legenda aprovada para publicar.');
      if (conta && String(conteudo.plataforma).trim().toLowerCase() !== conta.plataforma)
        bloqueios.push('A plataforma do conteúdo difere da plataforma da conta.');
    }
    if (conta?.plataforma === 'whatsapp')
      bloqueios.push('WhatsApp Business não publica conteúdo: use a central de mensagens.');
    if (e.material_id) {
      material = await m.materialPorId(e.material_id);
      if (!material) bloqueios.push('Material inexistente nesta empresa.');
      else if (material.natureza !== 'aprovado' || material.status !== 'ativo' || !material.sha256)
        bloqueios.push('Só um ativo aprovado e ativo (com hash) pode acompanhar a publicação.');
    } else if (conta?.plataforma === 'instagram') {
      bloqueios.push('Instagram exige uma mídia aprovada.');
    }
    let agendadaPara = 0;
    if (e.data && e.hora) {
      const t = instanteLocal(e.data, e.hora, await m.fusoDaEmpresa());
      if (t === null) bloqueios.push('Data ou hora inválida.');
      else if (t <= agora) bloqueios.push('O horário precisa estar no futuro.');
      else agendadaPara = t;
    }
    if (e.conteudo_id && e.conta_id && (await m.socialPublicacaoAtiva(e.conteudo_id, e.conta_id)))
      bloqueios.push(
        'Já existe publicação ativa deste conteúdo nesta conta (duplicidade evitada).',
      );
    if (!bloqueios.length && conteudo && conta) {
      const materialSha = material ? String(material.sha256) : null;
      dados = {
        id,
        conteudoId: conteudo.id,
        conteudoVersao: conteudo.versao,
        contaId: conta.id,
        plataforma: conta.plataforma,
        legenda,
        materialId: material ? material.id : null,
        materialSha256: materialSha,
        materialVersao: material ? material.versao : null,
        agendadaPara,
        hash: await impressaoPublicacao({
          conteudoId: String(conteudo.id),
          conteudoVersao: conteudo.versao,
          contaId: String(conta.id),
          plataforma: String(conta.plataforma),
          legenda,
          materialSha256: materialSha,
          agendadaPara,
        }),
      };
      premissas.push(
        'Aprovar esta proposta aprova exatamente esta legenda, mídia, conta, plataforma e horário. Qualquer mudança exige nova proposta.',
      );
    }
  } else {
    exige(e.publicacao_id, 'publicacao_id');
    exige(e.motivo, 'motivo');
    if (e.acao === 'resolver') exige(e.resultado, 'resultado');
    const pub = e.publicacao_id ? await m.socialPublicacaoPorId(e.publicacao_id) : null;
    if (e.publicacao_id && !pub) bloqueios.push('Publicação inexistente nesta empresa.');
    if (pub) {
      objetoId = String(pub.id);
      antes = { estado: pub.estado };
      if (e.acao === 'cancelar' && pub.estado !== 'agendada')
        bloqueios.push('Só uma publicação ainda agendada pode ser cancelada.');
      if (e.acao === 'resolver' && !['incerta', 'requer_intervencao'].includes(String(pub.estado)))
        bloqueios.push('Só um resultado incerto ou que exige intervenção pode ser resolvido.');
      dados = { id: pub.id, motivo: e.motivo, resultado: e.resultado ?? null };
      if (e.acao === 'resolver')
        premissas.push('Confirme olhando a própria rede: o sistema não repete a publicação.');
    }
  }

  return montarRascunho(ctx, {
    chave: 'social',
    actionType,
    objetoTipo: 'social',
    objetoId,
    expectedVersion: 0,
    antes,
    depois: bloqueios.length ? null : dados,
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'social.salvar', obrigatorio: true, dados: { acao: e.acao, ...dados } }],
    dependencias: [],
    premissas,
  });
}
