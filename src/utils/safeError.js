// RESUMO SEGURO DE ERROS PARA LOG
// O que é: transforma um erro em um objeto pequeno e seguro para escrever no log.
// Por quê: se logássemos o erro inteiro do Axios, o log traria os cabeçalhos da
// requisição, incluindo o token secreto do gateway (Authorization: Bearer ...).
// Quem usa: checkoutService e errorHandler, sempre que precisam registrar um erro.

// Resume um erro para log SEM vazar segredos.
// Logar um AxiosError inteiro imprime config.headers (inclui o Bearer token).
// Recebe qualquer erro; devolve um objeto só com os campos que podemos mostrar.
function describeError(err) {
  if (!err) return { message: "erro desconhecido" };

  // Campos básicos que todo erro tem.
  const summary = {
    name: err.name,
    message: err.message,
    code: err.code,
  };

  // Se o erro veio de uma chamada HTTP (Axios), acrescentamos só o que ajuda a
  // investigar: status da resposta, o que o gateway respondeu e a URL chamada.
  // Os cabeçalhos (onde está o token) ficam de fora de propósito.
  if (err.isAxiosError) {
    summary.httpStatus = err.response?.status;
    summary.gatewayResponse = err.response?.data;
    summary.url = `${err.config?.baseURL || ""}${err.config?.url || ""}`;
  }

  return summary;
}

module.exports = { describeError };
