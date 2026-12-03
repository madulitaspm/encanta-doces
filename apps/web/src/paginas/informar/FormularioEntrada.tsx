import { useId, useMemo, useRef, useState } from 'react';
import { useAgora } from '../../app/relogio';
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
import { useFuso, useSessaoAtiva } from '../../sessao/SessaoProvider';
import { useNomes } from '../comum/useNomes';
import { idCurto } from '../comum/rotulos03c';
import { dataNoFuso, formatarData } from '../minha-empresa/periodo';
import {
  ProvedorDeOpcoes,
  TIPOS_DE_LISTA,
  useItensDoPedido,
  useOpcoes,
  type TipoDeLista,
} from './opcoes';
import {
  campoComObrigatoriedade,
  linhasDe,
  serializarLinhas,
  validarCampos,
  type CampoDef,
  type FormularioDef,
  type OpcaoCampo,
  type TipoCampo,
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

/** Seletor de um cadastro existente (receita, produto, insumo, fornecedor, conta, pedido). */
function CampoSeletor({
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
  const id = useId();
  const l = useOpcoes().lista(def.tipo as TipoDeLista);
  if (l.situacao === 'sem-permissao')
    return (
      <p className="estado estado-sem-permissao" role="status">
        Seu perfil não pode listar {def.rotulo.toLowerCase()}. Nada foi carregado.
      </p>
    );
  if (l.situacao === 'erro')
    return <EstadoErro erro={new ErroApi('rede')} aoTentarDeNovo={l.recarregar} />;
  if (l.situacao === 'carregando') return <EstadoCarregando rotulo={`Carregando ${def.rotulo}`} />;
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
        {l.opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.rotulo}
          </option>
        ))}
      </select>
      {l.opcoes.length === 0 ? (
        <p className="campo-ajuda">{def.vazioAjuda ?? 'Nada cadastrado ainda.'}</p>
      ) : null}
      {erro ? <p className="campo-erro">{erro}</p> : null}
    </div>
  );
}

/** Item de um pedido já escolhido (entrega parcial). */
function CampoItemDoPedido({
  def,
  valor,
  aoMudar,
  erro,
  desabilitado,
  pedidoId,
}: {
  def: CampoDef;
  valor: string;
  aoMudar: (v: string) => void;
  erro: string | undefined;
  desabilitado: boolean;
  pedidoId: string;
}) {
  const id = useId();
  const it = useItensDoPedido(pedidoId);
  return (
    <div className="campo">
      <label htmlFor={id}>{def.rotulo}</label>
      <select
        id={id}
        value={valor}
        disabled={desabilitado || it.situacao !== 'ok'}
        aria-invalid={erro ? true : undefined}
        onChange={(e) => aoMudar(e.target.value)}
      >
        <option value="">Selecione…</option>
        {it.opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.rotulo}
          </option>
        ))}
      </select>
      {it.situacao === 'sem-pedido' ? (
        <p className="campo-ajuda">Escolha primeiro o pedido.</p>
      ) : it.situacao === 'carregando' ? (
        <p className="campo-ajuda">Carregando os itens do pedido…</p>
      ) : it.situacao === 'erro' ? (
        <p className="campo-erro">Não foi possível carregar os itens do pedido.</p>
      ) : null}
      {erro ? <p className="campo-erro">{erro}</p> : null}
    </div>
  );
}

