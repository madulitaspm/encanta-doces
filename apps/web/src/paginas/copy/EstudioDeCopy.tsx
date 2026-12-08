import { useState, type FormEvent } from 'react';
import { useConsulta } from '../../api/useConsulta';
import {
  validarConteudos,
  validarResultadoEstudio,
  type ResultadoEstudio,
} from '../../api/validadoresConclusao';
import { validarCardapio } from '../../api/validadoresCompras';
import { Link } from '../../app/roteador';
import { Botao } from '../../componentes/Botao';
import { Campo } from '../../componentes/Campo';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao } from '../../componentes/Secao';
import { guardarRascunho } from './rascunho';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';

const FORMATOS = [
  ['legenda', 'Legenda (Instagram/Facebook)'],
  ['reels', 'Roteiro de Reels'],
  ['stories', 'Sequência de Stories'],
  ['carrossel', 'Texto de carrossel'],
  ['venda', 'Copy de vendas'],
  ['whatsapp', 'Mensagem de WhatsApp'],
  ['objecao', 'Tratamento de objeção'],
] as const;
const ESTRUTURAS = [
  ['livre', 'Gancho, corpo e chamada'],
  ['aida', 'AIDA (atenção, interesse, desejo, ação)'],
  ['pas', 'PAS (problema, agitação, solução)'],
  ['bab', 'BAB (antes, depois, ponte)'],
  ['fab', 'FAB (característica, vantagem, benefício)'],
] as const;
const OBJETIVOS = [
  ['divulgar', 'Divulgar'],
  ['promocao', 'Promoção'],
  ['recompra', 'Recompra'],
  ['combo', 'Combo'],
] as const;
const TONS = [
  ['carinhoso', 'Carinhoso'],
  ['direto', 'Direto'],
  ['festivo', 'Festivo'],
] as const;
const PLATAFORMAS = [
  ['instagram', 'Instagram'],
  ['facebook', 'Facebook'],
  ['whatsapp', 'WhatsApp'],
] as const;

