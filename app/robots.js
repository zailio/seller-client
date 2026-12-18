// /robots.txt — one per dashboard subdomain, each pointing at its own sitemap.
import { headers } from 'next/headers';
import { originFromHost } from '../utils/brand';

export default async function robots() {
    const origin = originFromHost((await headers()).get('host'));
    return {
        // /_next/ stays crawlable: Google needs the JS/CSS to render the page.
        rules: [{ userAgent: '*', allow: '/', disallow: ['/api/'] }],
        sitemap: `${origin}/sitemap.xml`,
        host: origin,
    };
}
