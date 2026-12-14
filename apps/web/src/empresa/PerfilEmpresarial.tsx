import { useState, type FormEvent } from 'react';
import { useConsulta } from '../api/useConsulta';
import { Botao } from '../componentes/Botao';
import { Campo } from '../componentes/Campo';
import { ErroApi } from '../api/erros';
import { useControleSessao, useSessaoAtiva } from '../sessao/SessaoProvider';
import { centavosDeReais, formatarCentavos } from '../formato/centavos';
import { LIMITE_LOGO, lerComoBase64 } from './ramos';

type Complemento = Record<string, unknown>;
interface Dados {
  perfil: { nome_fantasia: string; complemento: Complemento } | null;
}
const validar = (b: unknown): Dados => {
  const p = (b as { perfil?: { nome_fantasia?: unknown; complemento?: unknown } | null } | null)
    ?.perfil;
  if (!p || typeof p.nome_fantasia !== 'string') return { perfil: null };
  const c =
    p.complemento && typeof p.complemento === 'object' ? (p.complemento as Complemento) : {};
  return { perfil: { nome_fantasia: p.nome_fantasia, complemento: c } };
};
const aceitar = (b: unknown) => b;

const TEMPO = [
  ['menos_1', 'Menos de 1 ano'],
  ['1_3', 'De 1 a 3 anos'],
  ['3_5', 'De 3 a 5 anos'],
  ['mais_5', 'Mais de 5 anos'],
] as const;
const ESTAGIO = [
  ['ideia', 'Ainda é uma ideia'],
  ['comecando', 'Estou começando'],
  ['vendendo_pouco', 'Vendo de vez em quando'],
  ['vendendo_regular', 'Vendo com regularidade'],
  ['crescendo', 'Estou crescendo'],
] as const;
const TRABALHA = [
  ['sozinha', 'Trabalho sozinha'],
  ['com_ajuda', 'Tenho ajuda eventual'],
  ['equipe', 'Tenho colaboradores'],
] as const;

/**
 * Perfil empresarial complementar (Configurações): tudo opcional e editável a qualquer momento. As
 * respostas alimentam o contexto dos Guardiões (cada um recebe só o que precisa; nunca CNPJ, contato nem cidade).
 */
