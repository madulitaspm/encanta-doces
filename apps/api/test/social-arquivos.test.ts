/** Validação de arquivos no servidor + binding R2 (falso, em memória). FICTÍCIO. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detectarTipo, validarArquivo } from '../src/social/arquivos';
import { criarMundo, type Mundo } from './apoio-02a';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const MP4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0]);
const PDF = new TextEncoder().encode('%PDF-1.7 conteudo');
const SVG = new TextEncoder().encode('<svg onload="x()"></svg>');

class R2Falso {
  objetos = new Map<string, { corpo: ArrayBuffer; sha256?: string }>();
  async put(k: string, corpo: ArrayBuffer, o?: { sha256?: string }) {
    this.objetos.set(k, { corpo, ...(o?.sha256 ? { sha256: o.sha256 } : {}) });
  }
  async head(k: string) {
    const o = this.objetos.get(k);
    return o ? { size: o.corpo.byteLength } : null;
  }
}

describe('detecção pelos bytes', () => {
  it('aceita JPEG, PNG, WebP, MP4 e MOV; recusa PDF, SVG, executável e vazio', async () => {
    expect(detectarTipo(JPEG)).toBe('image/jpeg');
    expect(detectarTipo(PNG)).toBe('image/png');
    expect(detectarTipo(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(detectarTipo(MP4)).toBe('video/mp4');
    expect(
      detectarTipo(new Uint8Array([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0x71, 0x74, 0x20, 0x20])),
    ).toBe('video/quicktime');
    for (const x of [PDF, SVG, new Uint8Array([0x4d, 0x5a, 0x90, 0]), new Uint8Array()])
      expect(detectarTipo(x)).toBeNull();
    expect(await validarArquivo(new ArrayBuffer(0))).toEqual({ ok: false, motivo: 'VAZIO' });
    expect(await validarArquivo(JPEG.buffer as ArrayBuffer, 'image/png')).toEqual({
      ok: false,
      motivo: 'TIPO_DIVERGENTE',
    });
  });
});

describe('rotas de arquivos', () => {
  let m: Mundo;
  let r2: R2Falso;
  beforeEach(async () => {
    r2 = new R2Falso();
    m = await criarMundo({ MIDIAS: r2 as never });
  });
  afterEach(async () => m.fechar());
  const enviar = (
    corpo: Uint8Array,
    caminho = '/api/materiais/arquivos/validar',
    usuario = 'dona',
    tipo = 'image/jpeg',
  ) =>
    m.app.request(
      caminho,
      { method: 'POST', headers: { 'x-dev-usuario': usuario, 'content-type': tipo }, body: corpo },
      m.env,
    );
  it('valida pelos bytes e devolve o hash calculado no servidor; recusa PDF e tipo divergente', async () => {
    const ok = await enviar(JPEG);
    expect(ok.status).toBe(200);
    const j = (await ok.json()) as { sha256: string; tipo: string; guardado: boolean };
    expect(j).toMatchObject({ tipo: 'image/jpeg', guardado: false });
    expect(j.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect((await enviar(PDF, undefined, 'dona', 'application/pdf')).status).toBe(400);
    expect((await enviar(JPEG, undefined, 'dona', 'image/png')).status).toBe(400);
  });
  it('guarda no R2 privado só com ?guardar=1, por conteúdo; confirma por head', async () => {
    const r = await enviar(PNG, '/api/materiais/arquivos/validar?guardar=1', 'dona', 'image/png');
    const j = (await r.json()) as { sha256: string; guardado: boolean };
    expect(j.guardado).toBe(true);
    expect([...r2.objetos.keys()][0]).toMatch(/^materiais\/.+\/[0-9a-f]{64}$/);
    expect([...r2.objetos.values()][0]!.sha256).toBe(j.sha256);
    const c = await m.json<{ armazenado: boolean }>(
      'POST',
      '/api/materiais/arquivos/confirmar',
      'dona',
      { sha256: j.sha256 },
    );
    expect(c.corpo.armazenado).toBe(true);
    expect(
      (
        await m.json<{ armazenado: boolean }>('POST', '/api/materiais/arquivos/confirmar', 'dona', {
          sha256: 'f'.repeat(64),
        })
      ).corpo.armazenado,
    ).toBe(false);
  });
  it('sem o binding nada é gravado; URL temporária só de ativo aprovado; produção não valida', async () => {
    const x = await criarMundo();
    const r = await x.app.request(
      '/api/materiais/arquivos/validar?guardar=1',
      {
        method: 'POST',
        headers: { 'x-dev-usuario': 'dona', 'content-type': 'image/jpeg' },
        body: JPEG,
      },
      x.env,
    );
    expect(((await r.json()) as { aviso: string }).aviso).toBe('ARMAZENAMENTO_DESATIVADO');
    expect((await x.json('GET', `/api/materiais/arquivos/${'a'.repeat(64)}/url`)).status).toBe(404);
    await x.fechar();
    expect((await enviar(JPEG, undefined, 'dev-producao')).status).toBe(403);
  });
});
