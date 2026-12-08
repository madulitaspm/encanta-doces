import { describe, expect, it } from 'vitest';
import {
  decidirLembrete,
  lembreteDeveSerCancelado,
  MODELO_PADRAO,
  montarMensagem,
  reais,
  type EntradaLembrete,
} from '../src/caderneta/lembrete';

const ok: EntradaLembrete = {
  saldoCentavos: 5000,
  vencimento: '2027-01-30',
  hoje: '2027-01-30',
  consentimento: 'concedido',
  atendimento: 'assistente',
  jaEnviadoParaEstaData: false,
  envioSeriaTarifado: false,
  tarifadoAutorizado: false,
  temChavePix: true,
};
const motivos = (o: Partial<EntradaLembrete>) => {
  const d = decidirLembrete({ ...ok, ...o });
  return d.enviar ? [] : d.motivos;
};

describe('decisão do lembrete de caderneta', () => {
  it('envia só com saldo, consentimento, vencimento, sem duplicidade, sem humano e sem custo', () => {
    expect(decidirLembrete(ok)).toEqual({ enviar: true });
    expect(motivos({ saldoCentavos: 0 })).toEqual(['SEM_SALDO']);
    expect(motivos({ consentimento: 'desconhecido' })).toEqual(['SEM_CONSENTIMENTO']);
    expect(motivos({ consentimento: 'revogado' })).toEqual(['SEM_CONSENTIMENTO']);
    expect(motivos({ hoje: '2027-01-29' })).toEqual(['AINDA_NAO_VENCEU']);
    expect(motivos({ jaEnviadoParaEstaData: true })).toEqual(['JA_ENVIADO']);
    expect(motivos({ atendimento: 'humano' })).toEqual(['ATENDIMENTO_HUMANO']);
    expect(motivos({ envioSeriaTarifado: true })).toEqual(['ENVIO_TARIFADO_NAO_AUTORIZADO']);
    expect(motivos({ temChavePix: false })).toEqual(['SEM_CHAVE_PIX']);
  });
  it('envio tarifado só passa com autorização explícita', () => {
    expect(motivos({ envioSeriaTarifado: true, tarifadoAutorizado: true })).toEqual([]);
  });
  it('acumula todos os motivos', () => {
    expect(motivos({ saldoCentavos: 0, consentimento: 'revogado' })).toEqual([
      'SEM_SALDO',
      'SEM_CONSENTIMENTO',
    ]);
  });
  it('cancela quando o saldo foi quitado', () => {
    expect(lembreteDeveSerCancelado(0)).toBe(true);
    expect(lembreteDeveSerCancelado(100)).toBe(false);
  });
});

describe('mensagem', () => {
  it('formata reais a partir de centavos', () => {
    expect(reais(5)).toBe('R$ 0,05');
    expect(reais(123456)).toBe('R$ 1.234,56');
    expect(reais(100)).toBe('R$ 1,00');
  });
  it('preenche o modelo sem reinterpretar o nome', () => {
    const t = montarMensagem(MODELO_PADRAO, 'Ana {valor}', 4250);
    expect(t).toContain('Oi, Ana {valor}!');
    expect(t).toContain('R$ 42,50');
  });
});
