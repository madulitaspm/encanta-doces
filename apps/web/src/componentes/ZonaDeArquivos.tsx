import { useCallback, useEffect, useRef, useState } from 'react';
import { formatarTamanho } from '../formato/arquivo';
import { useDropzone, type FileRejection } from 'react-dropzone';
import { Botao } from './Botao';
import { Etiqueta } from './Etiqueta';
import { RecorteDeImagem } from './RecorteDeImagem';
import Lightbox from 'yet-another-react-lightbox';
import Video from 'yet-another-react-lightbox/plugins/video';
import 'yet-another-react-lightbox/styles.css';
import { Link } from '../app/roteador';
import { guardarArquivo } from '../paginas/materiais/selecao';
import { sha256Hex } from '../paginas/materiais/integridade';
import type { MaterialItem } from '../api/validadoresConclusao';

/**
 * Seleção de imagens e vídeos (arrastar e soltar ou escolher), com validação de formato e tamanho,
 * pré-visualização local e conferência de integridade (SHA-256) contra a biblioteca de materiais.
 * Usa o hook `useDropzone` do `react-dropzone` (MIT). NADA é enviado: o arquivo é lido só no
 * navegador para calcular o hash; o envio ao R2 depende de autorização de ativação.
 */
export const FORMATOS_ACEITOS = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'video/mp4': ['.mp4'],
  'video/quicktime': ['.mov'],
} as const;
export const TAMANHO_MAXIMO = 100 * 1024 * 1024;
export const MAXIMO_DE_ARQUIVOS = 10;

export interface ArquivoLido {
  chave: string;
  nome: string;
  tipo: string;
  tamanho: number;
  sha256: string;
  previa: string | null;
  /** Pré-visualização é de vídeo (MP4/MOV), não de imagem. */
  ehVideo?: boolean;
  /** Ativo aprovado e ativo da biblioteca com o MESMO hash (a publicação só aceita estes). */
  correspondencia: MaterialItem | null;
  /** Resultado da validação NO SERVIDOR (tipo pelos bytes e hash calculado lá). */
  servidor: 'validando' | 'ok' | 'recusado' | 'indisponivel';
  servidorMotivo?: string;
  guardado?: boolean;
  /** Motivo de não ter sido guardado (ex.: armazenamento desativado). */
  avisoArmazenamento?: string;
}

export interface ResultadoServidor {
  sha256: string;
  tipo: string;
  /** Gravado no armazenamento privado (só se pedido e se o binding estiver ativo). */
  guardado?: boolean;
  aviso?: string | null;
}

const MENSAGEM: Readonly<Record<string, string>> = {
  'file-too-large': 'passa de 100 MB',
  'file-invalid-type': 'formato não aceito (use JPG, PNG, WebP, MP4 ou MOV)',
  'too-many-files': `são aceitos no máximo ${MAXIMO_DE_ARQUIVOS} arquivos por vez`,
  'file-too-small': 'arquivo vazio',
};
const tamanhoLegivel = formatarTamanho;

const lerBytes = (f: File): Promise<ArrayBuffer> =>
  typeof f.arrayBuffer === 'function'
    ? f.arrayBuffer()
    : new Promise((ok, falha) => {
        const l = new FileReader();
        l.onload = () => ok(l.result as ArrayBuffer);
        l.onerror = () => falha(l.error);
        l.readAsArrayBuffer(f);
      });

