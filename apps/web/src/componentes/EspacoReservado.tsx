import { arquivoDoAtivo, ativoPorId } from '../design/ativos';

/**
 * Moldura de espaço reservado para arte original ainda não recebida (03A-3). Mostra o NOME da
 * arte pendente; nunca inventa nem redesenha mascote, logo ou guardião. Quando houver arquivo
 * aprovado em `ativos.json` e dentro da pasta oficial, mostra a imagem.
 */
export function Ativo({ id, tamanho = 96 }: { id: string; tamanho?: number }) {
  const ativo = ativoPorId(id);
  if (!ativo) return <EspacoReservado nome="Arte desconhecida" tamanho={tamanho} />;
  const arquivo = arquivoDoAtivo(ativo);
  if (arquivo === null) return <EspacoReservado nome={ativo.nome} tamanho={tamanho} />;
  return <img src={arquivo} alt={ativo.nome} width={tamanho} height={tamanho} />;
}

export function EspacoReservado({ nome, tamanho = 96 }: { nome: string; tamanho?: number }) {
  return (
    <span
      className="espaco-reservado"
      role="img"
      aria-label={`Espaço reservado: ${nome} (arte original pendente)`}
      style={{ width: tamanho, height: tamanho }}
    >
      {tamanho >= 64 ? <span aria-hidden="true">Arte pendente</span> : null}
    </span>
  );
}
