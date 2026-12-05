export function normalizePrn(value) {
  const legacyMatch = String(value || "").trim().match(/^PRN-\d{4}-(\d+)$/i);
  const number = legacyMatch ? 100000 + Number(legacyMatch[1]) : Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

export function nextPrn(usedPrns) {
  const numericPrns = [...usedPrns].map(normalizePrn).filter(Boolean);
  let prn = Math.max(100000, ...numericPrns) + 1;
  while (usedPrns.has(prn)) prn += 1;
  return prn;
}

export function normalizePrns(source) {
  const data = {
    ...source,
    students: (source.students || []).map((student) => ({ ...student })),
    admissions: (source.admissions || []).map((application) => ({ ...application })),
  };
  const usedPrns = new Set();
  [...data.students, ...data.admissions].forEach((record) => {
    const savedPrn = normalizePrn(record.prn);
    record.prn = savedPrn && !usedPrns.has(savedPrn) ? savedPrn : nextPrn(usedPrns);
    usedPrns.add(record.prn);
  });
  return data;
}

export function prnForRecord(data, record) {
  const name = String(record.name || "").trim().toLowerCase();
  const phone = String(record.phone || "").replace(/\D/g, "");
  const matchingPerson = phone
    ? [...(data.students || []), ...(data.admissions || [])].find((item) =>
      item.prn
        && item.name?.trim().toLowerCase() === name
        && String(item.phone || "").replace(/\D/g, "") === phone,
    )
    : null;
  if (matchingPerson) return matchingPerson.prn;
  return nextPrn(new Set([...(data.students || []), ...(data.admissions || [])].map((item) => normalizePrn(item.prn)).filter(Boolean)));
}
