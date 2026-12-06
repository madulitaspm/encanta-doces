# Licenças e origens de código de terceiros

Todas as origens abaixo são **MIT**, exceto pragmatic-drag-and-drop (**Apache-2.0**) (arquivo LICENSE conferido em cada repositório no commit indicado). Os avisos de copyright são preservados aqui. Nenhuma cópia integral dos repositórios foi mantida no projeto.

| Repositório | Commit analisado | Natureza do aproveitamento | Destino no projeto |
|---|---|---|---|
| https://github.com/coreyhaines31/marketingskills | `7f27586ad939437a79600c5643278073cdbc089d` | Adaptação (texto) — cartões de método em pt-BR | apps/api/src/conhecimento/marketing.ts, apps/api/src/agentes/ferramentas.ts (consultar_metodo) |
| https://github.com/nonomnonom/meta-tools | `c6ab539d9d5f192f36489af3261e2fc2a6169066` | Adaptação de contratos e fluxos (código reescrito) | apps/api/src/social/meta-graph.ts, apps/api/src/social/adaptadores.ts |
| https://github.com/great-detail/WhatsApp-JS-SDK | `240843d66159915ba22cb0e503125b3fa577ae22` | Adaptação de lógica e contratos (código reescrito) | apps/api/src/social/whatsapp.ts, whatsapp-ingestao.ts |
| https://github.com/mhart/aws4fetch | `f279a7ea80611b6f601617d7b3234054990165ae` | Dependência instalada (aws4fetch 1.0.20, versão fixada) | apps/api/src/social/midia-r2.ts |
| https://github.com/react-dropzone/react-dropzone | `650ad27f6c15785fa2733c544a95b1933d65c8d6` | Dependência instalada (react-dropzone 20.2.1, versão fixada) | apps/web/src/componentes/ZonaDeArquivos.tsx |
| https://github.com/recharts/recharts | `8c8ebc7` (clone de conferência) | Dependência instalada (recharts 3.11.3, versão fixada) | apps/web/src/componentes/Grafico.tsx |
| https://github.com/atlassian/pragmatic-drag-and-drop | `d5913ed` (clone de conferência) | Dependência instalada (@atlaskit/pragmatic-drag-and-drop 4.0.0, só o núcleo, versão fixada) | apps/web/src/paginas/planner/QuadroDePublicacoes.tsx |

Legenda: **adaptação** = contratos, lógica e instruções aproveitados e reescritos para fetch nativo, Zod, Hono e D1; **dependência instalada** = pacote oficial com versão exata no `package.json`; nenhum arquivo foi copiado literalmente.

## coreyhaines31/marketingskills

Commit: `7f27586ad939437a79600c5643278073cdbc089d`

```text
MIT License

Copyright (c) 2025 Corey Haines

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## nonomnonom/meta-tools

Commit: `c6ab539d9d5f192f36489af3261e2fc2a6169066`

```text
MIT License

Copyright (c) 2025 Oliver Ames
Copyright (c) 2026 Nonomxyz

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## great-detail/WhatsApp-JS-SDK

Commit: `240843d66159915ba22cb0e503125b3fa577ae22`

```text
MIT License

Copyright (c) 2025 Great Detail Ltd

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## mhart/aws4fetch

Commit: `f279a7ea80611b6f601617d7b3234054990165ae`

```text
Copyright 2018 Michael Hart (michael.hart.au@gmail.com)

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
of the Software, and to permit persons to whom the Software is furnished to do
so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## react-dropzone/react-dropzone

Commit: `650ad27f6c15785fa2733c544a95b1933d65c8d6`

```text
The MIT License (MIT)

Copyright (c) 2018 Param Aggarwal

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## recharts/recharts (MIT)

```text
The MIT License (MIT)

Copyright (c) 2015-present recharts

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## atlassian/pragmatic-drag-and-drop (Apache-2.0)

Texto da licença conforme distribuído no pacote instalado. Não há arquivo NOTICE no pacote; nenhuma modificação foi feita no código da biblioteca (uso como dependência).

```text
Copyright 2022 Atlassian Pty Ltd

Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in
compliance with the License. You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software distributed under the License is
distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
implied. See the License for the specific language governing permissions and limitations under the
License.
```
