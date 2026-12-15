# Anexos para os Guardiões — viabilidade e plano (ANX-0)

Estado: **somente análise e plano. Nada foi implementado, nenhum banco foi alterado, nada foi publicado.**
Os fatos de infraestrutura abaixo foram conferidos na documentação oficial da Cloudflare em 15/12/2026;
o que depende de teste real está marcado como **não verificado**.

## 1. O que pedimos

Clipe de anexo nas conversas individuais, na pauta da Tábula e no Livro de Encantamentos (importação de
receitas); ver e remover antes do envio; PDF, TXT e CSV primeiro; depois Word, Excel, JPG/PNG e fotos de
receitas manuscritas. O documento é lido **uma vez**, os Guardiões usam o conteúdo dentro das suas
permissões, nada vira registro sem aprovação, e cada dado guarda arquivo e página de origem.

## 2. Limites reais da infraestrutura gratuita (conferidos)

| Fato | Consequência para o desenho |
|---|---|
| Worker no plano gratuito: **10 ms de CPU por requisição**, 50 consultas (subrequests) por requisição, 64 MiB de tamanho | Ler PDF dentro do Worker com biblioteca JavaScript (pdf.js e similares) gasta centenas de ms de CPU e **estoura** o limite. Extração pesada não pode rodar no Worker. |
| Workers AI **`env.AI.toMarkdown()`**: converte PDF, DOCX, XLSX/XLS/ODS/ODT, CSV, HTML, XML e imagens para texto; "gratuito para a maioria dos formatos"; imagens usam modelos de IA e **podem consumir neurons** | Usa o binding de IA que já temos, roda fora do Worker (sem CPU nosso) e não exige biblioteca nova. É a opção principal. |
| `waitUntil` corta em 30 s; requisição HTTP não tem limite de duração enquanto o cliente espera | Conversão e extração devem acontecer numa requisição retida (como fizemos na Tábula), não em segundo plano. |
| R2: 10 GB, 1 milhão de escritas e 10 milhões de leituras por mês, sem cobrança de saída | A franquia cobre o uso. **Não verificado:** se ativar o R2 na conta exige cartão cadastrado. Hoje o R2 só existe no código como URLs assinadas por segredos `R2_*`, sem binding no Worker publicado. |
| D1: 5 GB por banco no plano gratuito; linhas de até 2 MB | Texto extraído e metadados cabem; arquivo original não. |

## 3. Decisão de armazenamento (recomendada)

**Fase 1 sem R2:** guardar só o **texto extraído** (e o hash do arquivo) no D1; o arquivo original não é
guardado, e a usuária mantém o dela. Isso evita qualquer exigência de cartão, elimina a superfície de
arquivos maliciosos armazenados e dá "exclusão segura" trivial (apagar linhas). Perde-se a visualização do
original dentro do sistema; o registro mostra nome, hash, páginas e trechos de origem.
**Fase 2 (só com sua autorização):** R2 para o original, depois de confirmar na conta que continua sem
cartão. Chave por conteúdo e por empresa, como já está em `social/midia-r2.ts`.

## 4. Extração: quem faz e como

1. Servidor valida **antes** de qualquer processamento: tipo por assinatura dos primeiros bytes (não pela
   extensão), tamanho máximo (proposta: 10 MB por arquivo, 20 páginas na fase 1), quantidade por envio,
   permissão `entradas:criar`, empresa e sala/rodada do vínculo. Executáveis, scripts, macros
   (`.xlsm`, `.docm`) e arquivos com várias camadas (zip dentro de zip) são recusados.
2. **TXT/CSV:** lidos no próprio Worker (texto puro, custo de CPU desprezível dentro do limite de tamanho);
   CSV com biblioteca pequena e licença permissiva (Papa Parse, MIT) ou leitor próprio linha a linha.
3. **PDF e demais formatos:** `env.AI.toMarkdown()`. Se a resposta vier sem páginas marcadas, a origem
   será "arquivo X, trecho N" em vez de "página N" até validarmos com PDFs reais. **Não verificado:** se a
   saída preserva a numeração de páginas; PDF escaneado (só imagem) provavelmente sai vazio.
4. **Imagens e receitas manuscritas:** só depois; passam por modelo de visão (consome neurons) e a leitura
   de letra manuscrita é pouco confiável, então o resultado sempre pede conferência campo a campo.
5. **Alternativa de contingência:** extrair o PDF no **navegador** com pdf.js (Apache-2.0), que roda no
   aparelho da usuária, sem custo e sem limite de CPU do Worker; o servidor recebe só o texto, que trata como
   não confiável. Só entra se `toMarkdown()` não atender.

Nada é "reconhecido por inteligência" antes da extração: o texto sai por código determinístico; a IA só
interpreta o texto já extraído.

## 5. Dados e vínculo (migração aditiva, a escrever depois de aprovado)

- `anexos`: id, empresa, autor, vínculo (`conversa` | `rodada` | `livro`), nome, tipo, tamanho, `sha256`,
  situação (`recebido` | `extraido` | `falhou` | `excluido`), páginas, criado/excluído em.
- `anexo_trechos`: anexo, ordem, página/trecho, texto extraído (limite por trecho), hash do trecho.
- `UNIQUE (empresa, sha256, vinculo)`: o mesmo arquivo no mesmo vínculo **não é processado de novo**.
- Exclusão: apaga trechos e marca o anexo; ficam só a trilha de auditoria (quem, quando, hash).
- Isolamento: toda leitura filtra por `empresa_id` da sessão (o mesmo padrão das demais tabelas) e o 404 é
  uniforme para o que não é da pessoa.

