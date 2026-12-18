// /sitemap.xml — each dashboard subdomain serves one public URL: its sign-in page.
// (A sitemap may only list URLs on its own host, so it is built per request host.)
import { headers } from 'next/headers';
import { originFromHost } from '../utils/brand';

export default async function sitemap() {
    const origin = originFromHost((await headers()).get('host'));
    return [{ url: `${origin}/`, lastModified: new Date(), changeFrequency: 'weekly', priority: 1 }];
}
