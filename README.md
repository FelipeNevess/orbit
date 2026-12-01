# ORBIT ONE

Demo de apresentação cinematográfica: um smartphone 3D dirigido pelo scroll.
HTML, CSS e JavaScript puro, com Three.js, GSAP + ScrollTrigger e Lenis (bibliotecas e fontes locais, sem build e sem rede).

## Rodar

```bash
python3 -m http.server 8000
# abra http://localhost:8000
```

Módulos ES não carregam por `file://`; nesse caso a página mostra a versão estática.
`?quality=high` ou `?quality=low` força o nível gráfico.

## Onde mexer

| Arquivo | Responsabilidade |
|---|---|
| `js/animations.js` | Coreografia: câmera, aparelho, luz e textos em uma timeline de 0 a 100 |
| `js/scene.js` | Renderizador; traduz o estado `rig` em quadro |
| `js/phone.js`, `phone-textures.js`, `screen.js` | Smartphone procedural, texturas e tela (GLSL) |
| `js/environment.js` | Estúdio de luz (softboxes) |
| `js/effects.js` | Poeira, eclipse, logotipo 3D, órbitas, piso refletivo |
| `js/post.js` | Bloom, profundidade de campo, motion blur e cor |
| `js/hud.js` | Linhas técnicas presas a pontos 3D |
| `js/interactions.js` | Cursor, navegação, botão e modo de exploração |

O aparelho é gerado por código; por isso `assets/models/` está vazio.

## Publicar (Cloudflare Workers)

Site estático, sem build: o `wrangler.jsonc` serve a própria pasta como assets
(o `.assetsignore` tira README, configs e `.git` do upload).

```bash
npx wrangler login      # uma vez
npx wrangler deploy     # publica em https://orbit-demo.<sua-conta>.workers.dev
npx wrangler dev        # prévia local igual à produção
```
