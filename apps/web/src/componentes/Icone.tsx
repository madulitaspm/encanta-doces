/**
 * Ícones de interface (decorativos): traço simples, herdam a cor do texto (`currentColor`).
 * NÃO são arte da marca: mascotes, logos e guardiões continuam em `Ativo`/`EspacoReservado`.
 */
const CAMINHOS = {
  casa: 'M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10M10 19.5v-5h4v5',
  caderno: 'M6 3.5h12v17H6zM9 3.5v17M12 8h4M12 12h4',
  sacola: 'M5 8h14l-1 12H6zM9 8V6.5a3 3 0 0 1 6 0V8',
  panela:
    'M4 11h16v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM2.5 11h19M8 7c0-1.5 1-1.5 1-3M13 7c0-1.5 1-1.5 1-3',
  livro: 'M5 4.5h10a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3zM5 16.5a3 3 0 0 1 3-3h10',
  caixa: 'M3.5 8 12 4l8.5 4v8.5L12 20.5l-8.5-4zM3.5 8 12 12l8.5-4M12 12v8.5',
  moeda:
    'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1.2 0-2.2-.6-2.6-1.6M12 6.5V8M12 16v1.5',
  etiqueta: 'M3.5 12.5 12 4h7.5v7.5L11 20zM15.5 8.5h.01',
  grafico: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  balao: 'M4 5.5h16v10H12l-4.5 4v-4H4z',
  pincel: 'M4 20c3 0 5-1 5-3.5L18.5 6a2 2 0 0 0-3-3L8 11.5M9 17.5C9 19 6.5 20 4 20',
  selo: 'M12 3.5l2.5 1.5 3-.2.9 2.9 2.4 1.9-1 2.8 1 2.8-2.4 1.9-.9 2.9-3-.2L12 21l-2.5-1.5-3 .2-.9-2.9-2.4-1.9 1-2.8-1-2.8 2.4-1.9.9-2.9 3 .2zM8.8 12l2.2 2.2 4.2-4.4',
  lapis: 'M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19zM14.5 6.5l3 3',
  engrenagem:
    'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8',
  lupa: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20',
  sino: 'M6 17h12l-1.5-2v-4.5a4.5 4.5 0 0 0-9 0V15zM10 19.5a2 2 0 0 0 4 0',
  usuario: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20a7.5 7.5 0 0 1 15 0',
  seta: 'M9 5l7 7-7 7',
  estrela: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  alvo: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 11.5v1',
  calendario: 'M4 6.5h16v13H4zM4 10.5h16M8 4v4M16 4v4',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  clipe:
    'M20 11.5l-7.8 7.8a4.5 4.5 0 0 1-6.4-6.4l8.2-8.2a3 3 0 0 1 4.3 4.3l-8.2 8.2a1.5 1.5 0 0 1-2.1-2.1l7.5-7.5',
} as const;

export type NomeIcone = keyof typeof CAMINHOS;

export function Icone({ nome, tamanho = 22 }: { nome: NomeIcone; tamanho?: number }) {
  return (
    <svg
      className="icone"
      aria-hidden="true"
      focusable="false"
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={CAMINHOS[nome]} />
    </svg>
  );
}