export function ZonaDeArquivos({
  rotulo,
  biblioteca = [],
  aoMudar,
  validarNoServidor,
}: {
  rotulo: string;
  /** Materiais da biblioteca para conferir o hash; sem eles a conferência não é feita. */
  biblioteca?: MaterialItem[];
  aoMudar?: (arquivos: ArquivoLido[]) => void;
  /** Se informado, cada arquivo também é validado no servidor (o navegador nunca é a autoridade). */
  validarNoServidor?: (arquivo: File) => Promise<ResultadoServidor>;
}) {
  const [lidos, setLidos] = useState<ArquivoLido[]>([]);
  const [erros, setErros] = useState<string[]>([]);
  const [lendo, setLendo] = useState(false);
  const urls = useRef<string[]>([]);
  const [aberta, setAberta] = useState<number | null>(null);
  const aprovados = useRef<MaterialItem[]>([]);
  aprovados.current = biblioteca.filter(
    (m) => m.natureza === 'aprovado' && m.status === 'ativo' && m.sha256,
  );

  useEffect(
    () => () => {
      for (const u of urls.current) URL.revokeObjectURL?.(u);
    },
    [],
  );

  const aoSoltar = useCallback(
    async (aceitos: File[], rejeitados: FileRejection[]) => {
      setErros(
        rejeitados.flatMap((r) =>
          r.errors.map((e) => `${r.file.name}: ${MENSAGEM[e.code] ?? 'arquivo não aceito'}.`),
        ),
      );
      setLendo(true);
      try {
        const novos: ArquivoLido[] = [];
        for (const f of aceitos) {
          const sha = await sha256Hex(await lerBytes(f));
          const url =
            (f.type.startsWith('image/') || f.type.startsWith('video/')) &&
            typeof URL.createObjectURL === 'function'
              ? URL.createObjectURL(f)
              : null;
          if (url) urls.current.push(url);
          let servidor: ArquivoLido['servidor'] = 'indisponivel';
          let servidorMotivo: string | undefined;
          let guardado = false;
          let avisoArmazenamento: string | undefined;
          if (validarNoServidor) {
            try {
              const r = await validarNoServidor(f);
              servidor = r.sha256 === sha ? 'ok' : 'recusado';
              guardado = r.guardado === true;
              if (r.aviso) avisoArmazenamento = r.aviso;
              if (servidor === 'recusado') servidorMotivo = 'o servidor calculou outra assinatura';
            } catch {
              servidor = 'recusado';
              servidorMotivo =
                'o servidor não aceitou o arquivo (formato real, tamanho ou permissão)';
            }
          }
          novos.push({
            chave: `${f.name}-${f.size}-${sha.slice(0, 8)}`,
            nome: f.name,
            tipo: f.type,
            tamanho: f.size,
            sha256: sha,
            previa: url,
            ...(f.type.startsWith('video/') ? { ehVideo: true } : {}),
            correspondencia: aprovados.current.find((m) => m.sha256 === sha) ?? null,
            servidor,
            ...(servidorMotivo ? { servidorMotivo } : {}),
            ...(guardado ? { guardado } : {}),
            ...(avisoArmazenamento ? { avisoArmazenamento } : {}),
          });
        }
        setLidos((antes) => {
          const todos = [
            ...antes,
            ...novos.filter((n) => !antes.some((a) => a.chave === n.chave)),
          ].slice(-MAXIMO_DE_ARQUIVOS);
          aoMudar?.(todos);
          return todos;
        });
      } finally {
        setLendo(false);
      }
    },
    [aoMudar, validarNoServidor],
  );

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    noClick: true,
    noKeyboard: true,
    onDrop: aoSoltar,
    accept: FORMATOS_ACEITOS as unknown as Record<string, string[]>,
    maxSize: TAMANHO_MAXIMO,
    maxFiles: MAXIMO_DE_ARQUIVOS,
    multiple: true,
  });

  return (
    <div className="zona-arquivos-bloco">
      <div
        {...getRootProps({
          className: `zona-arquivos${isDragActive ? ' zona-arquivos-ativa' : ''}`,
        })}
      >
        <input {...getInputProps({ 'aria-label': `${rotulo} (seleção de arquivos)` })} />
        <p>
          {isDragActive
            ? 'Solte os arquivos aqui'
            : 'Arraste imagens ou vídeos para cá, ou escolha no aparelho.'}
        </p>
        <Botao variante="secundario" onClick={open}>
          {rotulo}
        </Botao>
        <p className="nota">
          JPG, PNG, WebP, MP4 ou MOV · até 100 MB cada · até {MAXIMO_DE_ARQUIVOS} por vez
        </p>
      </div>
      <p role="status" className="nota">
        {lendo ? 'Lendo os arquivos neste aparelho…' : ''}
      </p>
      {erros.length ? (
        <ul role="alert" className="zona-arquivos-erros">
          {erros.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      ) : null}
      {lidos.length ? (
        <ul className="zona-arquivos-lista" aria-label="Arquivos selecionados">
          {lidos.map((a) => (
            <li key={a.chave}>
              {a.previa ? (
                <button
                  type="button"
                  className="botao-previa"
                  onClick={() => setAberta(lidos.findIndex((x) => x.chave === a.chave))}
                  aria-label={`Ampliar ${a.nome}`}
                >
                  {a.ehVideo ? (
                    <span aria-hidden="true">🎬</span>
                  ) : (
                    <img
                      src={a.previa}
                      alt={`Prévia de ${a.nome}`}
                      style={{ maxWidth: '6rem', height: 'auto' }}
                    />
                  )}
                </button>
              ) : (
                <span aria-hidden="true">🎬</span>
              )}{' '}
              <strong>{a.nome}</strong> · {tamanhoLegivel(a.tamanho)} · SHA-256{' '}
              {a.sha256.slice(0, 12)}…{' '}
              {validarNoServidor ? (
                a.servidor === 'ok' ? (
                  <Etiqueta tom="sucesso">Validado pelo servidor</Etiqueta>
                ) : (
                  <Etiqueta tom="critico">Recusado pelo servidor: {a.servidorMotivo}</Etiqueta>
                )
              ) : null}{' '}
              {biblioteca.length ? (
                a.correspondencia ? (
                  <Etiqueta tom="sucesso">
                    Corresponde ao ativo aprovado “{a.correspondencia.nome}”
                  </Etiqueta>
                ) : (
                  <Etiqueta tom="atencao">Não está na biblioteca como ativo aprovado</Etiqueta>
                )
              ) : null}{' '}
              {a.guardado ? (
                <Etiqueta tom="sucesso">Guardado no armazenamento privado</Etiqueta>
              ) : a.avisoArmazenamento ? (
                <Etiqueta tom="atencao">Não guardado: armazenamento desativado</Etiqueta>
              ) : null}{' '}
              {!a.correspondencia && a.servidor === 'ok' ? (
                <Link
                  para="/informar?form=material&arquivo=1"
                  onClick={() =>
                    guardarArquivo({
                      nome: a.nome,
                      sha256: a.sha256,
                      formatoArquivo: (a.nome.split('.').pop() ?? '').slice(0, 10).toUpperCase(),
                    })
                  }
                >
                  Cadastrar na biblioteca
                </Link>
              ) : null}
              {a.previa && !a.ehVideo ? (
                <details>
                  <summary>Recortar em 1:1, 4:5 ou 9:16</summary>
                  <RecorteDeImagem
                    url={a.previa}
                    nome={a.nome}
                    tipo={a.tipo}
                    aoGerar={(f) => void aoSoltar([f], [])}
                  />
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <Lightbox
        open={aberta !== null}
        close={() => setAberta(null)}
        index={aberta ?? 0}
        plugins={[Video]}
        slides={lidos
          .filter((a) => a.previa)
          .map((a) =>
            a.ehVideo
              ? { type: 'video' as const, sources: [{ src: a.previa!, type: a.tipo }] }
              : { src: a.previa!, alt: a.nome },
          )}
        carousel={{ finite: true }}
      />
    </div>
  );
}
