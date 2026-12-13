import { transactions } from './transactions.js';
import {
  formatReceipts,
  summarizeByType,
  updateTransactionAmount,
} from './report.js';

const summary = summarizeByType(transactions);

console.log('=== Addis Ababa Shop — TeleBirr Transaction Report ===');
console.log(`Credits (${summary.credits.length}): ${summary.creditTotal} ETB`);
console.log(`Debits  (${summary.debits.length}): ${summary.debitTotal} ETB`);
console.log(`Net Balance: ${summary.netTotal} ETB`);

console.log('\n--- Formatted Receipts ---');
for (const line of formatReceipts(transactions)) {
  console.log(line);
}

const correctedTransactions = updateTransactionAmount(transactions, 'TB-1004', 520);
const originalTx = transactions.find((tx) => tx.id === 'TB-1004');
const updatedTx = correctedTransactions.find((tx) => tx.id === 'TB-1004');

console.log('\n--- Non-Mutating Amount Correction (TB-1004) ---');
console.log('Original transaction:', originalTx);
console.log('Updated copy:        ', updatedTx);
