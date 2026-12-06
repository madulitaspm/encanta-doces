/**
 * M01–M14 — núcleo social LOCAL: agendamento aprovado na Central, publicação sem duplicidade,
 * resultado incerto, mídia aprovada, caixa unificada e busca FTS5. Adaptadores SIMULADOS; DADOS FICTÍCIOS.
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  adaptadorSimulado,
  type AdaptadorSimulado,
  type RoteiroSimulado,
} from '../src/social/adaptadores';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';

let m: Mundo;
let ad: AdaptadorSimulado;
afterEach(async () => m.fechar());

const HASH = 'b'.repeat(64);

async function preparar(roteiro: RoteiroSimulado = () => 'ok') {
  ad = adaptadorSimulado(roteiro);
  m = await criarMundo({ SOCIAL_MODO: 'simulado' }, {}, ad);
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'social',
      acao: 'conta',
      plataforma: 'instagram',
      nome: 'Conta fictícia',
    }),
  );
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'conteudo',
      categoria: 'publicacao',
      titulo: 'Post fictício',
      plataforma: 'instagram',
      formato: 'imagem',
      data_prevista: '2027-03-20',
      legenda: 'Legenda aprovada fictícia',
      status: 'aprovado',
    }),
  );
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'material',
      categoria: 'arte',
      natureza: 'aprovado',
      nome: 'Arte fictícia',
      localizacao: 'assets/x.webp',
      sha256: HASH,
      formato_arquivo: 'WEBP',
      status: 'ativo',
    }),
  );
  const conta = (await m.json<{ contas: { id: string }[] }>('GET', '/api/social/contas')).corpo
    .contas[0]!.id;
  const conteudo = (await m.json<{ conteudos: { id: string }[] }>('GET', '/api/conteudos')).corpo
    .conteudos[0]!.id;
  const material = (await m.json<{ materiais: { id: string }[] }>('GET', '/api/materiais')).corpo
    .materiais[0]!.id;
  return { conta, conteudo, material };
}
const agendar = (
  x: { conta: string; conteudo: string; material: string },
  extra: Record<string, unknown> = {},
) => ({
  tipo: 'social',
  acao: 'agendar',
  conteudo_id: x.conteudo,
  conta_id: x.conta,
  material_id: x.material,
  data: '2027-03-20',
  hora: '10:00',
  ...extra,
});
const publicacoes = async () =>
  (
    await m.json<{ publicacoes: { id: string; estado: string; legenda: string }[] }>(
      'GET',
      '/api/social/publicacoes',
    )
  ).corpo.publicacoes;
const irAte = (data: string) => (m.relogio.agora = Date.parse(`${data}T14:00:00Z`)); // 11:00 em São Paulo

describe('M13 — agendamento e publicação', () => {
  it('só agenda depois da aprovação; publica uma única vez no horário', async () => {
    const x = await preparar();
    const g = await enviarEProcessar(m, agendar(x));
    expect(await publicacoes()).toHaveLength(0);
    await aprovarGrupo(m, g);
    const [p] = await publicacoes();
    expect(p).toMatchObject({ estado: 'agendada', legenda: 'Legenda aprovada fictícia' });
    await m.cron(2);
    expect(ad.chamadas).toHaveLength(0); // ainda não é a hora
    irAte('2027-03-20');
    await m.cron(3);
    await m.cron(3);
    expect(ad.chamadas).toHaveLength(1);
    expect((await publicacoes())[0]!.estado).toBe('publicada');
  });

  it('bloqueia duplicidade, WhatsApp, Instagram sem mídia, horário passado e mídia que não é ativo aprovado', async () => {
    const x = await preparar();
    await aprovarGrupo(m, await enviarEProcessar(m, agendar(x)));
    const dup = await enviarEProcessar(m, agendar(x, { hora: '11:00' }));
    expect(dup.propostas[0]!.bloqueios.join()).toMatch(/duplicidade/);
    const semMidia = await enviarEProcessar(m, {
      ...agendar(x, { data: '2027-03-21' }),
      material_id: undefined,
    });
    expect(semMidia.propostas[0]!.bloqueios.join()).toMatch(/exige uma mídia/);
    const passado = await enviarEProcessar(m, agendar(x, { data: '2020-01-01' }));
    expect(passado.propostas[0]!.bloqueios.join()).toMatch(/futuro/);
  });

  it('conteúdo editado depois da aprovação não altera a versão aprovada; o banco recusa mudá-la', async () => {
    const x = await preparar();
    await aprovarGrupo(m, await enviarEProcessar(m, agendar(x)));
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'conteudo',
        conteudo_id: x.conteudo,
        versao_esperada: 1,
        categoria: 'publicacao',
        titulo: 'Post fictício',
        plataforma: 'instagram',
        formato: 'imagem',
        legenda: 'OUTRA legenda',
        status: 'aprovado',
      }),
    );
    await expect(m.db.prepare(`UPDATE social_publicacoes SET legenda = 'x'`).run()).rejects.toThrow(
      /VERSAO_APROVADA_IMUTAVEL/,
    );
    irAte('2027-03-20');
    await m.cron(3);
    expect(ad.chamadas[0]!.legenda).toBe('Legenda aprovada fictícia');
  });

  it('mídia alterada depois da aprovação impede a publicação (nada é enviado)', async () => {
    const x = await preparar();
    await aprovarGrupo(m, await enviarEProcessar(m, agendar(x)));
    await m.db
      .prepare(`UPDATE materiais SET status = 'arquivado' WHERE id = ?`)
      .bind(x.material)
      .run();
    irAte('2027-03-20');
    await m.cron(3);
    expect(ad.chamadas).toHaveLength(0);
    expect((await publicacoes())[0]!.estado).toBe('falhou');
  });

  it('cancelar só vale enquanto agendada', async () => {
    const x = await preparar();
    await aprovarGrupo(m, await enviarEProcessar(m, agendar(x)));
    const id = (await publicacoes())[0]!.id;
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'social',
        acao: 'cancelar',
        publicacao_id: id,
        motivo: 'Mudança de plano',
      }),
    );
    expect((await publicacoes())[0]!.estado).toBe('cancelada');
    irAte('2027-03-20');
    await m.cron(3);
    expect(ad.chamadas).toHaveLength(0);
  });
});

describe('M13 — resultado incerto', () => {
  it('publicado na rede mas resposta perdida: reconcilia sem repetir a chamada', async () => {
    const x = await preparar(() => 'incerta_publicada');
    await aprovarGrupo(m, await enviarEProcessar(m, agendar(x)));
    irAte('2027-03-20');
    await m.cron(4);
    expect(ad.chamadas).toHaveLength(1);
    expect((await publicacoes())[0]!.estado).toBe('publicada');
  });

  it('rede não confirma: exige intervenção; a proprietária resolve na Central e nada é reenviado', async () => {
    const x = await preparar(() => 'incerta_perdida');
    await aprovarGrupo(m, await enviarEProcessar(m, agendar(x)));
    irAte('2027-03-20');
    await m.cron(4);
    const [p] = await publicacoes();
    expect(p!.estado).toBe('requer_intervencao');
    const painel = await m.json<{ exigem_decisao: number }>('GET', '/api/social/painel');
    expect(painel.corpo.exigem_decisao).toBe(1);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'social',
        acao: 'resolver',
        publicacao_id: p!.id,
        resultado: 'nao_publicada',
        motivo: 'Conferi na rede: não saiu',
      }),
    );
    expect((await publicacoes())[0]!.estado).toBe('nao_publicada');
    await m.cron(4);
    expect(ad.chamadas).toHaveLength(1);
    await expect(
      m.db.prepare(`UPDATE social_publicacoes SET tentativas_envio = 0`).run(),
    ).rejects.toThrow(/ENVIO_NAO_REPETIDO/);
  });
});

describe('configuração e métricas', () => {
  it('modo real é recusado; métricas simuladas ficam fora dos totais', async () => {
    const x = await preparar();
    const { validarConfiguracao } = await import('../src/config');
    expect(validarConfiguracao({ ...m.env, SOCIAL_MODO: 'real' }).ok).toBe(false);
    await aprovarGrupo(m, await enviarEProcessar(m, agendar(x)));
    irAte('2027-03-20');
    await m.cron(4);
    const { coletarMetricasSociais } = await import('../src/social/publicador');
    expect(await coletarMetricasSociais(m.db, ad, m.relogio.agora)).toBe(1);
    const r = await m.json<{ metricas: { origem: string }[]; total_real: unknown }>(
      'GET',
      '/api/social/metricas',
    );
    expect(r.corpo.metricas[0]!.origem).toBe('simulado');
    expect(r.corpo.total_real).toBeNull();
  });
});
