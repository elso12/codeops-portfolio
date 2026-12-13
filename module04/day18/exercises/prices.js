const pricesEtb = [250, 600, 880, 950, 1200, 450];
const VAT_RATE = 0.15;

const withVat = pricesEtb.map((price) => Number((price * (1 + VAT_RATE)).toFixed(2)));
const underThousand = withVat.filter((price) => price < 1000);
const grandTotal = underThousand.reduce((sum, price) => sum + price, 0);

console.log('Prices with 15% VAT:', withVat);
console.log('Under 1,000 ETB:', underThousand);
console.log('Grand Total (ETB):', Number(grandTotal.toFixed(2)));
