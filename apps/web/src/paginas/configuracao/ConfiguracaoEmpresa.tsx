import { useConsulta } from '../../api/useConsulta';
import { textoDoValor, validarConfiguracaoEmpresa } from '../../api/validadoresConclusao';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao } from '../../componentes/Secao';
import { ConsumoIA } from './ConsumoIA';

const ROTULO_ESTADO = {
  completo: 'Completo',
  parcial: 'Em andamento',
  pendente: 'A configurar',
} as const;
const TOM = { completo: 'sucesso', parcial: 'atencao', pendente: 'neutro' } as const;

/**
 * D10: configuração centralizada da empresa (leitura) com roteiro inicial. O que falta aparece como
 * "Não informado"/"a definir pela proprietária": nenhum valor é presumido. Alterar = Informar → Central.
 */
export function ConfiguracaoEmpresa() {
  const { estado, recarregar } = useConsulta(
    '/api/empresa/configuracao',
    validarConfiguracaoEmpresa,
  );
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando configuração da empresa">
      {(c) => (
        <>
          <Secao titulo="Primeiros passos">
            <p>
              {c.progresso.feitos} de {c.progresso.total} passos concluídos.
            </p>
            <ol className="lista-simples">
              {c.roteiro.map((p) => (
                <li key={p.id}>
                  <Etiqueta tom={p.feito ? 'sucesso' : 'neutro'}>
                    {p.feito ? 'Feito' : 'Pendente'}
                  </Etiqueta>{' '}
                  <Link className="link-alvo" para={p.onde}>
                    {p.titulo}
                  </Link>
                </li>
              ))}
            </ol>
          </Secao>
          {c.dominios.map((d) => (
            <Secao key={d.id} titulo={d.titulo}>
              <p>
                <Etiqueta tom={TOM[d.estado]}>{ROTULO_ESTADO[d.estado]}</Etiqueta>
                {d.versao !== null ? ` · versão ${d.versao}` : ''}
              </p>
              <dl className="lista-definicao">
                {d.campos.map((f) => (
                  <div key={f.chave}>
                    <dt>{f.rotulo}</dt>
                    <dd>{textoDoValor(f.valor)}</dd>
                  </div>
                ))}
              </dl>
              {d.pendencias.length > 0 ? (
                <ul className="lista-simples">
                  {d.pendencias.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              ) : null}
              <p className="nota">Onde alterar: {d.ondeAlterar}</p>
            </Secao>
          ))}
          <Secao titulo="Guardiões e pesquisa externa">
            <p className="nota">
              Pesquisa externa: {c.pesquisaExternaAtiva ? 'ligada' : 'desligada'} (só muda com
              autorização expressa da proprietária). Cada Guardião só usa as ferramentas autorizadas
              ao seu papel.
            </p>
            <ul className="lista-simples">
              {c.guardioes.map((g) => (
                <li key={g.id}>
                  {g.area} — {g.titulo} ({g.ferramentas} ferramentas)
                </li>
              ))}
            </ul>
          </Secao>
          <ConsumoIA />
        </>
      )}
    </Carga>
  );
}
