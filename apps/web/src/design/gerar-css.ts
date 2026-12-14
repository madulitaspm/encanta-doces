import tokens from './tokens.json' with { type: 'json' };

/**
 * Gera o CSS dos temas a partir de `tokens.json` (03A-2). O arquivo gerado
 * (`src/estilos/tokens.gerado.css`) é versionado e um teste garante que não há divergência
 * entre ele e o JSON. Nenhum componente usa cor literal: só `var(--token)`.
 */
export type Tema = keyof typeof tokens.temas;

const bloco = (seletor: string, variaveis: Record<string, string>): string =>
  `${seletor} {\n${Object.entries(variaveis)
    .map(([nome, valor]) => `  --${nome}: ${valor};`)
    .join('\n')}\n}\n`;

export function gerarCss(): string {
  const comuns: Record<string, string> = {};
  for (const [k, v] of Object.entries(tokens.marca)) comuns[`marca-${k}`] = v;
  for (const [k, v] of Object.entries(tokens.guardioes)) comuns[`g-${k}`] = v;
  for (const [k, v] of Object.entries(tokens.tipografia)) comuns[`font-${k}`] = v;
  for (const [k, v] of Object.entries(tokens.espacamento)) comuns[k] = v;
  for (const [k, v] of Object.entries(tokens.raios)) comuns[k] = v;
  for (const [k, v] of Object.entries(tokens.movimento)) comuns[k] = v;
  comuns['alvo-minimo'] = tokens['alvo-minimo-toque'];
  return [
    '/* ARQUIVO GERADO por scripts/gerar-tokens.ts a partir de src/design/tokens.json. Não editar. */',
    bloco(':root', comuns),
    bloco(":root,\n[data-universo='planner']", tokens.temas.planner),
    bloco("[data-universo='conselho']", tokens.temas.conselho),
    // Grimorium: tema por empresa (<html data-tema>). Vence o do planner; o Conselho mantém o seu.
    bloco(
      ":root[data-tema='grimorium'],\n:root[data-tema='grimorium'] [data-universo='planner']",
      tokens.temas.grimorium,
    ),
  ].join('\n');
}
