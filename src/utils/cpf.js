// VALIDAÇÃO DE CPF
// O que é: função que diz se um CPF é matematicamente válido.
// Como funciona: os dois últimos dígitos do CPF são "dígitos verificadores",
// calculados a partir dos anteriores. Se o cálculo não bater, o CPF é inválido.
// Quem usa: middleware validateCheckout (e os testes).

// Valida CPF pelos dígitos verificadores (aceita com ou sem máscara).
// Recebe um texto (ex.: "529.982.247-25" ou "52998224725"); devolve true ou false.
function isValidCpf(value) {
  // Remove tudo que não é número (pontos, traço, espaços). O "?? ''" evita erro com null.
  const cpf = String(value ?? "").replace(/\D/g, "");

  // Rejeita se não tem 11 dígitos ou se são todos iguais (111.111.111-11 passaria
  // na conta, mas não é um CPF real).
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;

  // Calcula um dígito verificador olhando os primeiros "length" dígitos:
  // multiplica cada dígito por um peso decrescente, soma, e tira o resto da divisão por 11.
  const checkDigit = (length) => {
    let sum = 0;
    for (let i = 0; i < length; i++) {
      sum += Number(cpf[i]) * (length + 1 - i);
    }
    const rest = (sum * 10) % 11;
    // Regra oficial: resto 10 vira 0.
    return rest === 10 ? 0 : rest;
  };

  // O 1º verificador usa 9 dígitos (posição 9); o 2º usa 10 dígitos (posição 10).
  // Os dois precisam bater com os dígitos informados.
  return checkDigit(9) === Number(cpf[9]) && checkDigit(10) === Number(cpf[10]);
}

module.exports = { isValidCpf };
