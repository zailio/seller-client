import '../../styles/globals.css';
import { SharedDataProvider } from '../../context/store';
import { WebSocketProvider } from '../../context/ws';
import TopLoadingBar from '../../components/top_load';
import { BRAND, ROLE_SEO } from '../../utils/brand';

// Brand-wide defaults. Each dashboard page (app/_dashboard/seo.js) adds its own
// canonical URL, title, description, Open Graph tags and JSON-LD on top.
export const metadata = {
  metadataBase: new URL(`https://${ROLE_SEO.seller.subdomain}.${BRAND.domain}`),
  title: { default: ROLE_SEO.seller.title, template: `%s | ${BRAND.name}` },
  description: ROLE_SEO.seller.description,
  applicationName: BRAND.name,
  authors: [{ name: BRAND.name, url: BRAND.siteUrl }],
  creator: BRAND.name,
  publisher: BRAND.name,
  category: 'business',
  formatDetection: { telephone: false, email: false, address: false },
  // The public face of each dashboard is its sign-in screen; let search engines index it
  // with full snippets. Signed-in views live behind the AUTH-T cookie crawlers never have.
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 },
  },
  icons: {
    icon: [
      { url: '/icons/favicon.ico', sizes: 'any' },
      { url: '/icons/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport = { width: 'device-width', initialScale: 1.0, themeColor: BRAND.themeColor };

// The seller / brand / distributor dashboards. <html> and <body> come from app/layout.js, which is shared with
// the seller websites (app/(sites)); the dashboard CSS, providers and SEO defaults stay here so they never
// reach a seller's public website or the Website Studio.
export default function DashboardLayout({ children }) {
  return (
    <SharedDataProvider>
      <WebSocketProvider>
        <TopLoadingBar />
        {children}
      </WebSocketProvider>
    </SharedDataProvider>
  );
}
