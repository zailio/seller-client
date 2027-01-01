import { cookies } from 'next/headers';
import { loadStudio } from '@/lib/studio-data';
import { DASHBOARD_URL } from '@/lib/config';
import StudioApp from './StudioApp';
import { initialDesign } from '@/lib/initial-design';
import s from '../message.module.css';

export const metadata = { title: 'Website Studio', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

// No login screen of its own: the seller dashboard's cookies on .aajteq.com (AUTH-T + seller-token) sign the
// seller in. They are verified by the API on every load and every save.
export default async function StudioPage() {
  const r = await loadStudio(await cookies());
  if (!r.ok) {
    const msg = {
      signin: ['Open the Website Studio from your seller dashboard', 'Sign in to your seller dashboard, then open Website Studio from the menu.'],
      'no-domain': ['Choose your shop address first', 'Your website lives at yourshop.aajteq.com. Choose your shop address in the seller dashboard, then come back here.'],
      error: ['The Website Studio could not load', 'Check your connection and try again in a moment.'],
    }[r.reason];
    return (
      <main className={s.wrap}>
        <h1>{msg[0]}</h1>
        <p>{msg[1]}</p>
        <p><a className={s.btn} href={DASHBOARD_URL}>Open the seller dashboard</a></p>
      </main>
    );
  }
  return <StudioApp initial={{ ...r.initial, start: initialDesign(r.initial) }} dashboardUrl={DASHBOARD_URL} />;
}
