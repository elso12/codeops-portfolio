export const VAT = 0.15;

export function addVat(amount) {
  return Number((amount * (1 + VAT)).toFixed(2));
}
