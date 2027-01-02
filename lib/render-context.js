// Render context for the public site (see components/site/parts.js).
export function renderContext(site, { via = 'subdomain' } = {}) {
  return {
    config: site.config,
    products: site.products,
    categories: site.categories,
    sub: site.sub,
    storeName: site.store.name,
    vacation: Boolean(site.store.vacation_mode), // ordering paused; products show as unavailable
    home: via === 'direct' ? `/s/${site.sub}` : '/',
    mode: 'public',
    edit: null,
    device: null,
    layerId: null,
  };
}
