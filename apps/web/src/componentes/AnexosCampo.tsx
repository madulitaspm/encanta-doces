import { useId, useRef } from 'react';
import { formatarTamanho } from '../formato/arquivo';
import {
  ACEITA,
  AVISO_ORIGINAL,
  MAX_POR_ENVIO,
  type EstadoAnexo,
  type ItemAnexo,
} from '../anexos/anexos';
import { Botao } from './Botao';
import { Icone } from './Icone';

const ROTULO: Readonly<Record<EstadoAnexo, string>> = {
  preparado: 'Pronto para enviar',
  enviando: 'Enviando…',
  lendo: 'Lendo o documento…',
  pronto: 'Lido',
  falhou: 'Não foi possível ler',
};

function resultado(i: ItemAnexo): string | null {
  if (i.estado === 'falhou') return i.motivo ?? null;
  if (i.estado !== 'pronto') return null;
  const partes = [`${i.trechos ?? 0} trecho(s) lido(s)`];
  if (i.paginas) partes.push(`${i.paginas} página(s)`);
  if (i.reaproveitado) partes.push('já lido antes, sem nova leitura');
  if (i.truncado) partes.push('documento longo: guardei só o começo');
  return partes.join(' · ');
}

/**
 * Clipe de anexos (PDF, TXT, CSV): escolher, ver o estado de cada arquivo e remover antes do envio.
 * É só apresentação: o envio e a leitura acontecem em `useAnexos`.
 */
export function AnexosCampo({
  itens,
  aoEscolher,
  aoRemover,
  desabilitado = false,
}: {
  itens: readonly ItemAnexo[];
  aoEscolher: (arquivos: File[]) => void;
  aoRemover: (chave: string) => void;
  desabilitado?: boolean;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const id = useId();
  return (
    <div className="anexos">
      <div className="linha-botoes">
        <Botao
          variante="secundario"
          type="button"
          disabled={desabilitado}
          aria-describedby={`${id}-aviso`}
          onClick={() => entrada.current?.click()}
        >
          <Icone nome="clipe" tamanho={18} /> Anexar documento
        </Botao>
        <input
          ref={entrada}
          type="file"
          multiple
          accept={ACEITA}
          className="so-leitor"
          tabIndex={-1}
          aria-label="Escolher documentos para anexar (PDF, TXT ou CSV)"
          onChange={(e) => {
            const arquivos = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (arquivos.length > 0) aoEscolher(arquivos);
          }}
        />
      </div>
      <p className="campo-ajuda" id={`${id}-aviso`}>
        PDF, TXT ou CSV, até 10 MB e 20 páginas, no máximo {MAX_POR_ENVIO} por envio.{' '}
        {AVISO_ORIGINAL}
      </p>
      {itens.length > 0 ? (
        <ul className="lista-simples anexos-lista" aria-label="Documentos anexados">
          {itens.map((i) => {
            const r = resultado(i);
            return (
              <li key={i.chave} className={`anexo anexo-${i.estado}`}>
                <span className="anexo-nome">
                  <Icone nome="clipe" tamanho={16} /> {i.nome}{' '}
                  <small>({formatarTamanho(i.tamanho)})</small>
                </span>
                <span className="anexo-estado" role="status">
                  {ROTULO[i.estado]}
                </span>
                {r ? (
                  <span className={i.estado === 'falhou' ? 'campo-erro' : 'campo-ajuda'}>{r}</span>
                ) : null}
                <Botao
                  variante="secundario"
                  type="button"
                  disabled={desabilitado && i.estado !== 'falhou'}
                  aria-label={`Remover o anexo ${i.nome}`}
                  onClick={() => aoRemover(i.chave)}
                >
                  Remover
                </Botao>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
