#!/usr/bin/env python3
"""Gera packages/guardians/src/regras.gerado.ts a partir de docs/documento_mestre.json.

Copia LITERALMENTE os IDs e textos de `guardioes[].regras_e_etapas`. Não altera o Documento
Mestre. Um teste verifica que o arquivo gerado continua idêntico ao JSON.
Uso: python3 -I scripts/gerar-regras-guardioes.py
"""
import json
import pathlib

raiz = pathlib.Path(__file__).resolve().parent.parent
doc = json.loads((raiz / "docs" / "documento_mestre.json").read_text(encoding="utf-8"))
linhas = [
    "// ARQUIVO GERADO por scripts/gerar-regras-guardioes.py — NÃO EDITAR À MÃO.",
    "// Fonte: docs/documento_mestre.json, guardioes[].regras_e_etapas (texto literal).",
    "",
    "export interface RegraDocumento {",
    "  readonly id: string;",
    "  readonly texto: string;",
    "}",
    "",
    "export const REGRAS_DOCUMENTO: Readonly<Record<string, { nome: string; pagina: number; regras: readonly RegraDocumento[] }>> = {",
]
for g in doc["guardioes"]:
    linhas.append(f"  {json.dumps(g['id'])}: {{")
    linhas.append(f"    nome: {json.dumps(g['nome'], ensure_ascii=False)},")
    linhas.append(f"    pagina: {int(g['pagina'])},")
    linhas.append("    regras: [")
    for r in g["regras_e_etapas"]:
        linhas.append(
            f"      {{ id: {json.dumps(r['id'])}, texto: {json.dumps(r['texto'], ensure_ascii=False)} }},"
        )
    linhas.append("    ],")
    linhas.append("  },")
linhas.append("};")
destino = raiz / "packages" / "guardians" / "src" / "regras.gerado.ts"
destino.write_text("\n".join(linhas) + "\n", encoding="utf-8")
print(f"gerado: {destino.relative_to(raiz)}")
