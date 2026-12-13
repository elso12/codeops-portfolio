export function summarizeByType(txList) {
  const credits = txList.filter((tx) => tx.type === 'credit');
  const debits = txList.filter((tx) => tx.type === 'debit');

  const creditTotal = credits.reduce((sum, tx) => sum + tx.amount, 0);
  const debitTotal = debits.reduce((sum, tx) => sum + tx.amount, 0);

  return {
    credits,
    debits,
    creditTotal,
    debitTotal,
    netTotal: creditTotal - debitTotal,
  };
}

export function formatReceipts(txList) {
  return txList.map(
    ({ customer, amount }) => `Receipt: ${customer} — ${amount} ETB`,
  );
}

export function updateTransactionAmount(txList, targetId, newAmount) {
  return txList.map((tx) =>
    tx.id === targetId ? { ...tx, amount: newAmount } : tx,
  );
}
