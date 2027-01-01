import Tracking from '@/components/analytics/Tracking';

// Public seller website: AajTeq's tracking (PageView only). The Studio has its own route and no tracking.
export default function StoreLayout({ children }) {
  return (
    <>
      {children}
      <Tracking />
    </>
  );
}