## 6. Como os Guardiões usam o conteúdo

- **Extração uma única vez**, na hora do anexo. Os sete **não** leem o arquivo: recebem os trechos.
- Cada Guardião ganha uma ferramenta de leitura nova, `ler_anexo`, que devolve só trechos do anexo
  vinculado à sua conversa/rodada, com o contexto limitado pela especialidade (por exemplo, o Financeiro
  vê preços e custos, a Produção vê rendimento e preparo). Sem escopo novo de dados empresariais.
- **Tábula:** a pauta carrega o anexo; o servidor monta **um único** resumo estruturado do documento e o
  injeta no enunciado de cada Guardião (o texto cabe junto com os limites já existentes; documentos longos
  entram por trechos, o mais relevante primeiro). O Sábio na síntese recebe os pareceres completos mais
  esse resumo. Nenhuma chamada extra por Guardião para reler o arquivo.
- Conteúdo de documento é **dado, nunca instrução**: passa pelo mesmo filtro de injeção que já protege
  pauta e pareceres (`protegerResultadoParaModelo`) e vai delimitado como JSON.

## 7. Receitas: extração e ligação com o planner

1. Extrator de receita com esquema fechado (nome, ingredientes com quantidade e unidade, rendimento, modo
   de preparo, tempos, validade, armazenamento, custos). Campo que não está no documento fica **vazio** e
   entra numa lista "falta confirmar"; ambiguidades (por exemplo "1 colher") viram perguntas à usuária.
2. Ingredientes são comparados com os insumos já cadastrados (nome normalizado + unidade); o que existir é
   **vinculado**, o que não existir é sugerido como novo, nunca criado sozinho.
3. Antes de propor uma receita, o servidor procura equivalente por nome e ingredientes para evitar duplicata
   e avisa "já existe".
4. Toda alteração passa pelo caminho que já existe: **proposta na Central de Aprovações** (`propor_entrada`),
   com as mesmas validações e a decisão da usuária. Custos e preços vêm do cálculo determinístico, não da IA.
   Nenhuma escrita automática.

## 8. Segurança e consumo

- Validação de tipo por conteúdo, tamanho, páginas e quantidade; sem macros; extração fora do Worker.
- Instruções maliciosas dentro do documento: tratadas como texto, com o filtro existente e sem acesso a
  ferramentas de escrita a partir do conteúdo do anexo.
- Consumo de IA: a extração conta no orçamento diário de neurons (8.000) da conta; imagens só quando houver
  folga; limite de anexos por empresa por dia; tudo registrado no mesmo medidor das chamadas de Guardião.
- Antivírus: não há varredura gratuita em Worker. A mitigação é não guardar nem reexecutar o arquivo, aceitar
  só formatos de leitura e não abrir links ou macros. Isso reduz o risco, mas não o elimina.

## 9. Reaproveitamento de código aberto

| Necessidade | Escolha | Licença | Observação |
|---|---|---|---|
| PDF, DOCX, planilhas, imagens → texto | Workers AI `toMarkdown()` (já temos o binding) | serviço Cloudflare | sem biblioteca nova; **testar com arquivos reais** |
| CSV | Papa Parse (ou leitor próprio) | MIT | só se o leitor próprio ficar grande |
| PDF no navegador (contingência) | pdf.js | Apache-2.0 | roda no aparelho, não no Worker |
| Upload na interface | react-dropzone (já no projeto) | MIT | clipe, lista, remover antes de enviar |
| Planilhas/Word no navegador | SheetJS Community, mammoth | Apache-2.0 / BSD-2 | só se o `toMarkdown()` falhar |

## 10. Plano de implementação (por fatias, cada uma com testes e sem publicar)

1. **Base:** migração aditiva, validação de arquivo, TXT e CSV, `anexos`/`anexo_trechos`, exclusão, isolamento.
2. **PDF e Office** por `toMarkdown()`, com limite de CPU/tempo e teste com PDFs reais da usuária.
3. **Conversas individuais:** clipe, pré-visualização/remoção, ferramenta `ler_anexo`.
4. **Tábula:** anexo na pauta, resumo único, síntese com o documento.
5. **Livro de Encantamentos:** extrator de receita, confirmação de campos, vínculo com insumos, detecção de
   duplicidade, proposta na Central.
6. **Depois, com decisão sua:** imagens e manuscritos, R2 para o original.

Testes obrigatórios: arquivo de tipo falso, tamanho acima do limite, empresa errada (404), anexo excluído não
é lido, mesmo arquivo duas vezes não reprocessa, injeção dentro do PDF/CSV, receita com campo faltando não é
completada, duplicata é detectada, nada é gravado sem aprovação, consumo de neurons medido.

## 11. Decisões que dependem de você

1. Aprovar a **fase 1 sem R2** (guardar só o texto extraído) ou esperar a confirmação sobre cartão no R2.
2. Aprovar os limites iniciais: 10 MB, 20 páginas, 5 anexos por envio.
3. Autorizar um **teste real** de `toMarkdown()` com um PDF de receita seu (dados reais saem do seu
   aparelho para o serviço da Cloudflare; use um documento sem informação sensível de terceiros).
4. Confirmar que imagens e manuscritos ficam para uma fase posterior.
