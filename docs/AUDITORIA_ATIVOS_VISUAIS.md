# Auditoria dos ativos visuais (B07) — 03/12/2026

Escopo: `apps/web/public/assets/identidade-visual/`, `apps/web/src/design/ativos.json`, `docs/VISUAL_IDENTITY.json` e o README da pasta. **Nada foi redesenhado, substituído, convertido ou aprovado.** O Potinho, as expressões e os GIFs ficaram exatamente como estavam (hashes abaixo e em `docs/ATIVOS_VISUAIS_MANIFESTO.json`).

## 1. A divergência encontrada
| Fonte | O que dizia | Realidade |
|---|---|---|
| README da pasta | 7 imagens de referência + 2 GIFs | **Correto**: os 9 arquivos existem |
| `ativos.json` (`aviso`) | "Nenhuma imagem binária da marca foi enviada ao repositório" | **Desatualizado**: existem 9 arquivos (mas nenhum é ativo aprovado) |
| `ativos.json` (`ativos[]`) | todos os identificadores com `arquivo: null` | **Correto e mantido**: nenhum arquivo é ativo oficial aprovado |
| `docs/VISUAL_IDENTITY.json` (`assets.status`) | "imagens binárias ainda não enviadas" | Desatualizado quanto às referências; os **PNGs originais** (4989, 4992, 4995, 4998, 5001, 5004) continuam **fora** do repositório |
| `docs/MATERIAIS_VISUAIS_NECESSARIOS.md` | "o sistema usa … mascotes animados e pranchas" | **Impreciso**: a interface **não usa** nenhum desses arquivos |

A divergência vinha de duas coisas diferentes tratadas como uma só: **arquivo presente no repositório** × **ativo oficial aprovado e usável na interface**. Agora são separadas.

## 2. Inventário (hash SHA-256 completo em `docs/ATIVOS_VISUAIS_MANIFESTO.json`)
| Arquivo | Dimensão | Classe | Observação |
|---|---|---|---|
| `referencias/01-guia-visual-mascote-coxinha.webp` | 1536×1024 | Referência da proprietária | provável: prancha 4989 (coxinha) |
| `referencias/02-variacoes-de-logo-encanta-doces.webp` | 1536×1024 | Referência da proprietária | provável: 4995 (variações de logotipo) |
| `referencias/03-identidade-visual-paleta-e-aplicacoes.webp` | 1024×1536 | Referência da proprietária | provável: 5001 (paleta e elementos) |
| `referencias/04-guia-visual-mascote-potinho.webp` | 1536×1024 | Referência da proprietária | **sem correspondente** na lista de `VISUAL_IDENTITY.json` |
| `referencias/05-emblema-potinho-encanta-doces.webp` | 1254×1254 | Referência da proprietária | provável: 4998 (selo circular com mascote) |
| `referencias/06-aplicacoes-embalagens-e-materiais.webp` | 1227×1282 | Referência da proprietária | provável: 4992 (mockups) |
| `referencias/07-arte-divulgacao-bolo-de-pote.webp` | 1060×1484 | Referência da proprietária | provável: 5004 (post bolo de pote) |
| `mascotes-animados/coxinha-dancando.gif` | 425×411, 9 quadros | **Estudo animado não oficial** | não é o mascote oficial |
| `mascotes-animados/potinho-dancando.gif` | 418×418, 9 quadros | **Estudo animado não oficial** | não é o mascote oficial |

## 3. Origem e integridade — o que se comprova e o que não
- **Comprova-se (teste automático):** os 9 arquivos existem, têm o hash e o tamanho registrados, o cabeçalho real do formato (WebP/GIF89a) e, nos GIFs, as dimensões e os 9 quadros; **nenhum arquivo visual fora do manifesto** pode entrar na pasta sem o teste falhar. Qualquer alteração de bytes é detectada.
- **Não se comprova neste ambiente:** que as referências sejam idênticas aos PNGs originais da proprietária. Elas foram **convertidas para WebP e renomeadas** na inclusão (commit `0184017`, que declara conferência de hash dos materiais recebidos), e os originais não estão no repositório. A correspondência com a lista de `VISUAL_IDENTITY.json` é só **provável, por descrição** (`correspondencia_confirmada: false`). Falta a conferência da proprietária.
- Os GIFs foram criados como **estudo** por quem montou o pacote (ferramenta de IA), não pela proprietária.

## 4. Disponível × dependente de aprovação
**Disponível hoje (uso permitido):** consulta como referência de desenho (cores da prancha já em `tokens.json`, conforme `BRAND_GUIDELINES.md`); comparação visual em protótipos para aprovação.

**Depende de aprovação da proprietária (nada foi feito):**
1. aceitar cada referência como ativo oficial (e qual delas define a hierarquia final de logotipos);
2. confirmar que as referências correspondem aos originais enviados;
3. decidir se algum GIF de estudo pode virar mascote animado oficial (fidelidade ao guia do Potinho/Coxinha — hoje **não** podem);
4. entregar os arquivos individuais listados em `docs/MATERIAIS_VISUAIS_NECESSARIOS.md` (logos, mascotes parados, os sete Guardiões, emblemas Planner/Conselho, fonte e licença);
5. só então preencher `ativos.json` (`arquivo` deixa de ser `null`) — a regra de caminhos permitidos continua fail-closed.

## 5. Correções feitas (apenas documentais e de teste)
- `ativos.json`: texto do `aviso` corrigido (nenhum `arquivo` foi alterado);
- README da pasta: seção "Estado de aprovação";
- `MATERIAIS_VISUAIS_NECESSARIOS.md`: removida a afirmação de que o sistema usa os GIFs/pranchas;
- criados `docs/ATIVOS_VISUAIS_MANIFESTO.json` e `apps/web/src/design/ativos-integridade.test.ts`.
- Pendente (arquivo governado): `docs/VISUAL_IDENTITY.json` mantém o texto antigo em `assets.status`; atualizar junto com a aprovação da proprietária para não alterar o documento de identidade sem decisão.

## Convivência com a biblioteca D03
A validação de um prefixo local na biblioteca de materiais permite prévia de arquivos escolhidos
pelo fluxo, não introduz imagem fixa na interface, não muda o manifesto e não aprova uma arte.
O teste verifica os nomes de todos os arquivos do manifesto no código de produção, preserva o
bloqueio de referência direta e não confunde fixtures de teste com o sistema entregue.
