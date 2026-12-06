/** URLs assinadas do R2 (aws4fetch 1.0.20): sem rede, credenciais FICTÍCIAS. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  chaveDoObjeto,
  configR2DoAmbiente,
  resolvedorDeMidia,
  urlParaEnvio,
  urlParaPublicacao,
  type ConfigR2,
} from '../src/social/midia-r2';
import { criarMundo, type Mundo } from './apoio-02a';

const cfg: ConfigR2 = {
  contaId: 'conta0000',
  chaveAcesso: 'AKIAFICTICIA',
  chaveSecreta: 'segredo-ficticio',
  bucket: 'encanta-teste',
};
const SHA = 'a'.repeat(64);
let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());
const material = (id: string, natureza: string, status: string, sha: string | null, ext = 'jpg') =>
  m.db
    .prepare(
      `INSERT INTO materiais (id, empresa_id, categoria, natureza, nome, formato_arquivo, localizacao, sha256, status, versao, proposta_id, criado_em, atualizado_em)
              SELECT ?, id, 'fotografia', ?, 'Foto fictícia', ?, ?, ?, ?, 1, 'p', 1, 1 FROM empresas LIMIT 1`,
    )
    .bind(id, natureza, ext, natureza === 'aprovado' ? 'cofre://x' : null, sha, status)
    .run();

describe('R2 com aws4fetch', () => {
  it('chave por conteúdo; hash inválido é recusado', () => {
    expect(chaveDoObjeto('e1', SHA)).toBe(`materiais/e1/${SHA}`);
    expect(() => chaveDoObjeto('e1', 'xyz')).toThrow();
  });
  it('URL de envio: assinada na query, com expiração, hash e tipo; rejeita tipo/tamanho indevidos; teto de 1 h', async () => {
    const r = await urlParaEnvio(cfg, 'e1', SHA, 'image/jpeg', 1000, 999999);
    const u = new URL(r.url);
    expect(u.host).toBe('encanta-teste.conta0000.r2.cloudflarestorage.com');
    expect(u.searchParams.get('X-Amz-Expires')).toBe('3600');
    expect(u.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(u.searchParams.get('X-Amz-SignedHeaders')).toContain('x-amz-content-sha256');
    expect(r.cabecalhos['x-amz-content-sha256']).toBe(SHA);
    await expect(urlParaEnvio(cfg, 'e1', SHA, 'application/pdf', 10)).rejects.toThrow();
    await expect(urlParaEnvio(cfg, 'e1', SHA, 'image/png', 0)).rejects.toThrow();
    await expect(urlParaEnvio(cfg, 'e1', SHA, 'video/mp4', 101 * 1024 * 1024)).rejects.toThrow();
  });
  it('URL de leitura só para material aprovado e ativo; expira em 15 min por padrão; vídeo vira tipo video', async () => {
    const emp = (await m.db.prepare(`SELECT id FROM empresas LIMIT 1`).first<{ id: string }>())!.id;
    await material('m1', 'aprovado', 'ativo', SHA);
    await material('m2', 'aprovado', 'arquivado', 'b'.repeat(64));
    await material('m3', 'referencia', 'ativo', 'c'.repeat(64));
    await material('m4', 'aprovado', 'ativo', 'd'.repeat(64), 'mp4');
    const ok = await urlParaPublicacao(m.db, cfg, emp, SHA);
    expect(ok?.tipo).toBe('imagem');
    expect(new URL(ok!.url).searchParams.get('X-Amz-Expires')).toBe('900');
    expect((await urlParaPublicacao(m.db, cfg, emp, 'd'.repeat(64)))?.tipo).toBe('video');
    for (const h of ['b'.repeat(64), 'c'.repeat(64), 'e'.repeat(64), 'zz'])
      expect(await urlParaPublicacao(m.db, cfg, emp, h)).toBeNull();
    expect(await urlParaPublicacao(m.db, cfg, 'outra-empresa', SHA)).toBeNull();
    expect(await urlParaPublicacao(m.db, null, emp, SHA)).toBeNull();
    expect(await resolvedorDeMidia(m.db, cfg, emp)(SHA)).not.toBeNull();
  });
  it('sem os quatro segredos o R2 fica desativado', () => {
    expect(configR2DoAmbiente({})).toBeNull();
    expect(
      configR2DoAmbiente({ R2_CONTA_ID: 'a', R2_CHAVE_ACESSO: 'b', R2_CHAVE_SECRETA: 'c' }),
    ).toBeNull();
    expect(
      configR2DoAmbiente({
        R2_CONTA_ID: 'a',
        R2_CHAVE_ACESSO: 'b',
        R2_CHAVE_SECRETA: 'c',
        R2_BUCKET: 'd',
      }),
    ).not.toBeNull();
  });
});
