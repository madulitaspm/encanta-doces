/* eslint-disable @typescript-eslint/no-explicit-any -- script de captura: respostas são JSON arbitrário do Worker */
/**
 * Captura RESPOSTAS REAIS do Worker (Hono + D1 local, dados 100% fictícios) do Conselho (03E) e da
 * situação de entrada projetada, e as grava em apps/web/src/testes/contratos/03e/*.json.
 *   pnpm exec vitest run --config apps/web/scripts/vitest.capturar-03e.config.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { TEXTO_RECEITA_FICTICIA } from '../../api/src/ai/fixtures-simuladas';
import { criarMundo } from '../../api/test/apoio-02a';

const DESTINO = new URL('../src/testes/contratos/03e/', import.meta.url).pathname;
mkdirSync(DESTINO, { recursive: true });
const gravar = (nome: string, status: number, corpo: unknown) =>
  writeFileSync(`${DESTINO}${nome}.json`, JSON.stringify({ status, corpo }, null, 2) + '\n');

it('captura os contratos reais da 03E', async () => {
  const m = await criarMundo();
  const chamar = async (
    nome: string,
    metodo: string,
    caminho: string,
    usuario: string,
    corpo?: unknown,
  ) => {
    const r = await m.json(metodo, caminho, usuario, corpo);
    gravar(nome, r.status, r.corpo);
    return r.corpo as any;
  };
  for (const [p, u] of [
    ['proprietaria', 'dev-proprietaria'],
    ['producao', 'dev-producao'],
    ['atendimento', 'dev-atendimento'],
  ] as const)
    await chamar(`salas-${p}`, 'GET', '/api/conselho/salas', u);

  const cv = await chamar('conversa-criada', 'POST', '/api/conversas', 'dev-producao', {
    sala: 'producao',
  });
  await chamar('erro-sala-fora-do-perfil', 'POST', '/api/conversas', 'dev-producao', {
    sala: 'financeiro',
  });
  await chamar(
    'mensagem-sem-fixture',
    'POST',
    `/api/conversas/${cv.id}/mensagens`,
    'dev-producao',
    { texto: 'Texto sem interpretação possível', chave_idempotencia: 'chave-contrato-01' },
  );
  const dona = await chamar(
    'conversa-criada-proprietaria',
    'POST',
    '/api/conversas',
    'dev-proprietaria',
    { sala: 'producao' },
  );
  await chamar(
    'mensagem-com-fixture',
    'POST',
    `/api/conversas/${dona.id}/mensagens`,
    'dev-proprietaria',
    { texto: TEXTO_RECEITA_FICTICIA, chave_idempotencia: 'chave-contrato-02' },
  );
  await chamar('mensagem-recebida-detalhe', 'GET', `/api/conversas/${dona.id}`, 'dev-proprietaria');
  await m.cron(4);
  await chamar('conversa-lista-producao', 'GET', '/api/conversas', 'dev-producao');
  await chamar('conversa-detalhe-producao', 'GET', `/api/conversas/${cv.id}`, 'dev-producao');
  await chamar(
    'conversa-detalhe-proprietaria',
    'GET',
    `/api/conversas/${dona.id}`,
    'dev-proprietaria',
  );
  await chamar('erro-conversa-de-terceiro', 'GET', `/api/conversas/${cv.id}`, 'dev-proprietaria');
  await chamar('erro-conversa-inexistente', 'GET', '/api/conversas/nao-existe', 'dev-producao');
  // Situação de entrada projetada para Produção (título seguro) e erro uniforme
  const r = await m.json<{ entrada_id: string }>('POST', '/api/entradas', 'dev-producao', {
    tipo: 'estruturada',
    conteudo: { tipo: 'compromisso', tipo_compromisso: 'tarefa', descricao: 'Conferir etiquetas' },
  });
  await m.cron(3);
  await chamar(
    'entrada-situacao-producao',
    'GET',
    `/api/entradas/${r.corpo.entrada_id}`,
    'dev-producao',
  );
  await chamar(
    'erro-entrada-de-terceiro',
    'GET',
    `/api/entradas/${r.corpo.entrada_id}`,
    'dev-proprietaria',
  );
  await chamar('erro-validacao-producao', 'POST', '/api/entradas', 'dev-producao', {
    tipo: 'estruturada',
    conteudo: { tipo: 'compromisso', tipo_compromisso: 'tarefa', descricao: 'x', segredo: 'ECO' },
  });
});
