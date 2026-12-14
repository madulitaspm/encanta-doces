import { describe, expect, it } from 'vitest';
import {
  cifrar,
  decifrar,
  chaveDe,
  gerarChave,
  lerBanco,
  montarBackup,
  restaurar,
  ErroBackup,
} from './nucleo.mjs';

const banco = {
  "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name": [
    { name: 'pedidos' },
    { name: 'clientes' },
    { name: 'credenciais_senha' },
    { name: 'sessoes_web' },
    { name: 'sqlite_sequence' },
    { name: 'empresas' },
  ],
  'PRAGMA table_info(pedidos)': ['id', 'empresa_id', 'total', 'token_publico'].map((name) => ({
    name,
  })),
  'PRAGMA table_info(clientes)': ['id', 'empresa_id', 'nome', 'senha_hash'].map((name) => ({
    name,
  })),
  'PRAGMA table_info(empresas)': ['id', 'nome'].map((name) => ({ name })),
  'SELECT id, empresa_id, total FROM pedidos': [
    { id: 'p1', empresa_id: 'e1', total: 1000 },
    { id: 'p2', empresa_id: 'e2', total: 500 },
  ],
  'SELECT id, empresa_id, nome FROM clientes': [{ id: 'c1', empresa_id: 'e1', nome: "D'Ávila" }],
  'SELECT id, nome FROM empresas': [
    { id: 'e1', nome: 'Doce Um' },
    { id: 'e2', nome: 'Doce Dois' },
  ],
};
const consultar = async (sql) => {
  if (!(sql in banco)) throw new Error(`consulta inesperada: ${sql}`);
  return banco[sql];
};
const chave = chaveDe(gerarChave());
const hoje = new Date('2026-12-14T10:00:00Z');

describe('backup criptografado', () => {
  it('cifra e decifra; chave errada ou arquivo/caminho alterado falham', () => {
    const e = cifrar(chave, 'a/b.enc', 'olá');
    expect(decifrar(chave, 'a/b.enc', e)).toBe('olá');
    expect(() => decifrar(chaveDe(gerarChave()), 'a/b.enc', e)).toThrow(ErroBackup);
    expect(() => decifrar(chave, 'outro.enc', e)).toThrow(ErroBackup);
    const adulterado = Buffer.from(e);
    adulterado[adulterado.length - 1] ^= 1;
    expect(() => decifrar(chave, 'a/b.enc', adulterado)).toThrow(ErroBackup);
  });
  it('recusa chave que não tenha 32 bytes', () => {
    expect(() => chaveDe('curta')).toThrow(ErroBackup);
  });
  it('exclui credenciais, sessões e colunas sensíveis, e nunca grava o texto em claro', async () => {
    const lido = await lerBanco(consultar);
    expect(lido.excluidas).toEqual(
      expect.arrayContaining(['credenciais_senha', 'sessoes_web', 'sqlite_sequence']),
    );
    expect(lido.colunasRemovidas).toEqual({ pedidos: ['token_publico'], clientes: ['senha_hash'] });
    const { arquivos, manifesto } = montarBackup(lido, chave, hoje);
    expect(arquivos.map((a) => a.caminho).sort()).toEqual([
      'empresas/e1/2026/12/dados.json.enc',
      'empresas/e2/2026/12/dados.json.enc',
      'plataforma/2026/12/dados.json.enc',
    ]);
    for (const a of arquivos) expect(a.bytes.toString('latin1')).not.toContain('Doce');
    expect(JSON.stringify(manifesto)).not.toMatch(/Doce|Ávila|1000/);
  });
  it('isola cada empresa no seu arquivo', async () => {
    const { arquivos } = montarBackup(await lerBanco(consultar), chave, hoje);
    const e1 = JSON.parse(
      decifrar(
        chave,
        'empresas/e1/2026/12/dados.json.enc',
        arquivos.find((a) => a.caminho.includes('e1')).bytes,
      ),
    );
    expect(e1.pedidos.linhas.map((l) => l.id)).toEqual(['p1']);
    expect(JSON.stringify(e1)).not.toContain('p2');
  });
  it('restaura (ida e volta) com aspas escapadas e detecta arquivo adulterado', async () => {
    const { arquivos, manifesto } = montarBackup(await lerBanco(consultar), chave, hoje);
    const mapa = new Map(arquivos.map((a) => [a.caminho, a.bytes]));
    const r = restaurar({ manifesto, ler: (c) => mapa.get(c) }, chave);
    expect(r.linhas).toBe(5);
    expect(r.sql).toContain("'D''Ávila'");
    expect(r.sql).not.toMatch(/senha|token/i);
    const ruim = new Map(mapa);
    const k = arquivos[0].caminho;
    const b = Buffer.from(ruim.get(k));
    b[b.length - 1] ^= 1;
    ruim.set(k, b);
    expect(() => restaurar({ manifesto, ler: (c) => ruim.get(c) }, chave)).toThrow(
      /Hash divergente/,
    );
  });
  it('o leitor recusa qualquer comando que não seja leitura', async () => {
    await expect(lerBanco(async () => [])).resolves.toBeDefined();
    const mau = async (sql) => (sql.startsWith('SELECT name') ? [{ name: 'x; DROP TABLE y' }] : []);
    await expect(lerBanco(mau)).rejects.toThrow(ErroBackup);
  });
});
