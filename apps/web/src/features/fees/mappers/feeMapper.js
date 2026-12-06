function paiseToRupees(value) {
  return value == null ? null : Number(value) / 100;
}

function rupeesToPaise(value, { allowZero = false } = {}) {
  const text = String(value ?? "").trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) {
    throw new Error("Enter a valid amount with no more than two decimal places.");
  }
  const [whole, fraction = ""] = text.split(".");
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(paise) || (allowZero ? paise < 0 : paise <= 0)) {
    throw new Error(allowZero ? "Enter a non-negative amount." : "Enter an amount greater than zero.");
  }
  return paise;
}

export const feeMapper = {
  paiseToRupees,
  rupeesToPaise,
  fromApi(record) {
    return {
      ...record,
      amount: paiseToRupees(record.amountPaise),
      receiptNumber: record.receiptNo,
      date: record.paidOn || record.dueOn || "",
      balanceAfter: paiseToRupees(record.balanceAfterPaise),
      overpaidAmount: paiseToRupees(record.overpaidPaise),
    };
  },
  toApi(record) {
    const payload = {
      studentId: record.studentId,
      amountPaise: rupeesToPaise(record.amount),
      status: record.status,
      method: record.method,
      description: String(record.description || "").trim(),
    };
    if (record.paidOn) payload.paidOn = record.paidOn;
    if (record.dueOn !== undefined) payload.dueOn = record.dueOn || null;
    if (record.reference !== undefined) payload.reference = record.reference || null;
    return payload;
  },
  updateToApi(record) {
    const payload = {};
    if (record.amount !== undefined) payload.amountPaise = rupeesToPaise(record.amount);
    if (record.dueOn !== undefined) payload.dueOn = record.dueOn || null;
    if (record.description !== undefined) payload.description = String(record.description).trim();
    if (record.method !== undefined) payload.method = record.method;
    return payload;
  },
  summaryFromApi(record) {
    return {
      ...record,
      total: paiseToRupees(record.totalPaise),
      paid: paiseToRupees(record.paidPaise),
      balance: paiseToRupees(record.balancePaise),
      overpaid: paiseToRupees(record.overpaidPaise),
    };
  },
  planFromApi(record) {
    return {
      ...record,
      total: paiseToRupees(record.totalPaise),
    };
  },
  planToApi(total) {
    return { totalPaise: rupeesToPaise(total, { allowZero: true }) };
  },
  overviewFromApi(record) {
    return {
      ...record,
      name: record.studentName,
      total: paiseToRupees(record.totalPaise),
      paid: paiseToRupees(record.paidPaise),
      balance: paiseToRupees(record.balancePaise),
    };
  },
  receiptFromApi(record) {
    return {
      ...record,
      amount: paiseToRupees(record.amountPaise),
      balanceAfter: paiseToRupees(record.balanceAfterPaise),
    };
  },
};
