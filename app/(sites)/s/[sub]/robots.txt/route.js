import { siteUrl, isSub } from '@/lib/config';

export async function GET(_req, { params }) {
  const { sub } = await params;
  if (!isSub(sub)) return new Response('Not found', { status: 404 });
  const body = `User-agent: *\nAllow: /\nDisallow: /studio\n\nSitemap: ${siteUrl(sub)}/sitemap.xml\n`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