export function PerfilEmpresarial() {
  const { sessao, cliente } = useSessaoAtiva();
  const { tentarDeNovo } = useControleSessao();
  const { estado, recarregar } = useConsulta('/api/empresa/perfil', validar);
  const [rascunho, setRascunho] = useState<Complemento>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  if (sessao.perfilConcluido !== true || estado.tipo !== 'ok' || estado.dados.perfil === null)
    return null;
  const base = estado.dados.perfil.complemento;
  const v = (k: string): string => {
    const x = k in rascunho ? rascunho[k] : base[k];
    return x === undefined || x === null ? '' : String(x);
  };
  const mudar = (k: string, valor: unknown) => setRascunho((r) => ({ ...r, [k]: valor }));
  const texto = (k: string, rotulo: string, max: number) => (
    <Campo
      rotulo={rotulo}
      value={v(k)}
      maxLength={max}
      onChange={(e) => mudar(k, e.target.value)}
    />
  );
  const escolha = (k: string, rotulo: string, opcoes: readonly (readonly [string, string])[]) => (
    <div className="campo">
      <label htmlFor={`pe-${k}`}>{rotulo}</label>
      <select id={`pe-${k}`} value={v(k)} onChange={(e) => mudar(k, e.target.value)}>
        <option value="">Prefiro informar depois</option>
        {opcoes.map(([id, nome]) => (
          <option key={id} value={id}>
            {nome}
          </option>
        ))}
      </select>
    </div>
  );

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const complemento: Complemento = {};
    for (const [k, x] of Object.entries(rascunho)) {
      if (x === '' || x === undefined) continue;
      complemento[k] = k === 'equipe_qtd' ? parseInt(String(x), 10) : x;
    }
    if (typeof rascunho['meta_reais'] === 'string' && rascunho['meta_reais'] !== '') {
      const centavos = centavosDeReais(rascunho['meta_reais']);
      if (centavos === null) return setAviso('Confira a meta de faturamento: use só números.');
      complemento['meta_faturamento_centavos'] = centavos;
    }
    delete complemento['meta_reais'];
    if (rascunho['clt'] !== undefined) complemento['clt'] = rascunho['clt'] === true;
    try {
      await cliente.enviar('/api/empresa/perfil', { complemento }, aceitar);
      setAviso('Salvo.');
      setRascunho({});
      recarregar();
    } catch (x) {
      setAviso(
        x instanceof ErroApi && x.status === 400
          ? 'Confira os campos: algum valor não é aceito.'
          : 'Não foi possível salvar agora. Tente de novo.',
      );
    }
  }

  async function trocarLogo(arquivo: File | undefined) {
    if (!arquivo) return;
    if (arquivo.size > LIMITE_LOGO) return setAviso('A imagem passa de 128 KB. Escolha uma menor.');
    try {
      await cliente.enviar(
        '/api/empresa/logo',
        { dados_base64: await lerComoBase64(arquivo) },
        aceitar,
      );
      setVersao((n) => n + 1);
      setAviso('Logotipo atualizado.');
      tentarDeNovo();
    } catch {
      setAviso('Use uma imagem PNG, JPEG ou WebP de até 128 KB.');
    }
  }
  async function tirarLogo() {
    await cliente.enviar('/api/empresa/logo/remover', {}, aceitar);
    setAviso('Logotipo removido.');
    tentarDeNovo();
  }

  return (
    <section aria-labelledby="titulo-perfil">
      <h3 id="titulo-perfil">Perfil da empresa</h3>
      <p className="nota">
        Tudo aqui é opcional e pode ser mudado quando quiser. Ajuda os Guardiões a darem conselhos
        que combinam com o seu negócio.
      </p>
      <div className="campo">
        <label htmlFor="pe-logo">Logotipo da empresa</label>
        <input
          id="pe-logo"
          key={versao}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => void trocarLogo(e.target.files?.[0])}
        />
        {sessao.empresaLogo ? (
          <Botao type="button" onClick={() => void tirarLogo()}>
            Remover logotipo
          </Botao>
        ) : null}
      </div>
      <form onSubmit={(e) => void salvar(e)}>
        {texto('cidade', 'Cidade', 60)}
        {texto('uf', 'Estado (sigla, por exemplo SP)', 2)}
        {texto('contato', 'Telefone ou WhatsApp', 20)}
        {escolha('tempo_atuacao', 'Tempo de atuação', TEMPO)}
        {escolha('estagio', 'Estágio atual do negócio', ESTAGIO)}
        {texto('produtos', 'Principais produtos comercializados', 400)}
        {escolha('trabalha', 'Você trabalha…', TRABALHA)}
        <Campo
          rotulo="Quantas pessoas ajudam no negócio?"
          type="number"
          min={0}
          max={200}
          value={v('equipe_qtd')}
          onChange={(e) => mudar('equipe_qtd', e.target.value)}
        />
        <label className="manter-conectada">
          <input
            type="checkbox"
            checked={('clt' in rascunho ? rascunho['clt'] : base['clt']) === true}
            onChange={(e) => mudar('clt', e.target.checked)}
          />{' '}
          Concilio o negócio com um emprego CLT
        </label>
        {texto('dificuldades', 'Principais dificuldades', 600)}
        {texto('objetivos', 'Objetivos para a empresa', 600)}
        <Campo
          rotulo="Meta de faturamento mensal (R$)"
          inputMode="decimal"
          ajuda={
            typeof base['meta_faturamento_centavos'] === 'number'
              ? `Meta atual: ${formatarCentavos(base['meta_faturamento_centavos'])}`
              : 'Ainda não informada.'
          }
          value={'meta_reais' in rascunho ? String(rascunho['meta_reais']) : ''}
          onChange={(e) => mudar('meta_reais', e.target.value)}
        />
        {texto('disponibilidade', 'Tempo que você tem para a produção', 200)}
        {aviso ? <p role="status">{aviso}</p> : null}
        <Botao type="submit" disabled={Object.keys(rascunho).length === 0}>
          Salvar perfil
        </Botao>
      </form>
    </section>
  );
}
