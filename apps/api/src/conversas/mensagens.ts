import type { PrincipalUsuario } from '../auth/rbac';
import { ErroCentral } from '../central/tipos';
import { instrucaoEnfileirar } from '../engine/tarefas';
import { registrarEntrada } from '../entradas/servico';

/** Usado pelas salas e pela Tábula. Mensagem, entrada e tarefa nascem na mesma transação. */
export async function enviarMensagemConversa(
  db: D1Database,
  usuario: PrincipalUsuario,
  conv: { id: string; sala: string },
  b: { texto: string; chave_idempotencia?: string | undefined },
  agentes: boolean,
  agora: number,
) {
  const idMsg = crypto.randomUUID();
  const respostaId = crypto.randomUUID();
  const agente = (): D1PreparedStatement[] =>
    agentes
      ? [
          db
            .prepare(
              `INSERT INTO agente_respostas (id, empresa_id, conversa_id, mensagem_id, usuario_id, guardiao, estado, criado_em, atualizado_em)
               VALUES (?, ?, ?, ?, ?, ?, 'pendente', ?, ?)`,
            )
            .bind(
              respostaId,
              usuario.empresaId,
              conv.id,
              idMsg,
              usuario.id,
              conv.sala,
              agora,
              agora,
            ),
          instrucaoEnfileirar(
            db,
            {
              id: crypto.randomUUID(),
              tipo: 'agente.responder',
              payload: { respostaId },
              chaveDedupe: `agente:${respostaId}`,
              empresaId: usuario.empresaId,
            },
            agora,
          ),
        ]
      : [];
  const inserir = (entradaId: string) =>
    db
      .prepare(
        `INSERT INTO mensagens (id, empresa_id, conversa_id, autor_id, conteudo, entrada_id, chave_idempotencia, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        idMsg,
        usuario.empresaId,
        conv.id,
        usuario.id,
        b.texto,
        entradaId,
        b.chave_idempotencia ?? null,
        agora,
      );
  // A018-03: a ENTRADA e a MENSAGEM são gravadas na MESMA transação (nada de entrada órfã) e a
  // chave de repetição vale para o par. Duas requisições simultâneas com a mesma chave: uma
  // grava, a outra é reconhecida como reenvio (e recupera a mensagem se ela faltasse).
  let e: Awaited<ReturnType<typeof registrarEntrada>> | null = null;
  for (let tentativa = 0; tentativa < 3 && e === null; tentativa++) {
    try {
      e = await registrarEntrada(
        db,
        usuario,
        {
          tipo: 'texto',
          texto: b.texto,
          ...(agentes ? { semInterpretar: true } : {}),
          ...(b.chave_idempotencia
            ? { chave_idempotencia: `${conv.id}:${b.chave_idempotencia}` }
            : {}),
        },
        agora,
        (entradaId) => [inserir(entradaId), ...agente()],
      );
    } catch (x) {
      if (!(x instanceof ErroCentral) || x.codigo !== 'CONCORRENCIA' || tentativa === 2) throw x;
    }
  }
  if (e === null) throw new ErroCentral(409, 'CONCORRENCIA');
  if (e.reenvio) {
    // Mesma chave: a mensagem já existe (ou é recuperada agora, sem duplicar).
    await db
      .prepare(
        `INSERT OR IGNORE INTO mensagens (id, empresa_id, conversa_id, autor_id, conteudo, entrada_id, chave_idempotencia, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        idMsg,
        usuario.empresaId,
        conv.id,
        usuario.id,
        b.texto,
        e.entrada_id,
        b.chave_idempotencia ?? null,
        agora,
      )
      .run();
    const m = await db
      .prepare(`SELECT id FROM mensagens WHERE empresa_id = ? AND entrada_id = ?`)
      .bind(usuario.empresaId, e.entrada_id)
      .first<{ id: string }>();
    if (!m) throw new ErroCentral(409, 'CONCORRENCIA');
    return { mensagem_id: m.id, entrada_id: e.entrada_id, reenvio: true } as const;
  }
  return { mensagem_id: idMsg, entrada_id: e.entrada_id, reenvio: false } as const;
}
