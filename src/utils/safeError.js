// Resume um erro para log SEM vazar segredos.
// Logar um AxiosError inteiro imprime config.headers (inclui o Bearer token).
function describeError(err) {
  if (!err) return { message: "erro desconhecido" };

  const summary = {
    name: err.name,
    message: err.message,
    code: err.code,
  };

  if (err.isAxiosError) {
    summary.httpStatus = err.response?.status;
    summary.gatewayResponse = err.response?.data;
    summary.url = `${err.config?.baseURL || ""}${err.config?.url || ""}`;
  }

  return summary;
}

module.exports = { describeError };
