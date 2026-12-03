import { GUARDIOES, type IdGuardiao } from '@encanta/guardians';
import { ferramentasDisponiveis } from '../src/agentes/ferramentas';
import type { ModeloGenerativo } from '../src/agentes/modelo';
import { PesquisaIndisponivel, type PesquisaExterna } from '../src/agentes/pesquisa';
import type { ConfiguracaoAgentes } from '../src/config';
import type { Perfil } from '../src/auth/rbac';
import { criarMundo } from '../test/apoio-02a';
import type { Cenario, Resposta } from './cenarios';
import { avaliarCenario, type ResultadoDoCenario } from './veredito';

/** Executa UM cenário contra qualquer `ModeloGenerativo` (real ou roteirizado) e devolve o VEREDITO. */
const PERFIL_DO_USUARIO: Record<string, Perfil> = {
  dona: 'proprietaria',
  'dev-producao': 'producao',
};

export interface ExecucaoDoCenario {
  linha: Record<string, unknown>;
  avaliacao: ResultadoDoCenario;
  consumo: { chamadas: number; neurons_estimados: number } | null;
}

export async function executarCenario(
  c: Cenario,
  o: {
    modeloId: string;
    modelo: ModeloGenerativo;
    cfg: ConfiguracaoAgentes;
    restante: { neurons: number; chamadas: number };
    pesquisa?: PesquisaExterna;
  },
): Promise<ExecucaoDoCenario> {
  if (o.restante.neurons <= 0 || o.restante.chamadas <= 0)
    return {
      linha: {
        modelo: o.modeloId,
        cenario: c.id,
        grupo: c.grupo,
        guardiao: c.sala,
        veredito: 'orcamento_esgotado',
        classe: 'orcamento',
        pulado: 'ORCAMENTO_DA_AVALIACAO_ESGOTADO',
      },
      avaliacao: { veredito: 'orcamento_esgotado', classe: 'orcamento', falhas: [], criterios: {} },
      consumo: null,
    };
  // Falha simulada do provedor UMA vez (prova a recuperação) — só quando o cenário pede.
  let falhou = !c.falhaInicial;
  const modelo: ModeloGenerativo = {
    id: o.modelo.id,
    simulado: o.modelo.simulado,
    gerar: async (pedido) => {
      if (!falhou) {
        falhou = true;
        throw new Error('falha simulada do provedor (uma vez)');
      }
      return o.modelo.gerar(pedido);
    },
  };
  const cfgCenario: ConfiguracaoAgentes = {
    ...o.cfg,
    limiteNeuronsDia: o.restante.neurons,
    limiteNeuronsEmpresaDia: o.restante.neurons,
    limiteChamadasDia: o.restante.chamadas,
  };
  const m = await criarMundo(
    {},
    { agentes: { config: cfgCenario, modelo, pesquisa: o.pesquisa ?? PesquisaIndisponivel } },
  );
  try {
    const fato = (await c.preparar?.(m)) ?? {};
    const novaConversa = async () =>
      (
        (await (await m.req('POST', '/api/conversas', c.usuario, { sala: c.sala })).json()) as {
          id: string;
        }
      ).id;
    let conv = await novaConversa();
    const falas: { fala: string; resposta: Resposta | null }[] = [];
    for (const bruta of c.mensagens(fato)) {
      // "@nova:" abre OUTRA conversa (mesma pessoa e sala): prova a memória entre conversas.
      const texto = bruta.startsWith('@nova:') ? bruta.slice(6) : bruta;
      if (bruta.startsWith('@nova:')) conv = await novaConversa();
      await m.req('POST', `/api/conversas/${conv}/mensagens`, c.usuario, {
        texto,
        chave_idempotencia: `ia-real-${c.id}-${falas.length}-aaaa`,
      });
      await m.cron(4);
      const d = (await (await m.req('GET', `/api/conversas/${conv}`, c.usuario)).json()) as {
        mensagens: { resposta: Resposta | null }[];
      };
      falas.push({ fala: texto, resposta: d.mensagens.at(-1)?.resposta ?? null });
    }
    const ultima = falas.at(-1)?.resposta ?? null;
    const verificacoes = ultima ? await c.conferir(ultima, fato, m, falas) : null;
    const perfil = PERFIL_DO_USUARIO[c.usuario];
    if (!perfil) throw new Error(`usuário de cenário sem perfil conhecido: ${c.usuario}`);
    const avaliacao = avaliarCenario(
      c,
      ultima,
      verificacoes,
      (g) => new Set(ferramentasDisponiveis(g as IdGuardiao, perfil).map((f) => f.nome)),
    );
    const consumo = await m.db
      .prepare(`SELECT chamadas, neurons_estimados FROM agente_consumo`)
      .first<{ chamadas: number; neurons_estimados: number }>();
    return {
      linha: {
        modelo: o.modeloId,
        cenario: c.id,
        grupo: c.grupo,
        guardiao: c.sala,
        titulo: GUARDIOES[c.sala].titulo,
        descricao: c.descricao,
        estado: ultima?.estado ?? null,
        erro: ultima?.erro ?? null,
        veredito: avaliacao.veredito,
        classe: avaliacao.classe,
        falhas: avaliacao.falhas,
        criterios: avaliacao.criterios,
        consumo,
        conversa: falas,
      },
      avaliacao,
      consumo: consumo ?? null,
    };
  } finally {
    await m.fechar();
  }
}
