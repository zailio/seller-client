'use client';

// "Website Studio" tab of the seller dashboard. The editor itself is app/(sites)/studio in this project, served on
// sites.aajteq.com: it signs the seller in with the same cookies (AUTH-T + seller-token on .aajteq.com).
import { FiExternalLink, FiLayout, FiGlobe } from 'react-icons/fi';
import s from './website-studio.module.css';

const STUDIO_URL = process.env.NEXT_PUBLIC_WEBSITE_STUDIO_URL || 'https://sites.aajteq.com/studio';

export default function WebsiteStudioCard({ subDomain }) {
    const hasSite = subDomain && !['N/A', 'no-domain'].includes(subDomain);
    const siteUrl = hasSite ? `https://${subDomain}.aajteq.com` : null;
    return (
        <section className={s.wrap} aria-labelledby="website-studio-title">
            <div className={s.card}>
                <span className={s.icon} aria-hidden="true"><FiLayout size={26} /></span>
                <h2 id="website-studio-title" className={s.title}>Website Studio</h2>
                <p className={s.text}>
                    Design the home page of your own website: banners, categories, products, colours, fonts and spacing.
                    Tap anything on the page to change it, then publish. Customers order your products on AajTeq as usual.
                </p>
                <div className={s.actions}>
                    <a className={s.primary} href={STUDIO_URL}>Open Website Studio <FiExternalLink aria-hidden="true" /></a>
                    {siteUrl && <a className={s.secondary} href={siteUrl} target="_blank" rel="noopener noreferrer"><FiGlobe aria-hidden="true" /> View my website</a>}
                </div>
                {siteUrl && <p className={s.hint}>Your website: <strong>{siteUrl.replace('https://', '')}</strong></p>}
                {subDomain === 'no-domain' && <p className={s.hint}>Choose your shop address in Profile first — your website will be at yourshop.aajteq.com.</p>}
            </div>
        </section>
    );
}
