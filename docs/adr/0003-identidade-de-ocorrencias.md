# ADR 0003 — Identidade de ocorrências econômicas

- **Data:** 2026-11-26 · **Status:** proposta para auditoria
- **Contexto:** Auditoria 001, ponto 8: o hash de conteúdo não pode ser o único identificador; é preciso distinguir reenvio de documento de operações legítimas semelhantes.
- **Decisão** (`packages/domain/src/ocorrencias.ts`):
  - **Hash** de arquivo ou texto: só indica `possivel_reenvio`. A proprietária decide; nada é descartado automaticamente.
  - **Compra:** identidade pela chave de acesso NF-e (44 dígitos, DV módulo 11) ou por fornecedor + número + série → `duplicata_confirmada` (bloqueia criação automática). Sem identificador forte, fornecedor + data + total iguais → `candidata_duplicata` (pergunta).
  - **Venda:** vendas idênticas de entradas diferentes, ou itens distintos da mesma entrada, são **legítimas**. Reprocessar o mesmo item da mesma entrada é duplicata. O mesmo relato reenviado (mesmo hash, outra entrada) é `possivel_reenvio`.
  - **Efeitos** (gravações) usam a chave do efeito aprovado, nunca o conteúdo.
- **Pendência:** regras para notas sem número legível e para comprovantes Pix (ID de transação) ficam para a Fase 02.
