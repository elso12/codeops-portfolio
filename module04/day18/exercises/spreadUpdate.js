const customer = {
  name: 'Dawit Mekonnen',
  city: 'Addis Ababa',
  balance: 1800,
};

const updatedCustomer = {
  ...customer,
  city: 'Hawassa',
  phone: '+251911223344',
};

console.log('Original customer:', customer);
console.log('Updated customer:', updatedCustomer);
