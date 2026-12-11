/**
 * Selftest-only resolver: swaps named source modules (by resolved file URL)
 * for stubs so Node can load app logic whose real imports need Expo or RN.
 * Also resolves extensionless TypeScript imports like ts-selftest-loader.
 */
let stubs = new Map();

export function initialize(data) {
  stubs = new Map(Object.entries(data?.stubs ?? {}));
}

export async function resolve(specifier, context, nextResolve) {
  const extensionless =
    (specifier.startsWith('./') || specifier.startsWith('../')) &&
    !/\.[cm]?[jt]s$/.test(specifier);
  const result = await nextResolve(extensionless ? `${specifier}.ts` : specifier, context);
  const stub = stubs.get(result.url);
  return stub ? { url: stub, shortCircuit: true } : result;
}
