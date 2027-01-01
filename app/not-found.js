// The 404 page for the whole project, picked by who is asking:
//   - a seller website (proxy.js set x-site-sub): a real 404 in that store's theme
//   - sites.aajteq.com, or a store that does not exist: a plain "website not found"
//   - the dashboard subdomains: unknown screens (requireRoute in app/_dashboard/seo.js) and unmatched URLs
// Served with HTTP 404; Next.js adds <meta name="robots" content="noindex"> by itself.
// It renders under the bare root layout only, so it brings its own styles.
import { headers } from 'next/headers';
import { BRAND } from '../utils/brand';
import { getSite } from '@/lib/site-data';
import { renderContext } from '@/lib/render-context';
import { NotFoundView } from '@/components/site/Site';
import { MAIN_ORIGIN, isSitesHost } from '@/lib/config';
import './(sites)/globals.css';
import s from './(sites)/message.module.css';

export const metadata = {
    title: { absolute: `Page not found — ${BRAND.name}` },
    alternates: { canonical: null },
    // Next's own noindex is added too; this keeps a parent "index, follow" from sitting next to it.
    robots: { index: false, follow: true },
};

export default async function NotFound() {
    const h = await headers();
    const sub = h.get('x-site-sub');
    if (sub || isSitesHost(h.get('host'))) {
        const site = sub ? await getSite(sub).catch(() => null) : null;
        if (site) return <NotFoundView rc={renderContext(site, { via: h.get('x-site-via') })} />;
        return (
            <main className={s.wrap}>
                <h1>Page not found</h1>
                <p>This website does not exist, or the link is old.</p>
                <p><a className={s.btn} href={MAIN_ORIGIN}>Go to AajTeq</a></p>
            </main>
        );
    }
    return (
        <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '24px 16px', background: 'var(--bg-color, #f5f7fa)', color: 'var(--text-color, #333)' }}>
            <div style={{ maxWidth: 420, textAlign: 'center' }}>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--gray, #64748b)' }}>404</p>
                <h1 style={{ margin: '8px 0 12px', fontSize: 24 }}>This page doesn’t exist</h1>
                <p style={{ margin: '0 0 24px', lineHeight: 1.5, color: 'var(--gray, #64748b)' }}>
                    The address may be mistyped, or the page has moved.
                </p>
                <a href="/" style={{ display: 'inline-block', padding: '10px 18px', borderRadius: 8, background: 'var(--primary, #2563eb)', color: '#fff', textDecoration: 'none' }}>
                    Go to the dashboard
                </a>
            </div>
        </main>
    );
}
