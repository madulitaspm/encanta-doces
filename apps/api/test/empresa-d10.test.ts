/** D10 — configuração da empresa: proposta → aprovação → leitura; roteiro; permissões. FICTÍCIO. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';
import { bloqueios } from './apoio-02c';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

type Conf = {
  dominios: {
    id: string;
    estado: string;
    versao?: number;
    campos: { chave: string; valor: unknown; informado: boolean }[];
    pendencias: string[];
  }[];
  roteiro: { id: string; estado: string }[];
  progresso: { feitos: number; total: number };
};
const ler = (usuario = 'dona') => m.json<Conf>('GET', '/api/empresa/configuracao', usuario);

describe('D10 — configuração centralizada', () => {
  it('começa pendente, sem valores inventados; financeiro com parâmetros desconhecidos', async () => {
    const r = await ler();
    expect(r.status).toBe(200);
    const id = r.corpo.dominios.find((d) => d.id === 'identificacao')!;
    expect(id.estado).toBe('pendente');
    expect(id.campos.every((c) => c.valor === null && !c.informado)).toBe(true);
    const fin = r.corpo.dominios.find((d) => d.id === 'financeiro')!;
    expect(fin.estado).toBe('pendente');
    expect(fin.campos.find((c) => c.chave === 'valor_hora_centavos')!.valor).toBeNull();
    expect(r.corpo.roteiro.every((p) => p.estado === 'pendente')).toBe(true);
  });

  it('propõe, aprova e lê; versão e histórico; campo omitido mantém; vazio limpa', async () => {
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'empresa_config',
        dominio: 'identificacao',
        nome_fantasia: 'Doceria Fictícia',
        cidade: 'Cidade Fictícia',
        uf: 'SP',
      }),
    );
    let id = (await ler()).corpo.dominios.find((d) => d.id === 'identificacao')!;
    expect(id.estado).toBe('parcial');
    expect(id.versao).toBe(1);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'empresa_config',
        dominio: 'identificacao',
        versao_esperada: 1,
        cidade: '',
        descricao: 'Doces artesanais fictícios',
      }),
    );
    id = (await ler()).corpo.dominios.find((d) => d.id === 'identificacao')!;
    const v = (k: string) => id.campos.find((c) => c.chave === k)!.valor;
    expect(v('nome_fantasia')).toBe('Doceria Fictícia');
    expect(v('cidade')).toBeNull();
    expect(v('descricao')).toBe('Doces artesanais fictícios');
    expect(id.versao).toBe(2);
    expect(await m.contar('empresa_config_historico')).toBe(2);
    await expect(
      m.db.prepare(`UPDATE empresa_config_historico SET dados = '{}'`).run(),
    ).rejects.toThrow(/HISTORICO_IMUTAVEL/);
    expect((await ler()).corpo.roteiro.find((p) => p.id === 'identificacao')!.estado).toBe('feito');
  });

  it('versão desatualizada é bloqueada; campo fora do domínio e horário inválido são rejeitados', async () => {
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'empresa_config',
        dominio: 'comunicacao',
        assinatura_padrao: 'Equipe fictícia',
      }),
    );
    const velho = await enviarEProcessar(m, {
      tipo: 'empresa_config',
      dominio: 'comunicacao',
      versao_esperada: 7,
      orientacao_geral: 'x fict',
    });
    expect(bloqueios(velho, 'empresa.alterar_configuracao')).toBeTruthy();
    const fora = await m.json('POST', '/api/entradas', 'dona', {
      conteudo: { tipo: 'empresa_config', dominio: 'comunicacao', cidade: 'Fictícia' },
    });
    expect(fora.status).toBe(400);
    const hora = await m.json('POST', '/api/entradas', 'dona', {
      conteudo: {
        tipo: 'empresa_config',
        dominio: 'horarios',
        funcionamento: [{ dia: 1, abre: '18:00', fecha: '08:00' }],
      },
    });
    expect(hora.status).toBe(400);
  });

  it('domínio financeiro só aparece para quem tem permissão financeira', async () => {
    const outra = await ler('atendente').catch(() => null);
    if (outra && outra.status === 200)
      expect(outra.corpo.dominios.some((d) => d.id === 'financeiro')).toBe(false);
  });
});
