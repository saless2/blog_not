# Blog pessoal — Notion → site

## 1. Monte o banco no Notion
Crie um banco (tabela) com estas propriedades (nomes exatos, ou ajuste em `site.config.json`):
- **Título** (título) · **Resumo** (texto) · **Data** (data)
- **Categoria** (seleção): Paternidade ou Mente
- **Status** (seleção): Rascunho / Publicado

Escreva o texto dentro de cada página. Imagens no corpo e a **capa da página** viram imagens do site.
Só entra no blog o que estiver com Status = Publicado.

## 2. Conecte
1. notion.so/profile/integrations → nova integração → copie o token.
2. No banco: ••• → Conexões → adicione a integração.
3. O ID do banco é o trecho de 32 caracteres na URL do banco.

## 3. Teste
- `node build.mjs --demo` (com textos de exemplo) e abra `dist/index.html`.
- Com Notion: copie `.env.example` para `.env`, preencha, e rode
  `export $(cat .env | xargs) && node build.mjs`.

## 4. Publique com atualização automática
Suba a pasta para um repositório no GitHub, adicione os secrets `NOTION_TOKEN` e `NOTION_DATABASE_ID`
e ative Settings → Pages → Source: GitHub Actions. O site se reconstrói a cada 6h e a cada push
(rode manualmente em Actions → Publicar blog para publicar na hora).

Edite nome, frase e categorias em `site.config.json`; cores em `style.css` (`:root`).
