const customer = {
  name: 'Tigist Haile',
  city: 'Addis Ababa',
  balance: 3100,
};

const { name, city } = customer;
console.log(`Customer: ${name} from ${city}`);

function greet({ name: customerName }) {
  return `Selam, ${customerName}! Welcome to Sheger Shop.`;
}

console.log(greet(customer));
