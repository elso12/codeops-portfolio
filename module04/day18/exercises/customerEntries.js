const customer = {
  name: 'Abebe Bikila',
  city: 'Addis Ababa',
  balance: 4250,
};

for (const [key, value] of Object.entries(customer)) {
  console.log(`${key}: ${value}`);
}
