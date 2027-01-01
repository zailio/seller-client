// Social share card (Open Graph + Twitter) for every dashboard, generated at build time.
import { ImageResponse } from 'next/og';
import { BRAND } from '../../utils/brand';

export const alt = `${BRAND.name} Seller Hub — sell, ship and grow on ${BRAND.name}`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function Image() {
    return new ImageResponse(
        (
            <div
                style={{
                    width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center',
                    padding: '0 96px', background: `linear-gradient(135deg, ${BRAND.themeColor} 0%, #1e1b4b 60%, ${BRAND.accent} 100%)`,
                    color: '#fff', fontFamily: 'sans-serif',
                }}
            >
                <div style={{ fontSize: 120, fontWeight: 800, letterSpacing: -3 }}>{BRAND.name}</div>
                <div style={{ fontSize: 52, fontWeight: 600, marginTop: 8, color: '#c7d2fe' }}>Seller Hub</div>
                <div style={{ fontSize: 30, marginTop: 36, color: '#e2e8f0', maxWidth: 900 }}>
                    Products, orders, shipping, payouts and your own storefront — in one place.
                </div>
                <div style={{ fontSize: 26, marginTop: 48, color: '#a5b4fc' }}>
                    {`sellers.${BRAND.domain}  ·  brand.${BRAND.domain}  ·  distributor.${BRAND.domain}`}
                </div>
            </div>
        ),
        size,
    );
}
