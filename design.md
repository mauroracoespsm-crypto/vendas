# Identidade visual — Mauro Rações (loja online)

Guia curto para manter a loja com a mesma cara em qualquer página nova.
Os valores vêm do `src.html` (fonte da loja). Se mudar algo lá, atualize aqui também.

## 1. Cores

### Regra 60-30-10 (combinada com o dono)
| Fatia | Cor | Onde usar |
|---|---|---|
| **60%** | fundo claro `#f4f6fb` (com manchas suaves verde, amarelo e lilás) e cartões brancos de vidro | fundo da página, cartões, listas |
| **30%** | azul da marca `#172187` | topo, títulos de destaque, preços, item ativo, botões secundários |
| **10%** | amarelo `#f1cc31` | **só o que pede ação**: botão principal (Adicionar, Finalizar pedido, Continuar/Confirmar), contador do carrinho, selos |

Nunca usar amarelo em texto corrido nem em mais de um botão por tela.

### Paleta (variáveis CSS em `:root`)
| Nome | Valor | Uso |
|---|---|---|
| `--blue` | `#172187` | marca, preços, links, botão `.primary` |
| azul do topo | `rgba(23,33,135,.86)` + desfoque | cabeçalho fixo |
| azul hover | `#2433a1` / fundo `#edf0ff` | passar o mouse, item selecionado |
| `--yellow` | `#f1cc31` | ação principal (`button.accent`), contador, selos |
| texto sobre amarelo | `#1b2354` | sempre esse, nunca branco |
| `--ink` | `#162042` | texto principal |
| `--muted` | `#526079` | texto de apoio, "a partir de", legendas |
| `--line` | `#dce1ec` | bordas finas |
| `--paper` | `#fefcee` | fundo de ícone, áreas de foto |
| `--green` | `#14613d` (fundo `#dff4e8` / `#eaf6ef`) | entrega grátis, sucesso, medicamentos |
| `--red` | `#a42635` | erro, excluir, favorito |
| higiene | `#1b6b80` (fundo `#e9f5f8`) | categoria Higiene |
| petiscos | `#9a4c00` (fundo `#fff1e3`) | categoria Petiscos |
| Black Friday | preto `#111` + amarelo | só durante a campanha |

## 2. Fontes

- **Texto:** fonte do sistema (`system-ui, sans-serif`) — carrega na hora, sem download, e fica igual ao app do celular.
- **Logo:** imagem (não é fonte). Não redesenhar o logo em texto.
- Tamanho base: **15 px**, altura de linha **1.45**.
- Pesos: 400 texto, 600–700 botões e rótulos, 800 preços, títulos de destaque e selos.

| Elemento | Tamanho (celular) | Peso |
|---|---|---|
| Título da página (`h1`) | 1,4–1,8 rem (`clamp`) | 800 |
| Título de seção (`h2`) | 1,2 rem | 700 |
| Nome do produto no cartão | 0,84 rem (2 linhas no máx.) | 700 |
| Nome do produto na página | 1,45 rem | 700 |
| Preço no cartão / na página | 1,02 rem / 1,9 rem | 800, azul, números alinhados (`tabular-nums`) |
| Selo / etiqueta | 0,62–0,75 rem, CAIXA ALTA com espaçamento `.08em` | 750–800 |

Nomes que vêm do PDV em CAIXA ALTA são mostrados em formato normal (função `nm`).

## 3. Espaçamentos e medidas

- Unidade: **rem** (1 rem = 16 px). Passos usados: `.25` · `.35` · `.5` · `.7` · `.9` · `1.1` · `1.3` rem.
- Margem lateral da página: `clamp(.8rem, 3vw, 2rem)`; largura máxima `1440px` (página de produto `1040px`).
- Espaço entre cartões: `.6–.9rem` no celular.
- Área mínima de toque: **44 px** de altura (botões, abas, barra de baixo).

### Cantos arredondados
| Elemento | Raio |
|---|---|
| Cartões (produto, categoria, caixas) | `1.35rem` |
| Área da foto dentro do cartão | `1.05rem` |
| Botões | `.55rem` (`.45rem` nos pequenos) |
| Busca, endereço, pílulas, selos de destaque | `999px` (pílula) |
| Barra de baixo do celular | `26px` |

### Sombras (sempre azuladas, nunca preto puro)
- Cartão parado: `0 8px 28px rgba(23,33,135,.07)`
- Cartão ao passar o mouse: `0 16px 38px rgba(23,33,135,.14)` e sobe 5 px
- Botão amarelo: `0 6px 16px rgba(241,204,49,.35)`

## 4. Componentes-padrão

- **Topo:** azul de vidro, logo no centro (celular), entrar à esquerda, carrinho à direita, busca grande embaixo, faixa amarela de 4 px na base.
- **Cartão de produto:** foto (ou, sem foto, selo redondo com as iniciais da marca numa das cores da identidade), coração de favorito no canto, nome, "a partir de" + preço, "ou 3x de…" quando dá para parcelar, botão azul-claro Ver opções.
- **Tamanhos na página do produto:** um por linha com preço e preço por kg; o kg mais barato ganha o selo verde "mais econômico". Quando todos custam o mesmo (ex.: sabores de sachê), ficam em botões simples.
- **Primeira tela no celular (compacta):** frase curta + endereço numa pílula fina, banner menor, categorias em quadrados de 104 px, para aparecer mais coisa sem rolar.
- **Botão principal:** amarelo, largura total, ícone à esquerda. Um por tela.
- **Botão secundário:** azul-claro (`#edf0ff`) com texto azul.
- **Barra de baixo (celular):** vidro claro flutuante com 5 itens: Início, Produtos, Rações, Carrinho (com total), Pedidos.
- **Selos:** "Também a granel" (branco com borda azul), "Frete grátis" (verde-claro), Black Friday (preto e amarelo).

## 5. Movimento

- Curta e com propósito: 150–250 ms; mola leve `cubic-bezier(.3,1.4,.5,1)` em cartões.
- Botão encolhe para `scale(.97)` ao tocar.
- Respeitar "reduzir movimento" do aparelho (`prefers-reduced-motion`).

## 6. Pontos de quebra (tamanho de tela)

- Celular: até **640 px** (barra de baixo aparece, 2 cartões por linha).
- Tablet: até **820–900 px**.
- Computador: acima disso.
