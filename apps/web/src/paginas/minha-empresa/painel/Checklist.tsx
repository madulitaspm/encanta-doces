import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Botao } from '../../../componentes/Botao';
import { chaveChecklist, gravarChecklist, lerChecklistGravado } from '../../../preferencias';
import { useSessaoAtiva } from '../../../sessao/SessaoProvider';
import { SecaoPainel } from './SecaoPainel';

/**
 * Checklist do dia. Fica SOMENTE neste aparelho (localStorage), por usuário; nada vai ao servidor
 * nem ao banco. Se o navegador não permitir gravar, a tela avisa e a lista vale até fechar a página.
 */
export interface ItemChecklist {
  id: string;
  texto: string;
  feito: boolean;
}

export const MAX_ITENS = 40;
export const MAX_TEXTO = 120;

/** Lê e valida o que está gravado; qualquer coisa inesperada vira lista vazia (nunca quebra a tela). */
export function lerChecklist(bruto: string | null): ItemChecklist[] {
  if (bruto === null) return [];
  try {
    const dados: unknown = JSON.parse(bruto);
    if (!Array.isArray(dados)) return [];
    const itens: ItemChecklist[] = [];
    for (const x of dados) {
      if (typeof x !== 'object' || x === null) continue;
      const o = x as Record<string, unknown>;
      if (typeof o.id !== 'string' || typeof o.texto !== 'string' || typeof o.feito !== 'boolean')
        continue;
      itens.push({ id: o.id.slice(0, 40), texto: o.texto.slice(0, MAX_TEXTO), feito: o.feito });
      if (itens.length >= MAX_ITENS) break;
    }
    return itens;
  } catch {
    return [];
  }
}

const novoId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function Checklist() {
  const { sessao } = useSessaoAtiva();
  const chave = chaveChecklist(sessao.empresa, sessao.usuario);
  const [itens, setItens] = useState<ItemChecklist[]>(() =>
    lerChecklist(lerChecklistGravado(chave)),
  );
  const [salva, setSalva] = useState(true);
  const [texto, setTexto] = useState('');
  const campo = useRef<HTMLInputElement>(null);
  const idCampo = useId();
  const primeira = useRef(true);

  useEffect(() => {
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    setSalva(gravarChecklist(chave, JSON.stringify(itens)));
  }, [itens, chave]);

  const adicionar = (e: FormEvent) => {
    e.preventDefault();
    const t = texto.trim().slice(0, MAX_TEXTO);
    if (t === '' || itens.length >= MAX_ITENS) return;
    setItens([...itens, { id: novoId(), texto: t, feito: false }]);
    setTexto('');
    campo.current?.focus();
  };
  const feitas = itens.filter((i) => i.feito).length;

  return (
    <SecaoPainel
      titulo="Checklist do dia"
      className="painel-checklist"
      fonte="lista pessoal, guardada só neste aparelho (não vem do servidor)"
      selo={<span className="nota-mao">para não esquecer ♡</span>}
    >
      <p className="nota" role="note">
        {salva
          ? 'Salvo neste aparelho. Não vai para o servidor e não aparece em outros aparelhos.'
          : 'Não foi possível salvar neste aparelho: a lista vale só até fechar esta página.'}{' '}
        Não escreva dados de clientes nem senhas aqui.
      </p>
      {itens.length === 0 ? (
        <p className="estado estado-vazio">
          Nada na lista ainda. Anote o que não pode ficar para depois.
        </p>
      ) : (
        <>
          <p className="nota" aria-live="polite">
            {feitas} de {itens.length} {itens.length === 1 ? 'item concluído' : 'itens concluídos'}.
          </p>
          <ul className="checklist">
            {itens.map((i) => (
              <li key={i.id} className={i.feito ? 'feito' : undefined}>
                <label className="campo-caixa">
                  <input
                    type="checkbox"
                    checked={i.feito}
                    onChange={() =>
                      setItens(itens.map((x) => (x.id === i.id ? { ...x, feito: !x.feito } : x)))
                    }
                  />
                  <span>{i.texto}</span>
                </label>
                <button
                  type="button"
                  className="checklist-remover"
                  aria-label={`Remover: ${i.texto}`}
                  onClick={() => setItens(itens.filter((x) => x.id !== i.id))}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <form className="checklist-form" onSubmit={adicionar}>
        <div className="campo">
          <label htmlFor={idCampo}>Novo item</label>
          <input
            id={idCampo}
            ref={campo}
            type="text"
            maxLength={MAX_TEXTO}
            value={texto}
            disabled={itens.length >= MAX_ITENS}
            onChange={(e) => setTexto(e.target.value)}
          />
        </div>
        <Botao
          type="submit"
          variante="secundario"
          disabled={texto.trim() === '' || itens.length >= MAX_ITENS}
        >
          Adicionar
        </Botao>
        {feitas > 0 ? (
          <Botao variante="secundario" onClick={() => setItens(itens.filter((i) => !i.feito))}>
            Limpar concluídos
          </Botao>
        ) : null}
      </form>
      {itens.length >= MAX_ITENS ? (
        <p className="nota">Limite de {MAX_ITENS} itens. Limpe os concluídos para continuar.</p>
      ) : null}
    </SecaoPainel>
  );
}
