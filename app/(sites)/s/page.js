import { DASHBOARD_URL } from '@/lib/config';
import s from '../message.module.css';

// This host itself (no store chosen). Stores are at <sub>.aajteq.com, or /s/<sub> here for testing.
export default function Home() {
  return (
    <main className={s.wrap}>
      <h1>AajTeq seller websites</h1>
      <p>Every AajTeq seller has a website at <strong>yourshop.aajteq.com</strong>. Sellers design it in the Website Studio.</p>
      <p><a className={s.btn} href={`${DASHBOARD_URL}`}>Open the seller dashboard</a></p>
    </main>
  );
}
