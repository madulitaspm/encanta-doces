/** F02: formatos (carrossel, reels, story, vídeo) e mídias ordenadas presas por hash à versão aprovada. FICTÍCIO. */
import { afterEach, describe, expect, it } from 'vitest';
import { adaptadorSimulado, type AdaptadorSimulado } from '../src/social/adaptadores';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';

let m: Mundo;
let ad: AdaptadorSimulado;
afterEach(async () => m.fechar());

const H = (c: string) => c.repeat(64);
async function preparar() {
  ad = adaptadorSimulado();
  m = await criarMundo({ SOCIAL_MODO: 'simulado' }, {}, ad);
  const ok = async (e: Record<string, unknown>) => aprovarGrupo(m, await enviarEProcessar(m, e));
  await ok({ tipo: 'social', acao: 'conta', plataforma: 'instagram', nome: 'Conta fictícia' });
  await ok({
    tipo: 'conteudo',
    categoria: 'publicacao',
    titulo: 'Post fictício',
    plataforma: 'instagram',
    formato: 'carrossel',
    data_prevista: '2027-03-20',
    legenda: 'Legenda aprovada fictícia',
    status: 'aprovado',
  });
  const arquivos: [string, string, string][] = [
    ['a', 'webp', 'a'],
    ['b', 'png', 'b'],
    ['c', 'jpg', 'c'],
    ['v', 'mp4', 'd'],
  ];
  for (const [nome, fmt, h] of arquivos)
    await ok({
      tipo: 'material',
      categoria: 'arte',
      natureza: 'aprovado',
      nome: `Mídia ${nome}`,
      localizacao: `assets/${nome}.${fmt}`,
      sha256: H(h),
      formato_arquivo: fmt.toUpperCase(),
      status: 'ativo',
    });
  const conta = (await m.json<{ contas: { id: string }[] }>('GET', '/api/social/contas')).corpo
    .contas[0]!.id;
  const conteudo = (await m.json<{ conteudos: { id: string }[] }>('GET', '/api/conteudos')).corpo
    .conteudos[0]!.id;
  const mats = (
    await m.json<{ materiais: { id: string; nome: string }[] }>('GET', '/api/materiais')
  ).corpo.materiais;
  const id = (n: string) => mats.find((x) => x.nome === `Mídia ${n}`)!.id;
  return { conta, conteudo, a: id('a'), b: id('b'), c: id('c'), v: id('v') };
}
const agendar = (x: { conta: string; conteudo: string }, extra: Record<string, unknown>) => ({
  tipo: 'social',
  acao: 'agendar',
  conteudo_id: x.conteudo,
  conta_id: x.conta,
  data: '2027-03-20',
  hora: '10:00',
  ...extra,
});
const irAte = () => (m.relogio.agora = Date.parse('2027-03-20T14:00:00Z'));

describe('F02 — formatos e mídias', () => {
  it('carrossel de 3 imagens: aprovado uma vez, publicado na ordem aprovada com os hashes', async () => {
    const x = await preparar();
    await aprovarGrupo(
      m,
      await enviarEProcessar(
        m,
        agendar(x, { formato: 'carrossel', materiais_ids: [x.c, x.a, x.b] }),
      ),
    );
    const l = (
      await m.json<{ publicacoes: { formato: string; total_midias: number }[] }>(
        'GET',
        '/api/social/publicacoes',
      )
    ).corpo.publicacoes;
    expect(l[0]).toMatchObject({ formato: 'carrossel', total_midias: 3 });
    irAte();
    await m.cron(3);
    await m.cron(3);
    expect(ad.chamadas).toHaveLength(1);
    expect(ad.chamadas[0]).toMatchObject({
      formato: 'carrossel',
      midiasSha256: [H('c'), H('a'), H('b')],
    });
  });

  it('a ordem e o formato fazem parte da versão aprovada (hashes diferentes)', async () => {
    const x = await preparar();
    const g1 = await enviarEProcessar(
      m,
      agendar(x, { formato: 'carrossel', materiais_ids: [x.a, x.b] }),
    );
    const g2 = await enviarEProcessar(
      m,
      agendar(x, { formato: 'carrossel', materiais_ids: [x.b, x.a] }),
    );
    const hash = (g: typeof g1) =>
      JSON.stringify((g.propostas[0] as unknown as { depois: unknown }).depois);
    expect(hash(g1)).not.toEqual(hash(g2));
  });

  it('bloqueia combinações inválidas', async () => {
    const x = await preparar();
    const bl = async (extra: Record<string, unknown>) =>
      (await enviarEProcessar(m, agendar(x, extra))).propostas[0]!.bloqueios.join(' | ');
    expect(await bl({ formato: 'carrossel', materiais_ids: [x.a] })).toMatch(/2 a 10 imagens/);
    expect(await bl({ formato: 'carrossel', materiais_ids: [x.a, x.v] })).toMatch(/2 a 10 imagens/);
    expect(await bl({ formato: 'reels', materiais_ids: [x.a] })).toMatch(/exatamente um vídeo/);
    expect(await bl({ formato: 'imagem', materiais_ids: [x.a, x.b] })).toMatch(/única mídia/);
    expect(await bl({ formato: 'imagem', materiais_ids: [x.a, x.a] })).toMatch(/repetida/);
    expect(await bl({ material_id: x.a, materiais_ids: [x.b] })).toMatch(/não os dois/);
    expect(await bl({ formato: 'story' })).toMatch(/exige uma mídia/);
  });

  it('reels com vídeo aprovado é publicado; mídia arquivada depois da aprovação impede a publicação', async () => {
    const x = await preparar();
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, agendar(x, { formato: 'reels', materiais_ids: [x.v] })),
    );
    await m.db.prepare(`UPDATE materiais SET status = 'arquivado' WHERE id = ?`).bind(x.v).run();
    irAte();
    await m.cron(3);
    expect(ad.chamadas).toHaveLength(0);
    const p = (
      await m.json<{ publicacoes: { estado: string }[] }>('GET', '/api/social/publicacoes')
    ).corpo.publicacoes[0]!;
    expect(p.estado).toBe('falhou');
  });

  it('o banco recusa alterar formato ou mídias da versão aprovada', async () => {
    const x = await preparar();
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, agendar(x, { formato: 'carrossel', materiais_ids: [x.a, x.b] })),
    );
    await expect(
      m.db.prepare(`UPDATE social_publicacoes SET formato = 'imagem'`).run(),
    ).rejects.toThrow(/VERSAO_APROVADA_IMUTAVEL/);
    await expect(
      m.db.prepare(`UPDATE social_publicacao_midias SET ordem = 3`).run(),
    ).rejects.toThrow(/VERSAO_APROVADA_IMUTAVEL/);
    await expect(m.db.prepare(`DELETE FROM social_publicacao_midias`).run()).rejects.toThrow(
      /HISTORICO_IMUTAVEL/,
    );
  });
});
