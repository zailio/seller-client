import { BRAND } from '../utils/brand';

// One project, two kinds of pages, each with its own layout under this bare root:
//   app/(dashboard)  seller / brand / distributor dashboards  (sellers.*, brand.*, distributor.*)
//   app/(sites)      seller websites (<sub>.aajteq.com → /s/<sub>) and the Website Studio (sites.aajteq.com/studio)
// Nothing global lives here, so the dashboards' CSS and providers never reach a seller's website.
export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }) {
  return (
    <html lang={BRAND.lang}>
      <body>{children}</body>
    </html>
  );
}
