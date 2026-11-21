// Installs from before the rename to Vestment set GHOSTBUILDER_* variables: honour them when the VESTMENT_* one is unset.
for (const [k, v] of Object.entries(process.env)) {
  if (k.startsWith("GHOSTBUILDER_") && v !== undefined) {
    const n = "VESTMENT_" + k.slice("GHOSTBUILDER_".length);
    if (process.env[n] === undefined) process.env[n] = v;
  }
}
export {};
