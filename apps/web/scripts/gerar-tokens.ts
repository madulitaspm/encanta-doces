import { writeFileSync } from 'node:fs';
import { gerarCss } from '../src/design/gerar-css.ts';

const destino = new URL('../src/estilos/tokens.gerado.css', import.meta.url);
writeFileSync(destino, gerarCss());
console.log(`gerado: ${destino.pathname}`);
