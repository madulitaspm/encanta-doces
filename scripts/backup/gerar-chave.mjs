// Gera uma chave nova de backup (32 bytes em base64). Guarde-a só nos segredos do GitHub e num cofre seu; nunca no repositório.
import { gerarChave } from './nucleo.mjs';
console.log(gerarChave());
