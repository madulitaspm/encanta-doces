# Emitir o convite da proprietária no Windows (passo a passo simples)

> Só depois que o GitHub mostrar a fase **D (Worker)** concluída e eu confirmar o endereço HTTPS. O link do convite aparece **somente na sua tela**: não cole em chat, e-mail, GitHub nem arquivo.

## Uma vez só: instalar o que falta
1. **Node.js 22 ou mais novo** (versão LTS): https://nodejs.org → instalar com as opções padrão.
2. **Git para Windows**: https://git-scm.com/download/win → instalar com as opções padrão.

## Token temporário da Cloudflare (só para este passo)
1. Cloudflare → *My Profile → API Tokens → Create Token → Custom token*, nome `convite-encanta`.
2. Permissões: *Account → Workers Scripts: Edit*, *D1: Edit*, *Account Settings: Read*; conta: somente a da Encanta Doces; validade: **1 dia**.
3. Copie o token. Não envie a ninguém. Depois do convite, apague o token na Cloudflare (*API Tokens → ⋯ → Delete*).

## Emitir o convite
1. Abra o **PowerShell** (Menu Iniciar → digite PowerShell).
2. Copie e execute, **uma linha de cada vez**:
```powershell
git clone --branch claude/conclusao-integral https://github.com/madulitaspm/encanta-doces.git encanta
cd encanta
git checkout e096455951a10942c136fd7d7da19ffd3d36d4a8
$env:CLOUDFLARE_API_TOKEN = Read-Host "Cole o token e tecle Enter"
node scripts/publicacao/publicar.mjs convite --conta=217e9660ddf1641ce5d3c495ac9b0ecf --worker=encanta-doces-teste --d1-id=05c31b44-c748-426e-a47a-3d6591482aaa --executar --autorizacao=AUTORIZADO-C-CONVITE --email-proprietaria=eduardaspm.ofc@gmail.com --privacidade=passkey
```
3. A linha `LINK DO CONVITE (uso único; não é registrado): https://...` aparece na tela. **Abra esse link no navegador do aparelho que você usa no dia a dia** (ele expira em 15 minutos e só funciona uma vez).
4. Feche o PowerShell e apague o token na Cloudflare.

Se aparecer `ABORTADO:`, não tente de novo às cegas: me envie só a frase depois de `ABORTADO:` (ela não contém segredo).

## Cadastrar a Passkey
1. No link do convite, toque em **Criar minha Passkey**.
2. Confirme com Windows Hello (PIN, rosto ou digital), com o celular (QR Code) ou com o gerenciador de senhas.
3. Entre no sistema e, em *Minha sessão → Aparelhos*, cadastre um segundo aparelho (celular ou tablet) para não perder o acesso.
