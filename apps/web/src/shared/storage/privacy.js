const passwordFieldNames = new Set([
  "password",
  "adminpassword",
  "passwordhash",
  "currentpassword",
  "newpassword",
  "confirmpassword",
  "temporarypassword",
]);

export function removePlaintextPasswordFields(value) {
  if (Array.isArray(value)) {
    return value.map(removePlaintextPasswordFields);
  }
  if (!value || typeof value !== "object") {
    return value;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !passwordFieldNames.has(key.toLowerCase().replace(/[_-]/g, "")))
      .map(([key, child]) => [key, removePlaintextPasswordFields(child)]),
  );
}
