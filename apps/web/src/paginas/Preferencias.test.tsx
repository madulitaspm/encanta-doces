import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../testes/apoio';

const entrar = (usuario: string) =>
  userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);
beforeEach(() => window.localStorage.clear());

describe('Configurações da empresa (D10)', () => {
  it('mostra roteiro, domínios, pendências sem inventar valores e é acessível', async () => {
    document.documentElement.lang = 'pt-BR';
    irPara('/preferencias');
    renderizarApp(criarApiFalsa());
    await entrar('dev-proprietaria');
    expect(await screen.findByText('Primeiros passos')).toBeTruthy();
    expect(screen.getByText('1 de 2 passos concluídos.')).toBeTruthy();
    expect(screen.getByText('Doceria Fictícia')).toBeTruthy();
    expect(screen.getAllByText('Não informado').length).toBeGreaterThan(0);
    expect(screen.getByText('Valor da hora de trabalho: a definir pela proprietária')).toBeTruthy();
    expect(screen.getByText(/Pesquisa externa: desligada/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Configurar a empresa' })).toBeTruthy();
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('mostra o consumo da IA: limite, saldo, renovação, por Guardião e por reunião; separa medido de estimado', async () => {
    irPara('/preferencias');
    const api = criarApiFalsa();
    api.definir('/api/agentes/consumo', {
      dia: '2026-12-09',
      renova_em: '2026-12-10T00:00:00.000Z',
      chamadas: 5,
      tokens_entrada: 4000,
      tokens_saida: 900,
      tokens_raciocinio: 0,
      neurons_reservados: 300,
      neurons_estimados: 300,
      global_chamadas: 5,
      global_neurons_reservados: 1300,
      global_neurons_estimados: 1000,
      limite_neurons_dia: 8000,
      limite_chamadas_dia: 150,
      limite_neurons_empresa_dia: 8000,
      modelo: '@cf/openai/gpt-oss-120b',
      por_guardiao: [
        {
          guardiao: 'financeiro',
          respostas: 3,
          tokens_entrada: 2500,
          tokens_saida: 600,
          neurons_estimados: 700,
        },
      ],
      por_reuniao: [
        {
          id: 'abcdef12-0000',
          criado_em: 1,
          estado: 'concluida',
          respostas: 2,
          tokens_entrada: 900,
          tokens_saida: 200,
          neurons_estimados: 300,
        },
      ],
    });
    renderizarApp(api);
    await entrar('dev-proprietaria');
    expect(await screen.findByText('Consumo da inteligência artificial')).toBeTruthy();
    expect(await screen.findByText('8.000 neurons')).toBeTruthy();
    expect(screen.getByText('6.700 neurons')).toBeTruthy(); // saldo = 8.000 − 1.300 reservados
    expect(screen.getByText(/meia-noite UTC/)).toBeTruthy();
    expect(screen.getByText(/neurons são calculados a partir deles \(estimativa\)/)).toBeTruthy();
    expect(screen.getByText('Reunião abcdef12')).toBeTruthy();
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('quem não é proprietária não vê a configuração da empresa', async () => {
    irPara('/preferencias');
    const api = criarApiFalsa();
    renderizarApp(api);
    await entrar('dev-marketing');
    await screen.findByRole('heading', { name: 'Preferências' });
    expect(screen.queryByText('Primeiros passos')).toBeNull();
    expect(api.contar('/api/empresa/configuracao')).toBe(0);
  });
});
