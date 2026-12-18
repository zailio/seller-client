// /manifest.webmanifest — installable "AajTeq Seller" web app, named per subdomain.
import { headers } from 'next/headers';
import { BRAND, ROLE_SEO, roleFromHost } from '../utils/brand';

export default async function manifest() {
    const seo = ROLE_SEO[roleFromHost((await headers()).get('host'))];
    return {
        name: seo.title,
        short_name: seo.shortName,
        description: seo.description,
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#FAFDFF',
        theme_color: BRAND.themeColor,
        lang: BRAND.lang,
        categories: ['business', 'productivity', 'shopping'],
        icons: [
            { src: '/icons/favicon.ico', sizes: 'any', type: 'image/x-icon' },
            { src: '/icons/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
            { src: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
        ],
    };
}
