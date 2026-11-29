// =====================================================================
// ARQUIVO: src/config/products.js
// O QUE É: o catálogo de produtos (hoje, só um ebook).
// O QUE FAZ: guarda nome, preço e os textos da página de vendas, e oferece
//            duas funções para buscar um produto.
// QUEM USA: checkoutService.js (para pegar o preço) e as views (para os textos).
// POR QUE AQUI: o preço mora no servidor para o cliente não conseguir
//               alterar o valor pelo navegador.
// =====================================================================

// Catálogo no servidor: o preço NUNCA vem do navegador.
// Valores em centavos para evitar erros de ponto flutuante.
// O conteúdo de vitrine (tagline, capítulos, FAQ) também fica aqui, para a
// página de vendas e o checkout lerem da mesma fonte.
// Objeto onde a chave é o id do produto.
const products = {
  "ebook-fullstack": {
    id: "ebook-fullstack",
    name: "Ebook Dev Fullstack",
    // 4990 centavos = R$ 49,90 (inteiro, sem erro de arredondamento)
    priceCents: 4990,
    // Frase de destaque da página de vendas
    tagline:
      "Um guia direto ao ponto para sair do zero e construir aplicações completas: interface, API, banco de dados e pagamentos.",
    // "O que você vai aprender": cards da página de vendas
    learn: [
      {
        title: "Front-end moderno",
        text: "HTML, CSS e JavaScript para criar interfaces responsivas, acessíveis e com feedback claro ao usuário.",
      },
      {
        title: "APIs com Node.js",
        text: "Rotas, validação de dados, tratamento de erros e organização do código em camadas.",
      },
      {
        title: "Banco de dados",
        text: "Modelagem, SQL com PostgreSQL e persistência segura usando consultas parametrizadas.",
      },
      {
        title: "Pagamentos e integrações",
        text: "Como integrar um gateway, tratar status de pagamento e proteger credenciais.",
      },
      {
        title: "Segurança básica",
        text: "Validação no servidor, variáveis de ambiente, limite de requisições e boas práticas desde o início.",
      },
      {
        title: "Deploy com Docker",
        text: "Empacote a aplicação com Docker e Compose e rode o mesmo ambiente em qualquer máquina.",
      },
    ],
    // Lista de capítulos exibida na página de vendas
    chapters: [
      {
        title: "Como a web funciona",
        text: "Cliente, servidor, HTTP, JSON e o caminho de uma requisição.",
      },
      {
        title: "Interface e formulários",
        text: "Estrutura semântica, estilos responsivos e validação no navegador.",
      },
      {
        title: "Construindo a API",
        text: "Rotas, middlewares, validação e respostas de erro padronizadas.",
      },
      {
        title: "Persistência de dados",
        text: "Tabelas, restrições, queries parametrizadas e migrações simples.",
      },
      {
        title: "Integrando um gateway de pagamento",
        text: "Criar cobranças, consultar status e lidar com falhas e limites de requisição.",
      },
      {
        title: "Testes automatizados",
        text: "Como testar regras de negócio com o executor de testes nativo do Node.",
      },
      {
        title: "Docker e entrega",
        text: "Dockerfile, Compose, variáveis de ambiente e checklist de publicação.",
      },
    ],
    // Para quem é o ebook
    audience: [
      "Quem está começando em desenvolvimento web e quer um projeto completo de ponta a ponta",
      "Estudantes que querem montar um portfólio com integração de pagamentos",
      "Desenvolvedores front-end que querem entender o back-end",
    ],
    // Perguntas frequentes (q = pergunta, a = resposta)
    faq: [
      {
        q: "Preciso saber programar para começar?",
        a: "Conhecer o básico de lógica de programação ajuda, mas o conteúdo parte dos fundamentos e avança passo a passo.",
      },
      {
        q: "Como é feito o pagamento?",
        a: "Por Pix. Você informa seus dados, copia o código gerado e paga no app do seu banco; a tela acompanha o status automaticamente.",
      },
      {
        q: "Meus dados estão seguros?",
        a: "Os dados são validados no servidor e o CPF não é enviado ao gateway de pagamento. As credenciais de integração ficam apenas no servidor.",
      },
      {
        q: "Esta compra é real?",
        a: "Não. Este é um projeto de demonstração que usa o ambiente de testes (staging) do gateway: nenhum valor real é cobrado e nenhum arquivo é enviado.",
      },
    ],
  },
};

// Produto usado nas páginas quando não se escolhe nenhum.
const DEFAULT_PRODUCT_ID = "ebook-fullstack";

// Busca um produto pelo id. Devolve null se não existir.
// hasOwnProperty evita que ids como "constructor" ou "__proto__" (heranças do JavaScript)
// sejam aceitos como se fossem produtos (segurança).
function getProduct(id) {
  return Object.prototype.hasOwnProperty.call(products, id)
    ? products[id]
    : null;
}

// Devolve o produto padrão (usado para montar as páginas de venda e de checkout).
function getDefaultProduct() {
  return products[DEFAULT_PRODUCT_ID];
}

module.exports = { getProduct, getDefaultProduct };
