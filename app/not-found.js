// The 404 page for every dashboard subdomain: unknown screens (requireRoute in
// app/_dashboard/seo.js) and URLs that match no route at all. Served with HTTP 404;
// Next.js adds <meta name="robots" content="noindex"> by itself.
import { BRAND } from '../utils/brand';

export const metadata = {
    title: { absolute: `Page not found — ${BRAND.name}` },
    alternates: { canonical: null },
    // Replaces the layout's "index, follow", which would otherwise sit next to Next's noindex.
    robots: { index: false, follow: true },
};

export default function NotFound() {
    return (
        <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '24px 16px', background: 'var(--bg-color)', color: 'var(--text-color)' }}>
            <div style={{ maxWidth: 420, textAlign: 'center' }}>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--gray)' }}>404</p>
                <h1 style={{ margin: '8px 0 12px', fontSize: 24 }}>This page doesn’t exist</h1>
                <p style={{ margin: '0 0 24px', lineHeight: 1.5, color: 'var(--gray)' }}>
                    The address may be mistyped, or the page has moved.
                </p>
                <a href="/" style={{ display: 'inline-block', padding: '10px 18px', borderRadius: 8, background: 'var(--primary)', color: '#fff', textDecoration: 'none' }}>
                    Go to the dashboard
                </a>
            </div>
        </main>
    );
}
