import type { Context, Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { Configuracao, Env } from '../config';
import type { Permissao, PrincipalUsuario } from '../auth/rbac';
import { novoId } from '../acesso/nucleo';

type Variaveis = { config: Configuracao; usuario: PrincipalUsuario };
type Amb = { Bindings: Env; Variables: Variaveis };
type C = Context<Amb>;

export const RAMOS = [
  ['confeitaria_artesanal', 'Confeitaria artesanal'],
  ['bolos_tortas', 'Bolos e tortas'],
  ['bolos_pote', 'Bolos de pote'],
  ['brigadeiros_gourmet', 'Brigadeiros e doces gourmet'],
  ['doces_personalizados', 'Doces personalizados'],
  ['doces_festas', 'Doces para festas'],
  ['sobremesas', 'Sobremesas'],
  ['chocolateria', 'Chocolateria'],
  ['brownies_cookies', 'Brownies e cookies'],
  ['padaria_confeitaria', 'Padaria e confeitaria'],
  ['confeitaria_saudavel', 'Confeitaria saudável'],
  ['outro', 'Outro segmento relacionado à confeitaria'],
] as const;
const IDS_RAMO = RAMOS.map((r) => r[0]) as [string, ...string[]];
const ROTULO_RAMO = new Map<string, string>(RAMOS);

/** CNPJ: só dígitos, 14, não repetido e com os dois dígitos verificadores corretos (sem serviço externo). */
export function cnpjValido(bruto: string): boolean {
  const d = bruto.replace(/\D/g, '');
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const digito = (base: string) => {
    let soma = 0;
    let peso = base.length - 7;
    for (const ch of base) {
      soma += Number(ch) * peso--;
      if (peso < 2) peso = 9;
    }
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return digito(d.slice(0, 12)) === Number(d[12]) && digito(d.slice(0, 13)) === Number(d[13]);
}

// Texto livre: sem marcação nem caracteres de controle (a tela nunca interpreta HTML).
const texto = (min: number, max: number) =>
  z
    .string()
    .transform((v) => v.normalize('NFC').trim())
    .pipe(
      z
        .string()
        .min(min)
        .max(max)
        .refine((s: string) => !/[\p{C}<>]/u.test(s.replace(/\n/g, '')), 'texto inválido'),
    );
const UFS =
  'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ') as [
    string,
    ...string[],
  ];

const Complemento = z
  .object({
    cidade: texto(2, 60),
    uf: z.enum(UFS),
    contato: z
      .string()
      .trim()
      .regex(/^[\d\s()+-]{8,20}$/),
    tempo_atuacao: z.enum(['menos_1', '1_3', '3_5', 'mais_5']),
    estagio: z.enum(['ideia', 'comecando', 'vendendo_pouco', 'vendendo_regular', 'crescendo']),
    produtos: texto(2, 400),
    canais: z
      .array(
        z.enum(['instagram', 'whatsapp', 'ifood', 'loja_fisica', 'feiras', 'encomendas', 'outros']),
      )
      .max(7),
    equipe_qtd: z.number().int().min(0).max(200),
    trabalha: z.enum(['sozinha', 'com_ajuda', 'equipe']),
    clt: z.boolean(),
    dificuldades: texto(2, 600),
    objetivos: texto(2, 600),
    meta_faturamento_centavos: z.number().int().min(0).max(1_000_000_000),
    disponibilidade: texto(2, 200),
  })
  .partial()
  .strict();

const Corpo = z
  .object({
    nome_fantasia: texto(2, 80).optional(),
    cnpj: z.string().trim().max(18).nullable().optional(),
    sem_cnpj: z.boolean().optional(),
    ramos: z.array(z.enum(IDS_RAMO)).min(1).max(IDS_RAMO.length).optional(),
    ramo_outro: texto(3, 80).nullable().optional(),
    complemento: Complemento.optional(),
  })
  .strict();

export interface PerfilEmpresa {
  nome_fantasia: string;
  cnpj: string | null;
  sem_cnpj: boolean;
  ramos: string[];
  ramo_outro: string | null;
  complemento: Record<string, unknown>;
  concluido: boolean;
}

interface Linha {
  nome_fantasia: string;
  cnpj: string | null;
  sem_cnpj: number;
  ramos: string;
  ramo_outro: string | null;
  dados: string;
  concluido_em: number | null;
}
const paraPerfil = (l: Linha): PerfilEmpresa => ({
  nome_fantasia: l.nome_fantasia,
  cnpj: l.cnpj,
  sem_cnpj: l.sem_cnpj === 1,
  ramos: JSON.parse(l.ramos) as string[],
  ramo_outro: l.ramo_outro,
  complemento: JSON.parse(l.dados) as Record<string, unknown>,
  concluido: l.concluido_em !== null,
});

export async function lerPerfil(db: D1Database, empresaId: string): Promise<PerfilEmpresa | null> {
  const l = await db
    .prepare(
      `SELECT nome_fantasia, cnpj, sem_cnpj, ramos, ramo_outro, dados, concluido_em
         FROM empresa_perfil WHERE empresa_id = ?`,
    )
    .bind(empresaId)
    .first<Linha>();
  return l ? paraPerfil(l) : null;
}

const ESTAGIO: Record<string, string> = {
  ideia: 'só a ideia',
  comecando: 'começando',
  vendendo_pouco: 'vendendo pouco',
  vendendo_regular: 'vendendo regularmente',
  crescendo: 'em crescimento',
};
const corta = (s: unknown, n: number) => (typeof s === 'string' ? s.slice(0, n) : '');

/**
 * O que CADA Guardião pode saber do perfil empresarial. Mínimo necessário: todos conhecem o nome, o
 * ramo e o estágio; objetivos e dificuldades só quem planeja ou vende; a meta de faturamento só o
 * Financeiro, o Estrategista e o Sábio; tempo e equipe só o Mestre e o Sábio. O CNPJ, o contato e a
 * cidade nunca saem daqui. Texto curto: gasta pouco da cota gratuita de IA.
 */
export function resumoParaGuardiao(p: PerfilEmpresa, guardiao: string): string | null {
  if (!p.concluido) return null;
  const ramos = p.ramos
    .map((r) => (r === 'outro' ? (p.ramo_outro ?? 'outro') : (ROTULO_RAMO.get(r) ?? r)))
    .join(', ');
  const c = p.complemento;
  const partes = [`Empresa "${p.nome_fantasia}" — ramo: ${ramos}`];
  if (typeof c.estagio === 'string') partes.push(`estágio: ${ESTAGIO[c.estagio] ?? c.estagio}`);
  const planeja = ['planner', 'vendas', 'financeiro', 'conteudo'].includes(guardiao);
  if (planeja && c.objetivos) partes.push(`objetivos: ${corta(c.objetivos, 160)}`);
  if (planeja && c.dificuldades) partes.push(`dificuldades: ${corta(c.dificuldades, 160)}`);
  if (
    ['financeiro', 'vendas', 'planner'].includes(guardiao) &&
    typeof c.meta_faturamento_centavos === 'number' &&
    c.meta_faturamento_centavos > 0
  )
    partes.push(`meta mensal informada (centavos): ${c.meta_faturamento_centavos}`);
  if (['producao', 'planner'].includes(guardiao)) {
    if (c.trabalha) partes.push(`trabalha: ${String(c.trabalha)}`);
    if (typeof c.equipe_qtd === 'number') partes.push(`equipe: ${c.equipe_qtd} pessoa(s)`);
    if (c.disponibilidade) partes.push(`disponibilidade: ${corta(c.disponibilidade, 100)}`);
  }
  return `Perfil informado pela proprietária (declaração dela, não verificada): ${partes.join('; ')}.`;
}

export async function perfilParaGuardiao(
  db: D1Database,
  empresaId: string,
  guardiao: string,
): Promise<string[]> {
  const p = await lerPerfil(db, empresaId);
  const r = p ? resumoParaGuardiao(p, guardiao) : null;
  return r ? [r] : [];
}

const MAX_LOGO = 131_072;
function tipoDaImagem(b: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  const eq = (o: number, s: number[]) => s.every((v, i) => b[o + i] === v);
  if (b.length > 12 && eq(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (b.length > 3 && eq(0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (b.length > 12 && eq(0, [0x52, 0x49, 0x46, 0x46]) && eq(8, [0x57, 0x45, 0x42, 0x50]))
    return 'image/webp';
  return null;
}
const CorpoLogo = z.object({ dados_base64: z.string().min(8).max(200_000) }).strict();

export function registrarRotasPerfil(
  app: Hono<Amb>,
  autenticado: MiddlewareHandler<Amb>,
  permissao: (p: Permissao) => MiddlewareHandler<Amb>,
  relogio: () => number,
): void {
  const soProprietaria = (c: C) => c.get('usuario').perfil === 'proprietaria';

  app.get('/api/empresa/perfil', autenticado, permissao('sessao:ler'), async (c) => {
    const u = c.get('usuario');
    const p = await lerPerfil(c.env.DB, u.empresaId);
    const logo = await c.env.DB.prepare(`SELECT 1 AS x FROM empresa_logo WHERE empresa_id = ?`)
      .bind(u.empresaId)
      .first();
    c.header('cache-control', 'no-store');
    if (!p) return c.json({ perfil: null, logo: logo !== null });
    // Quem não é a proprietária vê só a identificação; o resto (CNPJ, contato, metas) é dela.
    const aberto = soProprietaria(c);
    return c.json({
      perfil: aberto
        ? p
        : { nome_fantasia: p.nome_fantasia, ramos: p.ramos, concluido: p.concluido },
      logo: logo !== null,
    });
  });

  // Etapa 2 do cadastro e edição posterior: um só ponto de gravação, validado e auditado.
  app.post('/api/empresa/perfil', autenticado, permissao('sessao:ler'), async (c) => {
    if (!soProprietaria(c)) return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
    const u = c.get('usuario');
    const b = Corpo.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    const d = b.data;
    const db = c.env.DB;
    const atual = await lerPerfil(db, u.empresaId);
    const nome = d.nome_fantasia ?? atual?.nome_fantasia;
    const ramos = d.ramos ?? atual?.ramos;
    if (!nome || !ramos?.length) return c.json({ erro: 'DADOS_OBRIGATORIOS' }, 422);
    const ramoOutro = d.ramo_outro !== undefined ? d.ramo_outro : (atual?.ramo_outro ?? null);
    if (ramos.includes('outro') && !ramoOutro) return c.json({ erro: 'DESCREVA_O_RAMO' }, 422);
    let semCnpj = d.sem_cnpj ?? atual?.sem_cnpj ?? false;
    let cnpj = atual?.cnpj ?? null;
    if (d.cnpj !== undefined && d.cnpj !== null && d.cnpj.trim() !== '') {
      if (!cnpjValido(d.cnpj)) return c.json({ erro: 'CNPJ_INVALIDO' }, 422);
      cnpj = d.cnpj.replace(/\D/g, '');
      semCnpj = false;
    } else if (d.cnpj === null || d.cnpj === '') cnpj = null;
    if (d.sem_cnpj === true) cnpj = null;
    const complemento = { ...(atual?.complemento ?? {}), ...(d.complemento ?? {}) };
    const agora = relogio();
    await db.batch([
      db
        .prepare(
          `INSERT INTO empresa_perfil (empresa_id, nome_fantasia, cnpj, sem_cnpj, ramos, ramo_outro, dados,
                                       concluido_em, criado_em, atualizado_em)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8, ?8)
           ON CONFLICT (empresa_id) DO UPDATE SET nome_fantasia = ?2, cnpj = ?3, sem_cnpj = ?4, ramos = ?5,
             ramo_outro = ?6, dados = ?7, concluido_em = COALESCE(concluido_em, ?8), atualizado_em = ?8`,
        )
        .bind(
          u.empresaId,
          nome,
          cnpj,
          semCnpj ? 1 : 0,
          JSON.stringify(ramos),
          ramos.includes('outro') ? ramoOutro : null,
          JSON.stringify(complemento),
          agora,
        ),
      // O nome da empresa exibido em todo o sistema passa a ser o nome fantasia (a Encanta Doces mantém o seu).
      db.prepare(`UPDATE empresas SET nome = ?1 WHERE id = ?2`).bind(nome, u.empresaId),
      db
        .prepare(
          `INSERT INTO auditoria (id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id, fonte)
           VALUES (?, ?, 'usuario', ?, ?, 'empresa', ?, 'perfil')`,
        )
        .bind(
          novoId(),
          agora,
          u.id,
          atual?.concluido ? 'empresa.perfil.atualizado' : 'empresa.perfil.concluido',
          u.empresaId,
        ),
    ]);
    c.header('cache-control', 'no-store');
    return c.json({ ok: true });
  });

  app.get('/api/empresa/logo', autenticado, permissao('sessao:ler'), async (c) => {
    const l = await c.env.DB.prepare(`SELECT tipo, bytes FROM empresa_logo WHERE empresa_id = ?`)
      .bind(c.get('usuario').empresaId)
      .first<{ tipo: string; bytes: ArrayBuffer }>();
    if (!l) return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
    return new Response(l.bytes, {
      headers: {
        'content-type': l.tipo,
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; sandbox",
        'cache-control': 'private, no-store',
      },
    });
  });

  app.post('/api/empresa/logo', autenticado, permissao('sessao:ler'), async (c) => {
    if (!soProprietaria(c)) return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
    const u = c.get('usuario');
    const b = CorpoLogo.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    let bytes: Uint8Array;
    try {
      bytes = Uint8Array.from(atob(b.data.dados_base64), (ch) => ch.charCodeAt(0));
    } catch {
      return c.json({ erro: 'IMAGEM_INVALIDA' }, 422);
    }
    if (bytes.length > MAX_LOGO) return c.json({ erro: 'IMAGEM_GRANDE_DEMAIS' }, 413);
    const tipo = tipoDaImagem(bytes);
    if (!tipo) return c.json({ erro: 'IMAGEM_INVALIDA' }, 422);
    const agora = relogio();
    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO empresa_logo (empresa_id, tipo, bytes, tamanho, atualizado_em) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT (empresa_id) DO UPDATE SET tipo = ?2, bytes = ?3, tamanho = ?4, atualizado_em = ?5`,
      ).bind(u.empresaId, tipo, bytes, bytes.length, agora),
      c.env.DB.prepare(
        `INSERT INTO auditoria (id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id, fonte)
         VALUES (?, ?, 'usuario', ?, 'empresa.logo.alterado', 'empresa', ?, 'perfil')`,
      ).bind(novoId(), agora, u.id, u.empresaId),
    ]);
    c.header('cache-control', 'no-store');
    return c.json({ ok: true });
  });

  app.post('/api/empresa/logo/remover', autenticado, permissao('sessao:ler'), async (c) => {
    if (!soProprietaria(c)) return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
    await c.env.DB.prepare(`DELETE FROM empresa_logo WHERE empresa_id = ?`)
      .bind(c.get('usuario').empresaId)
      .run();
    return c.json({ ok: true });
  });
}
