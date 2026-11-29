import { useId, useMemo, useRef, useState } from 'react';
import { ErroApi } from '../../api/erros';
import { useConsulta } from '../../api/useConsulta';
import { criarValidadorCompromissos } from '../../api/validadores';
import { validarEntradaCriada, type EntradaCriada } from '../../api/validadores03d';
import { validarLotes } from '../../api/validadores03c';
import { Botao } from '../../componentes/Botao';
import { Campo } from '../../componentes/Campo';
import { EstadoCarregando, EstadoErro } from '../../componentes/estados';
import { formatarMilesimos } from '../../formato/quantidade';
import { exibicaoReduzidaPermitida, veTextoLivre } from '../../seguranca';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { useNomes } from '../comum/useNomes';
import { idCurto } from '../comum/rotulos03c';
import { formatarData } from '../minha-empresa/periodo';
import {
  validarCampos,
  type CampoDef,
  type FormularioDef,
  type OpcaoCampo,
  type Valores,
} from './formularios';

/** Chave de repetição: o MESMO envio (mesmo conteúdo) nunca vira duas entradas. */
function novaChave(): string {
  if (typeof crypto.randomUUID === 'function') return `web-${crypto.randomUUID()}`;
  const b = crypto.getRandomValues(new Uint8Array(16));
  return `web-${[...b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

const ROTULO_TIPO_COMPROMISSO: Readonly<Record<string, string>> = {
  entrega: 'Entrega',
  pedido: 'Pedido',
  fornecedor: 'Fornecedor',
  tarefa: 'Tarefa',
  obrigacao: 'Obrigação',
  campanha: 'Campanha',
};

export interface MensagemEnvio {
  titulo: string;
  orientacao: string;
  /** O envio pode ter sido registrado: o reenvio idêntico é seguro (mesma chave). */
  incerto: boolean;
  /** A tela mostrada está desatualizada: recarregar antes de tentar de novo. */
  recarregar: boolean;
}

/** Tradução de erros do envio, sem texto livre do servidor. */
export function mensagemDeEnvio(e: ErroApi, formulario: FormularioDef): MensagemEnvio {
  if (e.codigo === 'CONTEUDO_INVALIDO' || e.codigo === 'ENTRADA_INVALIDA') {
    const campos = new Set<string>();
    const problemas = e.detalhes.problemas;
    if (Array.isArray(problemas))
      for (const p of problemas) {
        const raiz = Array.isArray(p) ? String(p[0] ?? '') : '';
        const campo = formulario.campos.find((c) => c.id === raiz);
        if (campo) campos.add(campo.rotulo);
      }
    return {
      titulo: 'O servidor não aceitou o conteúdo.',
      orientacao: campos.size
        ? `Confira: ${[...campos].join(', ')}. Nada foi registrado.`
        : 'Confira os campos. Nada foi registrado.',
      incerto: false,
      recarregar: false,
    };
  }
  if (e.codigo === 'SEM_PERMISSAO_PARA_O_TIPO')
    return {
      titulo: 'Seu perfil não pode registrar este tipo de entrada.',
      orientacao: 'O servidor recusou; nada foi registrado.',
      incerto: false,
      recarregar: false,
    };
  if (e.codigo === 'CHAVE_IDEMPOTENCIA_CONFLITANTE')
    return {
      titulo: 'Este envio já foi feito com outro conteúdo.',
      orientacao: 'Revise os campos e envie de novo; será um envio novo.',
      incerto: false,
      recarregar: false,
    };
  if (e.codigo === 'VERSAO_OBSOLETA' || e.codigo === 'GRUPO_SEM_PROPOSTAS_ABERTAS')
    return {
      titulo: 'A proposta mudou ou já foi decidida.',
      orientacao: 'Nada foi registrado. Atualize a tela e confira antes de corrigir.',
      incerto: false,
      recarregar: true,
    };
  if (e.tipo === 'sem-permissao')
    return {
      titulo: 'Seu perfil não tem permissão para esta ação.',
      orientacao: 'O servidor recusou; nada foi registrado.',
      incerto: false,
      recarregar: false,
    };
  if (e.tipo === 'nao-encontrado')
    return {
      titulo: 'Não encontramos o item informado.',
      orientacao: 'Nada foi registrado. Atualize a tela e tente de novo.',
      incerto: false,
      recarregar: true,
    };
  // rede, resposta inválida, 5xx: o servidor pode ter registrado.
  return {
    titulo: 'Não foi possível confirmar o envio.',
    orientacao:
      'A entrada pode ter sido registrada. Se enviar de novo sem mudar nada, o servidor reconhece o mesmo envio e não duplica.',
    incerto: true,
    recarregar: false,
  };
}

function CampoDeLista({
  def,
  valor,
  aoMudar,
  erro,
  desabilitado,
}: {
  def: CampoDef;
  valor: string;
  aoMudar: (v: string) => void;
  erro: string | undefined;
  desabilitado: boolean;
}) {
  const { sessao } = useSessaoAtiva();
  const nomes = useNomes();
  const validarCompromissos = useMemo(
    () => criarValidadorCompromissos(sessao.perfil),
    [sessao.perfil],
  );
  // A lista de compromissos traz textos livres (N6): para perfis restritos só abre em ambiente
  // de dados fictícios enquanto a proteção do servidor não for auditada (portão fail-closed).
  const bloqueado =
    def.tipo === 'compromisso' && !veTextoLivre(sessao.perfil) && !exibicaoReduzidaPermitida();
  const lotes = useConsulta(def.tipo === 'lote' ? '/api/estoque/lotes' : null, validarLotes);
  const compromissos = useConsulta(
    def.tipo === 'compromisso' && !bloqueado ? '/api/compromissos' : null,
    validarCompromissos,
  );
  const consulta = def.tipo === 'lote' ? lotes : compromissos;
  const id = useId();
  let opcoes: OpcaoCampo[] = [];
  if (def.tipo === 'lote' && lotes.estado.tipo === 'ok')
    opcoes = lotes.estado.dados.lotes.map((l) => {
      const itemId = l.itemTipo === 'insumo' ? (l.insumoId ?? '') : (l.produtoId ?? '');
      return {
        valor: l.id,
        rotulo: `#${idCurto(l.id)} · ${nomes.nomeItem(l.itemTipo, itemId)} · saldo ${formatarMilesimos(l.saldoMilesimos, nomes.unidadeItem(l.itemTipo, itemId))}`,
      };
    });
  if (def.tipo === 'compromisso' && compromissos.estado.tipo === 'ok')
    opcoes = compromissos.estado.dados
      .filter((c) => c.estado === 'pendente')
      .map((c) => ({
        valor: c.id,
        rotulo: `#${idCurto(c.id)} · ${ROTULO_TIPO_COMPROMISSO[c.tipo] ?? c.tipo} · prazo ${c.prazo ? formatarData(c.prazo) : 'a confirmar'}${c.descricao ? ` · ${c.descricao}` : ''}`,
      }));
  // Valor travado (correção): mostra mesmo que a lista não o traga.
  if (valor && !opcoes.some((o) => o.valor === valor))
    opcoes = [{ valor, rotulo: `#${idCurto(valor)}` }, ...opcoes];

  if (bloqueado)
    return (
      <p className="estado estado-sem-permissao" role="status">
        A lista de compromissos fica bloqueada para o seu perfil até que a proteção do servidor
        (regra fixa N4/N6) esteja auditada. Nenhum dado foi carregado.
      </p>
    );
  if (consulta.estado.tipo === 'erro')
    return <EstadoErro erro={consulta.estado.erro} aoTentarDeNovo={consulta.recarregar} />;
  if (consulta.estado.tipo !== 'ok' && !valor)
    return <EstadoCarregando rotulo="Carregando opções" />;
  return (
    <div className="campo">
      <label htmlFor={id}>{def.rotulo}</label>
      <select
        id={id}
        value={valor}
        disabled={desabilitado}
        aria-invalid={erro ? true : undefined}
        onChange={(e) => aoMudar(e.target.value)}
      >
        <option value="">Selecione…</option>
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.rotulo}
          </option>
        ))}
      </select>
      {opcoes.length === 0 && consulta.estado.tipo === 'ok' ? (
        <p className="campo-ajuda">
          {def.tipo === 'lote' ? 'Nenhum lote disponível.' : 'Nenhum compromisso pendente.'}
        </p>
      ) : null}
      {erro ? <p className="campo-erro">{erro}</p> : null}
    </div>
  );
}

