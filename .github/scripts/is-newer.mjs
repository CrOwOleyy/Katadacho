// Exits 0 when the first version is newer than the second (semver, so 0.2.0 > 0.2.0-beta.2 > 0.2.0-beta.1).
// Usage: node is-newer.mjs <candidate> <current>
const [candidate, current] = process.argv.slice(2).map((v) => v.replace(/^v/, ""));

function parse(version) {
  const [core, pre] = version.split("-", 2);
  return { core: core.split(".").map(Number), pre: pre ? pre.split(".") : [] };
}

function compareIds(a, b) {
  const numA = /^\d+$/.test(a);
  const numB = /^\d+$/.test(b);
  if (numA && numB) return Number(a) - Number(b);
  if (numA !== numB) return numA ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compare(a, b) {
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i];
  if (!x.pre.length || !y.pre.length) return y.pre.length - x.pre.length;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    if (x.pre[i] === undefined) return -1;
    if (y.pre[i] === undefined) return 1;
    const diff = compareIds(x.pre[i], y.pre[i]);
    if (diff) return diff;
  }
  return 0;
}

if (candidate && current) process.exit(compare(candidate, current) > 0 ? 0 : 1);