function Selecao({
  rotulo,
  valor,
  aoMudar,
  opcoes,
}: {
  rotulo: string;
  valor: string;
  aoMudar: (v: string) => void;
  opcoes: readonly (readonly [string, string])[];
}) {
  return (
    <div className="campo">
      <label>
        {rotulo}
        <select value={valor} onChange={(e) => aoMudar(e.target.value)}>
          {opcoes.map(([v, r]) => (
            <option key={v} value={v}>
              {r}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/**
 * Estúdio de copy: monta, varia e revisa textos com os dados REAIS do sistema (produto, preço vigente
 * se a política permitir, campanha) e o que você informar. O cálculo é do servidor, sem IA; nada é
 * publicado nem gravado aqui. Para guardar, o texto vai ao Informar como rascunho e à Central.
 */
export function EstudioDeCopy() {
  const { cliente } = useSessaoAtiva();
  const produtos = useConsulta('/api/memoria/produtos', validarCardapio);
  const conteudos = useConsulta('/api/conteudos', validarConteudos);
  const [v, setV] = useState({
    produto: '',
    campanha: '',
    formato: 'legenda',
    estrutura: 'livre',
    objetivo: 'divulgar',
    plataforma: 'instagram',
    tom: 'carinhoso',
    publico: '',
    detalhe: '',
    objecao: '',
  });
  const [incluirPreco, setIncluirPreco] = useState(false);
  const [r, setR] = useState<ResultadoEstudio | null>(null);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const mudar = (k: keyof typeof v) => (x: string) => setV((a) => ({ ...a, [k]: x }));

  const corpo = (acao: string) => ({
    acao,
    formato: v.formato,
    estrutura: v.estrutura,
    objetivo: v.objetivo,
    plataforma: v.plataforma,
    tom: v.tom,
    incluir_preco: incluirPreco,
    ...(v.produto ? { produto_id: v.produto } : {}),
    ...(v.campanha ? { campanha_id: v.campanha } : {}),
    ...(v.publico.trim().length >= 2 ? { publico: v.publico.trim() } : {}),
    ...(v.detalhe.trim().length >= 3 ? { detalhe: v.detalhe.trim() } : {}),
    ...(v.objecao.trim().length >= 3 ? { objecao: v.objecao.trim() } : {}),
    ...(acao === 'revisar' ? { texto } : {}),
  });
  const chamar = async (acao: 'criar' | 'variar' | 'revisar') => {
    setErro(null);
    setOcupado(true);
    try {
      const res = await cliente.enviar(
        '/api/social/copy/estudio',
        corpo(acao),
        validarResultadoEstudio,
      );
      if (acao === 'revisar') setR((a) => (a ? { ...a, revisao: res.revisao } : { ...res }));
      else {
        setR(res);
        if (acao === 'criar' && res.disponivel) setTexto(res.texto);
      }
    } catch {
      setErro('Não foi possível montar o texto agora. Confira os campos e tente de novo.');
    } finally {
      setOcupado(false);
    }
  };
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    void chamar('criar');
  };
  const levarAoInformar = () => {
    const nomeProduto =
      produtos.estado.tipo === 'ok'
        ? produtos.estado.dados.find((p) => p.id === v.produto)?.nome
        : undefined;
    guardarRascunho({
      titulo: `${nomeProduto ?? 'Publicação'} (rascunho do estúdio)`.slice(0, 200),
      plataforma: PLATAFORMAS.find(([k]) => k === v.plataforma)?.[1] ?? 'Instagram',
      formato: FORMATOS.find(([k]) => k === v.formato)?.[1] ?? 'Legenda',
      legenda: texto.slice(0, 2200),
    });
  };

  return (
    <>
      <h1>Estúdio de copy</h1>
      <p className="nota">
        Os textos usam só o que está registrado no sistema e o que você informar: nada de preço,
        estoque, prazo ou resultado inventado. Para refinar com o Feiticeiro, o Estrategista ou o
        Mensageiro, converse com o <Link para="/conselho/conteudo">Feiticeiro</Link>,{' '}
        <Link para="/conselho/vendas">Estrategista</Link> ou{' '}
        <Link para="/conselho/atendimento">Mensageiro</Link>.
      </p>
      <Secao titulo="Pedido">
        <form onSubmit={enviar} aria-label="Pedido de texto">
          <Carga
            estado={produtos.estado}
            recarregar={produtos.recarregar}
            rotulo="Carregando produtos"
          >
            {(lista) => (
              <Selecao
                rotulo="Produto"
                valor={v.produto}
                aoMudar={mudar('produto')}
                opcoes={[['', 'Escolha um produto'], ...lista.map((p) => [p.id, p.nome] as const)]}
              />
            )}
          </Carga>
          <Carga
            estado={conteudos.estado}
            recarregar={conteudos.recarregar}
            rotulo="Carregando campanhas"
          >
            {(lista) => (
              <Selecao
                rotulo="Campanha (opcional)"
                valor={v.campanha}
                aoMudar={mudar('campanha')}
                opcoes={[
                  ['', 'Sem campanha'],
                  ...lista
                    .filter((c) => c.categoria === 'campanha')
                    .map((c) => [c.id, c.titulo] as const),
                ]}
              />
            )}
          </Carga>
          <Selecao
            rotulo="Formato"
            valor={v.formato}
            aoMudar={mudar('formato')}
            opcoes={FORMATOS}
          />
          <Selecao
            rotulo="Estrutura"
            valor={v.estrutura}
            aoMudar={mudar('estrutura')}
            opcoes={ESTRUTURAS}
          />
          <Selecao
            rotulo="Objetivo"
            valor={v.objetivo}
            aoMudar={mudar('objetivo')}
            opcoes={OBJETIVOS}
          />
          <Selecao
            rotulo="Plataforma"
            valor={v.plataforma}
            aoMudar={mudar('plataforma')}
            opcoes={PLATAFORMAS}
          />
          <Selecao rotulo="Tom de comunicação" valor={v.tom} aoMudar={mudar('tom')} opcoes={TONS} />
          <Campo
            rotulo="Público (opcional)"
            value={v.publico}
            maxLength={120}
            onChange={(e) => mudar('publico')(e.target.value)}
          />
          <Campo
            rotulo="Detalhe informado por você (característica, condição, prazo ou valor)"
            value={v.detalhe}
            maxLength={500}
            ajuda="Obrigatório para promoção, combo, venda, FAB e objeção."
            onChange={(e) => mudar('detalhe')(e.target.value)}
          />
          {v.formato === 'objecao' ? (
            <Campo
              rotulo="Objeção do cliente, nas palavras dele"
              value={v.objecao}
              maxLength={300}
              onChange={(e) => mudar('objecao')(e.target.value)}
            />
          ) : null}
          <label>
            <input
              type="checkbox"
              checked={incluirPreco}
              onChange={(e) => setIncluirPreco(e.target.checked)}
            />{' '}
            Incluir o preço vigente do produto
          </label>
          <Botao type="submit" disabled={ocupado}>
            Montar texto
          </Botao>
          <Botao
            type="button"
            variante="secundario"
            disabled={ocupado}
            onClick={() => void chamar('variar')}
          >
            Ver três tons
          </Botao>
        </form>
        {erro ? <p role="alert">{erro}</p> : null}
      </Secao>
      {r ? (
        <Secao titulo="Resultado">
          {r.aviso ? <p className="nota">{r.aviso}</p> : null}
          {!r.disponivel && r.variacoes.length === 0 && r.revisao === null ? (
            <p role="status">Faltam informações: {r.faltantes.join('; ')}.</p>
          ) : null}
          {r.partes.length > 0 ? (
            <ol aria-label="Partes do texto">
              {r.partes.map((p) => (
                <li key={`${p.rotulo}-${p.texto}`}>
                  <strong>{p.rotulo}:</strong> {p.texto}
                </li>
              ))}
            </ol>
          ) : null}
          {r.dadosUsados.length > 0 ? (
            <p className="nota">Dados usados: {r.dadosUsados.join(', ')}.</p>
          ) : null}
          {r.variacoes.length > 0 ? (
            <ul aria-label="Variações">
              {r.variacoes.map((x) => (
                <li key={x.tom}>
                  <Etiqueta tom="neutro">{x.tom}</Etiqueta>{' '}
                  {x.disponivel ? x.texto : 'Faltam informações para este tom.'}{' '}
                  {x.disponivel ? (
                    <Botao type="button" variante="secundario" onClick={() => setTexto(x.texto)}>
                      Usar este
                    </Botao>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </Secao>
      ) : null}
      {texto ? (
        <Secao titulo="Seu texto">
          <div className="campo">
            <label>
              Edite à vontade
              <textarea
                value={texto}
                maxLength={2200}
                rows={8}
                onChange={(e) => setTexto(e.target.value)}
              />
            </label>
          </div>
          <Botao type="button" variante="secundario" onClick={() => void chamar('revisar')}>
            Revisar texto
          </Botao>
          {r?.revisao ? (
            r.revisao.aprovado ? (
              <p role="status">Revisão: nada a corrigir.</p>
            ) : (
              <ul aria-label="Pontos da revisão">
                {r.revisao.problemas.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )
          ) : null}
          <p>
            <Link para="/informar?form=conteudo&rascunho=1" onClick={levarAoInformar}>
              Salvar como rascunho no calendário (vai para a Central)
            </Link>
          </p>
        </Secao>
      ) : null}
    </>
  );
}
