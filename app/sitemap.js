// /sitemap.xml — each dashboard subdomain serves one public URL: its sign-in page.
// (A sitemap may only list URLs on its own host, so it is built per request host.)
import { headers } from 'next/headers';
import { originFromHost } from '../utils/brand';
import { isSitesHost } from '@/lib/config';

export default async function sitemap() {
    const host = (await headers()).get('host');
    if (isSitesHost(host)) return []; // stores have their own: app/(sites)/s/[sub]/sitemap.xml
    const origin = originFromHost(host);
    return [{ url: `${origin}/`, lastModified: new Date(), changeFrequency: 'weekly', priority: 1 }];
}
