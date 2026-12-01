# 📊 Chat de Relatórios com IA

Converse com uma IA sobre as planilhas da sua empresa e receba relatórios prontos, com tabelas e gráficos. Você carrega arquivos CSV ou Excel, pergunta em linguagem comum ("qual região vendeu mais no trimestre?") e a IA consulta os números, escreve a análise e deixa você baixar o resultado em Markdown ou HTML.

![Relatório gerado a partir dos dados de exemplo](docs/relatorio.jpg)

## ✨ Funcionalidades

* **Leitura de planilhas no navegador:** CSV, TSV e Excel (cada aba vira uma tabela), com detecção automática de separador, números no formato brasileiro (`R$ 1.234,56`) e datas (`dd/mm/aaaa` ou `aaaa-mm-dd`).
* **Perfil das tabelas:** tipos de coluna (texto, número, data), prévia das linhas e estatísticas usadas pela IA.
* **IA com ferramentas (function calling):** a IA não "chuta" números. Ela chama as ferramentas `agregar` (filtrar, agrupar, somar, média, mínimo, máximo, contagem e distintos, inclusive por mês, trimestre ou ano) e `amostra_linhas`. O navegador executa cada consulta e devolve só o resultado.
* **Relatórios em Markdown** com títulos, tabelas e gráficos de barras e colunas desenhados pela própria página.
* **Exportação** para `.md` e `.html`, além de copiar o texto.
* **Dados de exemplo** (vendas e metas de 2026) para testar sem precisar de planilha.
* **Privacidade:** as planilhas não são enviadas inteiras. A IA recebe só a estrutura, 6 linhas de amostra por tabela e os resultados das consultas que ela pede.

## 🧠 Como funciona

```text
Navegador                           Servidor (Express)          API do Gemini
─────────                           ──────────────────          ─────────────
planilhas + pergunta  ──/api/chat──▶  adiciona a chave   ──────▶  modelo decide:
                                                                  • pedir uma consulta
executa "agregar" localmente  ◀─────────────────────────────────  (function call)
envia só o resultado  ──/api/chat──▶  repassa            ──────▶  • ou escrever a resposta
renderiza relatório   ◀─────────────────────────────────────────  (Markdown + gráficos)
```

O servidor existe por um motivo: **guardar a chave da API**, que nunca vai para o navegador. A lógica de dados fica em `public/engine.js` e é coberta por testes automatizados.

## 🛠️ Tecnologias

| Camada | Tecnologias |
| --- | --- |
| Front-end | HTML, CSS e JavaScript puro, [SheetJS](https://sheetjs.com) para ler Excel |
| Back-end | Node.js 22, Express 5 |
| IA | API do Google Gemini com function calling (plano gratuito disponível) |
| Testes | `node:test` (executor de testes nativo do Node) |

## 📂 Estrutura

```text
├── server.js            # servidor: arquivos estáticos + proxy para a API de IA
├── public/
│   ├── index.html       # estrutura da página
│   ├── styles.css       # estilos (tema claro e escuro)
│   ├── engine.js        # leitura das planilhas e consultas (agregar, amostra)
│   └── app.js           # conversa, ferramentas, Markdown, gráficos e exportação
├── test/
│   └── engine.test.js   # testes do motor de dados
├── .env.example         # modelo das variáveis de ambiente
└── docs/                # imagens usadas neste README
```

## ▶️ Como rodar

Requisitos: [Node.js](https://nodejs.org) 22 ou mais novo e uma chave gratuita da API do Gemini, criada em [Google AI Studio](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/inglid-sandeski/chat-relatorios-ia.git
cd chat-relatorios-ia
npm install
```

Copie o arquivo de exemplo e coloque a sua chave:

```bash
cp .env.example .env      # no Windows: copy .env.example .env
```

```text
GEMINI_API_KEY=sua_chave_aqui
```

Inicie o servidor e abra **http://localhost:3000**:

```bash
npm start
```

Para rodar os testes:

```bash
npm test
```

### Variáveis de ambiente

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `GEMINI_API_KEY` | sim | Chave da API do Gemini. O arquivo `.env` não vai para o GitHub. |
| `GEMINI_MODEL` | não | Modelo usado. Padrão: `gemini-3.7-flash`. |
| `PORT` | não | Porta do servidor. Padrão: `3000`. |

## 🔭 Próximos passos

* Mostrar a resposta enquanto ela é escrita (streaming).
* Ler planilhas direto do Google Sheets.
* Permitir escolher outros provedores de IA (OpenAI, Anthropic) pelo `.env`.
* Publicar uma demonstração online.

## 👩‍💻 Autora

**Inglid Sandeski**, estudante de Sistemas de Informação na UNEMAT.
[Portfólio](https://inglid-sandeski.github.io) · [LinkedIn](https://www.linkedin.com/in/inglid-sandeski-1077861ba/) · [GitHub](https://github.com/inglid-sandeski)
