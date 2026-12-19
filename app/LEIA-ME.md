# Mauro Rações · Sistema (PDV + Entregas)

App instalável (PWA) que junta os dois sistemas da loja em abas: **PDV** e **Entregas**.

- Endereço: https://mauroracoespsm-crypto.github.io/vendas/app/
- `pdv.html` e `entregas.html` são os arquivos originais, **sem nenhuma alteração**. Cada aba abre o sistema exatamente como ele era.
- Para atualizar um sistema: troque o arquivo `pdv.html` ou `entregas.html` por a versão nova (mesmo nome).
- Atalhos: Alt+1 = PDV, Alt+2 = Entregas. A última aba usada abre sozinha.
- Funciona sem internet depois da primeira abertura (sw.js guarda uma cópia).
- Os dados continuam no próprio aparelho (localStorage/IndexedDB), como antes. As chaves não se misturam
  com a loja online (`vendas.*`), com o PDV (`mauro.pdv.*`) nem com as Entregas (`mauro-entregas-1.0*`).
- Notinha no computador (`impressao.js`): em Configurações → "Impressão da notinha", o tablet/celular escolhe
  "Mandar para o computador da loja" e o computador escolhe "Este é o computador da impressora". Os dois precisam
  estar na Nuvem. Para imprimir sem a janela "Imprimir", abra o Chrome do computador com `--kiosk-printing`.
