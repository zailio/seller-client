import './globals.css';

// Seller websites (/s/<sub>, reached from <sub>.aajteq.com) and the Website Studio (/studio on sites.aajteq.com).
// Formerly the separate ../seller-sites project. None of the dashboard CSS or providers load here.
export const metadata = {
  title: 'AajTeq seller websites',
  robots: { index: false, follow: false },
};

export default function SitesLayout({ children }) {
  return children;
}