/** Grupo repetível de linhas (itens). As linhas ficam em `valores` como JSON; nada é calculado. */
function CampoItens({
  def,
  valor,
  aoMudar,
  erros,
  desabilitado,
  valoresDoFormulario,
}: {
  def: CampoDef;
  valor: string;
  aoMudar: (v: string) => void;
  erros: Record<string, string>;
  desabilitado: boolean;
  valoresDoFormulario: Valores;
}) {
  const linhas = linhasDe(valor);
  const colunas = def.colunas ?? [];
  const maximo = def.maximoLinhas ?? 200;
  const minimo = def.obrigatorio ? Math.max(1, def.minimoLinhas ?? 1) : (def.minimoLinhas ?? 0);
  const gravar = (novas: Valores[]) => aoMudar(serializarLinhas(novas));
  const vazia = Object.fromEntries(colunas.map((c) => [c.id, '']));
  return (
    <fieldset className="grupo-itens">
      <legend>{def.rotulo}</legend>
      {linhas.length === 0 ? <p className="campo-ajuda">Nenhum item adicionado.</p> : null}
      {linhas.map((l, i) => (
        <fieldset key={i} className="item-da-lista">
          <legend>Item {i + 1}</legend>
          {colunas.map((col) => (
            <CampoGenerico
              key={col.id}
              def={col}
              valor={l[col.id] ?? ''}
              aoMudar={(v) => gravar(linhas.map((x, k) => (k === i ? { ...x, [col.id]: v } : x)))}
              erro={erros[`${def.id}.${i}.${col.id}`]}
              erros={erros}
              desabilitado={desabilitado}
              valoresDoFormulario={valoresDoFormulario}
              {...(col.dependeDe ? { pedidoId: valoresDoFormulario[col.dependeDe] ?? '' } : {})}
            />
          ))}
          <Botao
            variante="secundario"
            disabled={desabilitado || linhas.length <= minimo}
            onClick={() => gravar(linhas.filter((_, k) => k !== i))}
          >
            Remover item {i + 1}
          </Botao>
        </fieldset>
      ))}
      <div className="linha-botoes">
        <Botao
          variante="secundario"
          disabled={desabilitado || linhas.length >= maximo}
          onClick={() => gravar([...linhas, { ...vazia }])}
        >
          Adicionar item
        </Botao>
      </div>
      {erros[def.id] ? <p className="campo-erro">{erros[def.id]}</p> : null}
    </fieldset>
  );
}

function CampoGenerico({
  def,
  valor,
  aoMudar,
  erro,
  erros = {},
  desabilitado,
  valoresDoFormulario = {},
  pedidoId,
}: {
  def: CampoDef;
  valor: string;
  aoMudar: (v: string) => void;
  erro: string | undefined;
  erros?: Record<string, string>;
  desabilitado: boolean;
  valoresDoFormulario?: Valores;
  pedidoId?: string;
}) {
  const { sessao } = useSessaoAtiva();
  const id = useId();
  const rotulo = `${def.rotulo}${def.obrigatorio ? '' : ' (opcional)'}`;
  if (def.tipo === 'itens')
    return (
      <CampoItens
        def={def}
        valor={valor}
        aoMudar={aoMudar}
        erros={erros}
        desabilitado={desabilitado}
        valoresDoFormulario={valoresDoFormulario}
      />
    );
  if (TIPOS_DE_LISTA.includes(def.tipo))
    return (
      <CampoSeletor
        def={{ ...def, rotulo }}
        valor={valor}
        aoMudar={aoMudar}
        erro={erro}
        desabilitado={desabilitado}
      />
    );
  if (def.tipo === 'pedidoItem')
    return (
      <CampoItemDoPedido
        def={{ ...def, rotulo }}
        valor={valor}
        aoMudar={aoMudar}
        erro={erro}
        desabilitado={desabilitado}
        pedidoId={pedidoId ?? ''}
      />
    );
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
      {...(def.tipo === 'decimal' || def.tipo === 'dinheiro'
        ? { inputMode: 'decimal' as const }
        : def.tipo === 'inteiro'
          ? { inputMode: 'numeric' as const }
          : {})}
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
function FormularioInterno({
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
  const opcoes = useOpcoes();
  const fuso = useFuso();
  const agora = useAgora();
  const [valores, setValores] = useState<Record<string, string>>(() => {
    // Valores iniciais: o que veio da correção e a data de hoje (fuso da empresa) nos campos de data.
    const hoje = dataNoFuso(agora(), fuso);
    const base: Record<string, string> = {};
    for (const c of formulario.campos) if (c.padrao === 'hoje') base[c.id] = hoje;
    return { ...base, ...inicial };
  });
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
      const { caminho, corpo } = destino(formulario.montar(valores, opcoes.montagem), k);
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
          def={campoComObrigatoriedade(c, valores)}
          valor={valores[c.id] ?? ''}
          aoMudar={(v) => mudar(c.id, v)}
          erro={erros[c.id]}
          erros={erros}
          valoresDoFormulario={valores}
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

/** Tipos de seletor que o formulário usa (campos e colunas): só eles são consultados. */
const tiposUsados = (f: FormularioDef): Set<TipoCampo> => {
  const usados = new Set<TipoCampo>();
  for (const c of f.campos) {
    usados.add(c.tipo);
    for (const col of c.colunas ?? []) usados.add(col.tipo);
  }
  return usados;
};

export function FormularioEntrada(props: Parameters<typeof FormularioInterno>[0]) {
  const usadas = useMemo(() => tiposUsados(props.formulario), [props.formulario]);
  return (
    <ProvedorDeOpcoes usadas={usadas}>
      <FormularioInterno {...props} />
    </ProvedorDeOpcoes>
  );
}
