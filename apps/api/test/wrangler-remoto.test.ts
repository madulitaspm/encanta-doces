import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** O ambiente remoto de testes está só PREPARADO no wrangler.toml: nada de segredo, ID real, rota ou publicação. */
const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
const bloco = toml.slice(toml.indexOf('[env.remoto-teste]'));

describe('wrangler.toml — ambiente remoto de testes (preparado, não publicado)', () => {
  it('Worker exclusivo, staging, Access, IA com limites e sem segredos', () => {
    expect(bloco).toMatch(/name = "encanta-doces-teste"/);
    expect(bloco).toMatch(/APP_ENV = "staging"/);
    expect(bloco).toMatch(/AUTH_MODE = "sessao"/);
    expect(bloco).toMatch(/AMBIENTE_TESTE_REMOTO = "1"/);
    expect(bloco).toMatch(/IA_LIMITE_NEURONS_DIA = "8000"/);
    expect(bloco).toMatch(/IA_MODELO = "@cf\/openai\/gpt-oss-120b"/);
    expect(bloco).toMatch(/ai = \{ binding = "AI" \}/);
    expect(bloco).toMatch(/preview_urls = false/);
    expect(bloco).toMatch(/LIMITE_CONSULTAS_D1 = "45"/);
    // nada de segredos nem de identidade
    for (const proibido of [
      'ACCESS_AUD',
      'ACCESS_TEAM_DOMAIN',
      'ACESSO_USUARIOS',
      'CODIGO_ACESSO_TESTE',
      'TOKEN',
      'SECRET',
    ])
      expect(bloco.replace(/^#.*$/gm, '')).not.toContain(proibido);
  });
  it('D1 do remoto com ID substituível (nenhum ID real): migração remota acidental não encontra o banco', () => {
    expect(bloco).toContain('SUBSTITUIR-PELO-ID-DO-D1-DE-TESTES');
    expect(toml).not.toMatch(/05c31b44-c748-426e-a47a-3d6591482aaa/);
    expect(bloco).not.toMatch(/\broutes?\s*=/);
    expect(bloco).not.toMatch(/\[\[?env\.remoto-teste\.(kv|r2|queues|durable)/);
  });
  it('o ambiente padrão continua sem APP_ENV (fechado) e os locais continuam em development/dev', () => {
    const padrao = toml.slice(0, toml.indexOf('[env.local]'));
    expect(padrao).not.toMatch(/APP_ENV\s*=/);
    expect(toml).toMatch(/\[env\.local\]\nvars = \{ APP_ENV = "development", AUTH_MODE = "dev"/);
  });
});
