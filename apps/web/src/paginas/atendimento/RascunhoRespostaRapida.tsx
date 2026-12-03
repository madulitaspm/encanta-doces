import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { validarClientes } from '../../api/validadoresConclusao';
import { Botao } from '../../componentes/Botao';
import { Carga } from '../../componentes/Carga';
import { veDadosDeCliente } from '../../seguranca';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';

function validarRascunho(bruto: unknown, modeloId: string) {
  if (!bruto || typeof bruto !== 'object') throw new Error('Rascunho inválido');
  const dados = bruto as Record<string, unknown>;
  const modelo = dados.modelo as { id?: unknown; ativa?: unknown } | null | undefined;
  const listaTexto = (valor: unknown): string[] => {
    if (!Array.isArray(valor) || valor.some((v) => typeof v !== 'string'))
      throw new Error('Variáveis do rascunho inválidas');
    return valor as string[];
  };
  if (
    dados.preparado_sem_envio !== true ||
    modelo?.id !== modeloId ||
    modelo.ativa !== true ||
    typeof dados.texto !== 'string'
  ) {
    throw new Error('Rascunho inválido');
  }
  return {
    texto: dados.texto,
    faltando: listaTexto(dados.faltando),
    naoAutorizadas: listaTexto(dados.nao_autorizadas),
  };
}

export function RascunhoRespostaRapida({
  modeloId,
  titulo,
  aoFechar,
}: {
  modeloId: string;
  titulo: string;
  aoFechar: () => void;
}) {
  const [clienteId, escolherCliente] = useState('');
  const { sessao } = useSessaoAtiva();
  const podeSelecionarCliente = veDadosDeCliente(sessao.perfil);
  const clientes = useConsulta(podeSelecionarCliente ? '/api/clientes' : null, validarClientes);
  const validar = useMemo(() => (bruto: unknown) => validarRascunho(bruto, modeloId), [modeloId]);
  const query =
    clienteId && podeSelecionarCliente ? `?${new URLSearchParams({ cliente_id: clienteId })}` : '';
  const { estado, recarregar } = useConsulta(
    `/api/respostas-rapidas/${encodeURIComponent(modeloId)}/preparar${query}`,
    validar,
  );
  const rotulo = useId();
  const campoCliente = useId();
  const campoTexto = useId();
  const cabecalho = useRef<HTMLHeadingElement>(null);
  useEffect(() => cabecalho.current?.focus(), []);
  return (
    <section className="cartao" aria-labelledby={rotulo}>
      <h3 ref={cabecalho} id={rotulo} tabIndex={-1}>
        Rascunho: {titulo}
      </h3>
      <Botao variante="secundario" onClick={aoFechar}>
        Fechar rascunho
      </Botao>
      {podeSelecionarCliente ? (
        <Carga {...clientes} rotulo="Carregando clientes para o rascunho">
          {(lista) => (
            <div className="campo">
              <label htmlFor={campoCliente}>Cliente (opcional)</label>
              <select
                id={campoCliente}
                value={clienteId}
                onChange={(e) => escolherCliente(e.target.value)}
              >
                <option value="">Sem cliente</option>
                {lista
                  .filter((c) => c.ativo)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
              </select>
            </div>
          )}
        </Carga>
      ) : null}
      <p className="nota">Confira o texto antes de copiar. Nada foi enviado.</p>
      <Carga estado={estado} recarregar={recarregar} rotulo="Preparando rascunho">
        {(dados) => (
          <>
            {dados.faltando.length > 0 ? (
              <p role="status">
                Preencha antes de usar: {dados.faltando.map((v) => `{{${v}}}`).join(', ')}.
              </p>
            ) : null}
            {dados.naoAutorizadas.length > 0 ? (
              <p role="status">
                Variáveis não autorizadas no modelo:{' '}
                {dados.naoAutorizadas.map((v) => `{{${v}}}`).join(', ')}.
              </p>
            ) : null}
            <div className="campo">
              <label htmlFor={campoTexto}>Texto do rascunho (para copiar)</label>
              <textarea id={campoTexto} readOnly value={dados.texto} rows={5} />
            </div>
          </>
        )}
      </Carga>
    </section>
  );
}
