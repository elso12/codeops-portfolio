import { VAT, addVat } from './money.js';

const subtotal = 800;
const total = addVat(subtotal);

console.log(`VAT rate: ${VAT * 100}%`);
console.log(`Subtotal: ${subtotal} ETB -> Total with VAT: ${total} ETB`);
