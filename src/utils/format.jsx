export function fmt(n) {
  return Number.isInteger(n) ? String(n) : n.toString().replace(/\.0+$/, "");
}
