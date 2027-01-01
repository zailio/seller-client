import { getSite } from '@/lib/site-data';
import { siteUrl } from '@/lib/config';

// Just the home page (the only page of a seller website). lastmod = when it was last published.
export const revalidate = 600;
export async function GET(_req, { params }) {
  const { sub } = await params;
  const site = await getSite(sub).catch(() => null);
  if (!site) return new Response('Not found', { status: 404 });
  const lastmod = site.published_at ? `<lastmod>${new Date(site.published_at).toISOString()}</lastmod>` : '';
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${siteUrl(sub)}/</loc>${lastmod}</url>\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=600' } });
}