function CampoGenerico({
  def,
  valor,
  aoMudar,
  erro,
  desabilitado,
}: {
  def: CampoDef;
  valor: string;
  aoMudar: (v: string) => void;
  erro: string | undefined;
  desabilitado: boolean;
}) {
  const { sessao } = useSessaoAtiva();
  const id = useId();
  const rotulo = `${def.rotulo}${def.obrigatorio ? '' : ' (opcional)'}`;
  if (def.tipo === 'lote' || def.tipo === 'compromisso')
    return (
      <CampoDeLista
        def={{ ...def, rotulo }}
        valor={valor}
        aoMudar={aoMudar}
        erro={erro}
        desabilitado={desabilitado}
      />
    );
  if (def.tipo === 'selecao') {
    const opcoes = typeof def.opcoes === 'function' ? def.opcoes(sessao) : (def.opcoes ?? []);
    return (
      <div className="campo">
        <label htmlFor={id}>{rotulo}</label>
        <select
          id={id}
          value={valor}
          disabled={desabilitado}
          aria-invalid={erro ? true : undefined}
          onChange={(e) => aoMudar(e.target.value)}
        >
          <option value="">Selecione…</option>
          {opcoes.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </select>
        {erro ? <p className="campo-erro">{erro}</p> : null}
      </div>
    );
  }
  if (def.tipo === 'textoLongo')
    return (
      <div className="campo">
        <label htmlFor={id}>{rotulo}</label>
        <textarea
          id={id}
          rows={3}
          value={valor}
          disabled={desabilitado}
          {...(def.maximo ? { maxLength: def.maximo } : {})}
          aria-invalid={erro ? true : undefined}
          onChange={(e) => aoMudar(e.target.value)}
        />
        {erro ? <p className="campo-erro">{erro}</p> : null}
      </div>
    );
  return (
    <Campo
      rotulo={rotulo}
      value={valor}
      disabled={desabilitado}
      erro={erro ?? null}
      {...(def.ajuda ? { ajuda: def.ajuda } : {})}
      type={def.tipo === 'data' ? 'date' : 'text'}
      {...(def.tipo === 'decimal' ? { inputMode: 'decimal' as const } : {})}
      {...(def.maximo && def.tipo !== 'data' ? { maxLength: def.maximo } : {})}
      onChange={(e) => aoMudar(e.target.value)}
    />
  );
}

/**
 * Formulário de UMA entrada estruturada. Garantias:
 *  - um envio por vez (trava síncrona + botão desabilitado);
 *  - chave de repetição presa ao conteúdo: reenviar o mesmo conteúdo após um erro de rede não
 *    duplica; mudar qualquer campo gera um envio novo;
 *  - nunca reenvia sozinho; nunca guarda o conteúdo fora da memória da tela (sem localStorage);
 *  - o servidor valida tudo (conteúdo, permissão por tipo): a tela só evita pedidos inválidos.
 */
export function FormularioEntrada({
  formulario,
  inicial = {},
  travados = [],
  destino,
  rotuloEnviar,
  aoEnviado,
  aoRecarregar,
  aoCancelar,
}: {
  formulario: FormularioDef;
  inicial?: Valores;
  travados?: readonly string[];
  destino: (
    conteudo: Record<string, unknown>,
    chave: string,
  ) => { caminho: string; corpo: unknown };
  rotuloEnviar: string;
  aoEnviado: (r: EntradaCriada) => void;
  aoRecarregar?: () => void;
  aoCancelar?: () => void;
}) {
  const { cliente } = useSessaoAtiva();
  const [valores, setValores] = useState<Record<string, string>>({ ...inicial });
  const [erros, setErros] = useState<Record<string, string>>({});
  const [chave, setChave] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<MensagemEnvio | null>(null);
  const trava = useRef(false);

  const mudar = (campo: string, v: string) => {
    setValores((a) => ({ ...a, [campo]: v }));
    setErros((a) =>
      campo in a ? Object.fromEntries(Object.entries(a).filter(([k]) => k !== campo)) : a,
    );
    setChave(null); // conteúdo novo = envio novo
    setFalha(null);
  };

  const enviar = async () => {
    if (trava.current) return;
    const e = validarCampos(formulario, valores);
    setErros(e);
    if (Object.keys(e).length > 0) return;
    trava.current = true;
    setEnviando(true);
    setFalha(null);
    const k = chave ?? novaChave();
    setChave(k);
    try {
      const { caminho, corpo } = destino(formulario.montar(valores), k);
      const r = await cliente.enviar(caminho, corpo, validarEntradaCriada);
      setChave(null);
      aoEnviado(r);
    } catch (x) {
      const erro = x instanceof ErroApi ? x : new ErroApi('rede');
      if (erro.tipo === 'cancelado') return;
      const m = mensagemDeEnvio(erro, formulario);
      if (!m.incerto) setChave(null);
      setFalha(m);
    } finally {
      trava.current = false;
      setEnviando(false);
    }
  };

  return (
    <form
      className="formulario-entrada"
      noValidate
      onSubmit={(ev) => {
        ev.preventDefault();
        void enviar();
      }}
      aria-label={formulario.titulo}
    >
      {formulario.campos.map((c) => (
        <CampoGenerico
          key={c.id}
          def={c}
          valor={valores[c.id] ?? ''}
          aoMudar={(v) => mudar(c.id, v)}
          erro={erros[c.id]}
          desabilitado={enviando || travados.includes(c.id)}
        />
      ))}
      {Object.keys(erros).length > 0 ? (
        <p className="campo-erro" role="alert">
          Corrija os campos indicados antes de enviar.
        </p>
      ) : null}
      {falha ? (
        <div className="estado estado-erro" role="alert">
          <p>
            <strong>{falha.titulo}</strong> {falha.orientacao}
          </p>
          {falha.recarregar && aoRecarregar ? (
            <Botao variante="secundario" onClick={aoRecarregar}>
              Atualizar
            </Botao>
          ) : null}
        </div>
      ) : null}
      <div className="linha-botoes">
        <Botao type="submit" disabled={enviando}>
          {enviando ? 'Enviando…' : rotuloEnviar}
        </Botao>
        {aoCancelar ? (
          <Botao variante="secundario" disabled={enviando} onClick={aoCancelar}>
            Cancelar
          </Botao>
        ) : null}
      </div>
    </form>
  );
}
