function splitWholeAndRemainder(value, divisor, wholeKey, remainderKey, precision) {
  if (value === "" || value == null) {
    return { [wholeKey]: "", [remainderKey]: "" };
  }

  const total = Number(value);
  if (!Number.isFinite(total) || total < 0) {
    return { [wholeKey]: "", [remainderKey]: "" };
  }

  let whole = Math.floor(total / divisor);
  let remainder = Number((total - whole * divisor).toFixed(precision));
  if (remainder >= divisor) {
    whole += 1;
    remainder = 0;
  }

  return {
    [wholeKey]: String(whole),
    [remainderKey]: String(remainder),
  };
}

function combineParts(whole, remainder, multiplier, precision) {
  if (whole === "" && remainder === "") return "";

  const wholeValue = whole === "" ? 0 : Number(whole);
  const remainderValue = remainder === "" ? 0 : Number(remainder);
  if (!Number.isFinite(wholeValue) || !Number.isFinite(remainderValue)
    || wholeValue < 0 || remainderValue < 0) return "";

  return Number((wholeValue * multiplier + remainderValue).toFixed(precision));
}

export function splitTimeSeconds(value) {
  return splitWholeAndRemainder(value, 60, "minutes", "seconds", 2);
}

export function combineTimeSeconds(minutes, seconds) {
  return combineParts(minutes, seconds, 60, 2);
}

export function splitDistanceCentimeters(value) {
  const parts = splitWholeAndRemainder(value, 1, "metres", "remainder", 2);
  return {
    metres: parts.metres,
    centimetres: parts.remainder === "" ? "" : String(Math.round(Number(parts.remainder) * 100)),
  };
}

export function combineDistanceCentimeters(metres, centimetres) {
  if (metres === "" && centimetres === "") return "";
  return combineParts(metres, Number(centimetres) / 100, 1, 2);
}
