export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build' || process.env.PURE_OPERATOR_BUILD === '1') return;
  try {
    const { validateTierRegistry } = await import('./lib/tiers');
    await validateTierRegistry();
  } catch (error) {
    // Boot can still serve the storefront and approval history. /api/run
    // validates again and fails closed before inference when routing is invalid.
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'MODEL_REGISTRY_UNAVAILABLE';
    console.warn('[PURE operator] model registry validation failed', { code });
  }
}
