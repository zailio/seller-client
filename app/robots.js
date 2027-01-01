// /robots.txt — one per dashboard subdomain, each pointing at its own sitemap.
// sites.aajteq.com itself has nothing to index (the Studio, and /s/<sub> test addresses of stores; every store
// is indexed on its own <sub>.aajteq.com, whose robots.txt is app/(sites)/s/[sub]/robots.txt).
import { headers } from 'next/headers';
import { originFromHost } from '../utils/brand';
import { isSitesHost } from '@/lib/config';

export default async function robots() {
    const host = (await headers()).get('host');
    if (isSitesHost(host)) return { rules: [{ userAgent: '*', disallow: ['/studio', '/s/'] }] };
    const origin = originFromHost(host);
    return {
        // /_next/ stays crawlable: Google needs the JS/CSS to render the page.
        rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/studio', '/s/'] }],
        sitemap: `${origin}/sitemap.xml`,
        host: origin,
    };
}
