import type { SocialEntrada } from '@encanta/schemas';
import type { PropostaRascunho } from '../central/tipos';
import type { ContextoGuardiao } from './contexto';
import { montarRascunho } from './rascunho';
import { impressaoPublicacao } from '../social/hash';
import { instanteLocal } from '../social/tempo';

const tipoDeMidia = (f: unknown): 'imagem' | 'video' | null =>
  ['jpg', 'jpeg', 'png', 'webp'].includes(String(f ?? '').toLowerCase())
    ? 'imagem'
    : ['mp4', 'mov'].includes(String(f ?? '').toLowerCase())
      ? 'video'
      : null;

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
  const actionType = `social.${e.acao}`;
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
    const midias: { id: string; sha256: string; versao: number }[] = [];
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
    // F02: formato e mídias ordenadas. `material_id` (uma imagem) segue valendo; os dois juntos, não.
    const formato = e.formato ?? 'imagem';
    if (e.material_id && e.materiais_ids)
      bloqueios.push('Informe `material_id` ou `materiais_ids`, não os dois.');
    const ids = e.materiais_ids ?? (e.material_id ? [e.material_id] : []);
    if (new Set(ids).size !== ids.length) bloqueios.push('Há mídia repetida na lista.');
    const tipos: string[] = [];
    for (const mid of ids) {
      const mat = await m.materialPorId(mid);
      if (!mat) bloqueios.push('Material inexistente nesta empresa.');
      else if (mat.natureza !== 'aprovado' || mat.status !== 'ativo' || !mat.sha256)
        bloqueios.push('Só um ativo aprovado e ativo (com hash) pode acompanhar a publicação.');
      else {
        midias.push({ id: String(mat.id), sha256: String(mat.sha256), versao: Number(mat.versao) });
        const t = tipoDeMidia(mat.formato_arquivo);
        if (!t) bloqueios.push('Formato de arquivo da mídia não aceito para publicação.');
        else tipos.push(t);
      }
    }
    if (conta?.plataforma !== 'instagram' && formato === 'carrossel')
      bloqueios.push('Carrossel só está disponível no Instagram.');
    if (formato === 'carrossel' && (ids.length < 2 || tipos.includes('video')))
      bloqueios.push('Carrossel exige de 2 a 10 imagens.');
    if (formato !== 'carrossel' && ids.length > 1)
      bloqueios.push('Este formato aceita uma única mídia.');
    if (['reels', 'video'].includes(formato) && (ids.length !== 1 || tipos[0] !== 'video'))
      bloqueios.push('Reels e vídeo exigem exatamente um vídeo.');
    if (['imagem'].includes(formato) && tipos.includes('video'))
      bloqueios.push('Formato imagem não aceita vídeo.');
    if (!ids.length && conta?.plataforma === 'instagram')
      bloqueios.push('Instagram exige uma mídia aprovada.');
    else if (!ids.length && ['story', 'reels', 'video'].includes(formato))
      bloqueios.push('Este formato exige mídia aprovada.');
    material = midias[0]
      ? { id: midias[0].id, sha256: midias[0].sha256, versao: midias[0].versao }
      : null;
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
        formato,
        midias,
        agendadaPara,
        hash: await impressaoPublicacao({
          conteudoId: String(conteudo.id),
          conteudoVersao: conteudo.versao,
          contaId: String(conta.id),
          plataforma: String(conta.plataforma),
          legenda,
          materialSha256: materialSha,
          agendadaPara,
          formato,
          midiasSha256: midias.map((x) => x.sha256),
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
