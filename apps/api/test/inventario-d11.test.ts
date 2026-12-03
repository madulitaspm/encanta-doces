/** D11 — inventário físico guiado: abrir → contar → encerrar → ajustes só após aprovação. FICTÍCIO. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';
import { bloqueios, cenarioProduto, um } from './apoio-02c';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const saldo = async (id: string) =>
  (await um<{ s: number }>(m, `SELECT saldo_milesimos AS s FROM lotes WHERE id = ?`, id)).s;

async function aberto() {
  const x = await cenarioProduto(m, 10);
  const lote = (await um<{ id: string }>(m, `SELECT id FROM lotes WHERE item_tipo = 'produto'`)).id;
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, { tipo: 'inventario_abertura', observacao: 'Contagem fictícia' }),
  );
  const inv = (await um<{ id: string }>(m, `SELECT id FROM inventarios`)).id;
  return { x, lote, inv };
}

const registrarContagem = (inv: string, lote: string, quantidade: string) =>
  enviarEProcessar(m, {
    tipo: 'inventario_contagem',
    inventario_id: inv,
    itens: [
      {
        lote_id: lote,
        quantidade,
        unidade: 'un',
        justificativa: 'Contagem fictícia',
        evidencia: 'Foto fictícia',
      },
    ],
  });
const registrarPerda = (lote: string) =>
  enviarEProcessar(m, {
    tipo: 'perda',
    lote_id: lote,
    quantidade: '1',
    unidade: 'un',
    evidencia: 'Registro fictício',
    motivo: 'Quebra fictícia',
  });

describe('D11 — inventário guiado', () => {
  it('abertura guarda retrato imutável sem mexer no saldo; só um inventário aberto', async () => {
    const { lote, inv } = await aberto();
    expect(await m.contar('inventario_base', `inventario_id = '${inv}'`)).toBeGreaterThan(0);
    expect(await saldo(lote)).toBe(10_000);
    const segundo = await enviarEProcessar(m, { tipo: 'inventario_abertura' });
    expect(bloqueios(segundo, 'inventario.abrir')).toMatch(/aberto/);
    await expect(m.db.prepare(`DELETE FROM inventario_base`).run()).rejects.toThrow(
      /INVENTARIO_IMUTAVEL/,
    );
  });

  it('divergência exige justificativa e evidência; com elas, o ajuste só vale após aprovação', async () => {
    const { lote, inv } = await aberto();
    // contagem sem justificativa → encerramento bloqueado
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'inventario_contagem',
        inventario_id: inv,
        itens: [{ lote_id: lote, quantidade: '8', unidade: 'un' }],
      }),
    );
    const sem = await enviarEProcessar(m, { tipo: 'inventario_encerramento', inventario_id: inv });
    expect(bloqueios(sem, 'inventario.encerrar')).toMatch(/justificativa e evidência/);
    // recontagem com justificativa/evidência (nova linha; a anterior é preservada)
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'inventario_contagem',
        inventario_id: inv,
        itens: [
          {
            lote_id: lote,
            quantidade: '8',
            unidade: 'un',
            justificativa: 'Duas unidades quebradas',
            evidencia: 'Foto fictícia',
          },
        ],
      }),
    );
    expect(await m.contar('inventario_contagens')).toBe(2);
    const g = await enviarEProcessar(m, { tipo: 'inventario_encerramento', inventario_id: inv });
    expect(g.propostas.map((p) => p.action_type).sort()).toEqual([
      'estoque.ajuste_negativo',
      'inventario.encerrar',
    ]);
    expect(await saldo(lote)).toBe(10_000); // nada muda antes da aprovação
    await aprovarGrupo(m, g);
    expect(await saldo(lote)).toBe(8_000);
    const d = await m.json<{
      divergencias_registradas: { ajuste_aplicado: number; diferenca_milesimos: number }[];
      inventario: { estado: string };
    }>('GET', `/api/estoque/inventarios/${inv}`);
    expect(d.corpo.inventario.estado).toBe('encerrado');
    expect(d.corpo.divergencias_registradas[0]).toMatchObject({
      diferenca_milesimos: -2000,
      ajuste_aplicado: 1,
    });
  });

  it('lote não contado não vira zero; zero contado é divergência real; unidade incompatível é bloqueada', async () => {
    const { lote, inv } = await aberto();
    const inval = await enviarEProcessar(m, {
      tipo: 'inventario_contagem',
      inventario_id: inv,
      itens: [{ lote_id: lote, quantidade: '1', unidade: 'kg' }],
    });
    expect(bloqueios(inval, 'inventario.contar')).toMatch(/incompatível/);
    const det = await m.json<{ lotes: { situacao: string }[] }>(
      'GET',
      `/api/estoque/inventarios/${inv}`,
    );
    expect(det.corpo.lotes.every((l) => l.situacao === 'nao_contado')).toBe(true);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'inventario_contagem',
        inventario_id: inv,
        itens: [
          {
            lote_id: lote,
            quantidade: '0',
            unidade: 'un',
            justificativa: 'Lote não encontrado',
            evidencia: 'Conferência fictícia',
            destino: 'perda',
          },
        ],
      }),
    );
    const g = await enviarEProcessar(m, { tipo: 'inventario_encerramento', inventario_id: inv });
    expect(g.propostas.map((p) => p.action_type)).toContain('estoque.perda');
  });

  it('após movimento, a recontagem usa a nova referência sem alterar o retrato de abertura', async () => {
    const { lote, inv } = await aberto();
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'inventario_contagem',
        inventario_id: inv,
        itens: [
          {
            lote_id: lote,
            quantidade: '7',
            unidade: 'un',
            justificativa: 'Contagem fictícia',
            evidencia: 'Foto fictícia',
          },
        ],
      }),
    );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'perda',
        lote_id: lote,
        quantidade: '1',
        unidade: 'un',
        evidencia: 'Registro fictício',
        motivo: 'Quebra fictícia',
      }),
    );
    const g = await enviarEProcessar(m, { tipo: 'inventario_encerramento', inventario_id: inv });
    expect(g.propostas.map((p) => p.action_type)).toEqual(['inventario.encerrar']);
    await aprovarGrupo(m, await registrarContagem(inv, lote, '7'));
    const detalhe = await m.json<{
      lotes: {
        lote_id: string;
        saldo_milesimos: number;
        situacao: string;
        contagem: { saldo_referencia_milesimos: number };
      }[];
    }>('GET', `/api/estoque/inventarios/${inv}`);
    expect(detalhe.corpo.lotes.find((l) => l.lote_id === lote)).toMatchObject({
      saldo_milesimos: 10_000,
      contagem: { saldo_referencia_milesimos: 9_000 },
      situacao: 'divergente',
    });
    const atual = await enviarEProcessar(m, {
      tipo: 'inventario_encerramento',
      inventario_id: inv,
    });
    expect(atual.propostas.map((p) => p.action_type).sort()).toEqual([
      'estoque.ajuste_negativo',
      'inventario.encerrar',
    ]);
    expect(await saldo(lote)).toBe(9_000);
    await aprovarGrupo(m, atual);
    expect(await saldo(lote)).toBe(7_000);
  });

  it('contagem em aprovação não registra referência desatualizada quando o lote é movimentado', async () => {
    const { lote, inv } = await aberto();
    const antiga = await registrarContagem(inv, lote, '7');
    await aprovarGrupo(m, await registrarPerda(lote));
    await aprovarGrupo(m, antiga);
    expect(await m.contar('inventario_contagens')).toBe(0);
    expect(await saldo(lote)).toBe(9_000);
  });

  it('ajuste e encerramento já propostos não valem depois que outra contagem foi aprovada', async () => {
    const { lote, inv } = await aberto();
    await aprovarGrupo(m, await registrarContagem(inv, lote, '8'));
    const antiga = await enviarEProcessar(m, {
      tipo: 'inventario_encerramento',
      inventario_id: inv,
    });
    await aprovarGrupo(m, await registrarContagem(inv, lote, '9'));
    await aprovarGrupo(m, antiga);
    expect(await saldo(lote)).toBe(10_000);
    expect(await m.contar('inventarios', "estado = 'aberto'")).toBe(1);
    expect(await m.contar('inventario_divergencias')).toBe(0);
  });
  it('movimento posterior à apuração bloqueia um encerramento ainda pendente', async () => {
    const { lote, inv } = await aberto();
    await aprovarGrupo(m, await registrarContagem(inv, lote, '10'));
    const antiga = await enviarEProcessar(m, {
      tipo: 'inventario_encerramento',
      inventario_id: inv,
    });
    await aprovarGrupo(m, await registrarPerda(lote));
    await aprovarGrupo(m, antiga);
    expect(await saldo(lote)).toBe(9_000);
    expect(await m.contar('inventarios', "estado = 'aberto'")).toBe(1);
  });
});
