import { useState } from 'react';

/**
 * Recortes 1:1, 4:5 e 9:16 com recursos NATIVOS (CSS `aspect-ratio`, `object-fit` e `object-position`).
 * É só enquadramento para conferir como a imagem fica em cada formato: o arquivo original NÃO é
 * alterado nem gerado de novo (um recorte exportado seria outro arquivo, com outro hash, e precisaria
 * ser aprovado como ativo). Nenhuma conta é feita aqui: o ajuste é o valor do controle, em percentual.
 */
export const PROPORCOES = [
  { id: '1-1', rotulo: '1:1 (quadrado)' },
  { id: '4-5', rotulo: '4:5 (retrato do feed)' },
  { id: '9-16', rotulo: '9:16 (Stories e Reels)' },
] as const;

export function RecorteDeImagem({ url, nome }: { url: string; nome: string }) {
  const [x, setX] = useState('50');
  return (
    <div className="recortes">
      <label>
        Ajustar o enquadramento (esquerda ↔ direita){' '}
        <input
          type="range"
          min="0"
          max="100"
          value={x}
          onChange={(e) => setX(e.target.value)}
          aria-label={`Enquadramento horizontal de ${nome}`}
        />
      </label>
      <ul className="recortes-lista" aria-label={`Recortes de ${nome}`}>
        {PROPORCOES.map((p) => (
          <li key={p.id}>
            <div className={`recorte recorte-${p.id}`}>
              <img
                src={url}
                alt={`${nome} em ${p.rotulo}`}
                style={{ objectPosition: `${x}% 50%` }}
              />
            </div>
            <span className="nota">{p.rotulo}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
