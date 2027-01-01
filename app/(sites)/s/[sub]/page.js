import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { loadSite } from '@/lib/site-data';
import { renderContext } from '@/lib/render-context';
import { siteUrl } from '@/lib/config';
import { realImage, safeImage } from '@/lib/links';
import { plainText } from '@/lib/richtext';
import Site from '@/components/site/Site';
import VisitBeacon from '@/components/analytics/VisitBeacon';

const previewOf = (sp) => (typeof sp?.preview === 'string' && /^[A-Za-z0-9._-]{8,200}$/.test(sp.preview) ? sp.preview : '');

export async function generateMetadata({ params, searchParams }) {
  const { sub } = await params;
  const preview = previewOf(await searchParams);
  const site = await loadSite(sub, preview);
  if (!site) return { title: 'Shop not found', robots: { index: false } };
  const h = await headers();
  const direct = h.get('x-site-via') !== 'subdomain';
  const { config, store } = site;
  const name = config.brand.name || store.name;
  const title = config.seo.title || `${name} – Shop on AajTeq`;
  const description = plainText(config.seo.description || store.bio || config.brand.tagline || `Shop ${name} on AajTeq. Cash on delivery and fast delivery across India.`, 160);
  const image = safeImage(config.seo.image) || realImage(store.logo) || safeImage(config.brand.logo);
  const url = `${siteUrl(sub)}/`;
  // indexable only once the seller has published, on the real address, and never for a draft preview
  const index = site.published && !site.preview && !preview && !direct;
  return {
    title,
    description,
    metadataBase: new URL(siteUrl(sub)),
    alternates: { canonical: url },
    robots: index ? { index: true, follow: true } : { index: false, follow: true },
    icons: safeImage(config.brand.favicon) ? { icon: safeImage(config.brand.favicon) } : undefined,
    openGraph: { type: 'website', url, title, description, siteName: name, ...(image ? { images: [{ url: image }] } : {}) },
    twitter: { card: image ? 'summary_large_image' : 'summary', title, description, ...(image ? { images: [image] } : {}) },
  };
}

export default async function StoreHome({ params, searchParams }) {
  const { sub } = await params;
  const preview = previewOf(await searchParams);
  const site = await loadSite(sub, preview);
  if (!site) notFound();
  const h = await headers();
  const rc = renderContext(site, { via: h.get('x-site-via') });
  const name = site.config.brand.name || site.store.name;
  const logo = safeImage(site.config.brand.logo) || realImage(site.store.logo);
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Store',
    name,
    url: `${siteUrl(sub)}/`,
    ...(logo ? { logo, image: logo } : {}),
    ...(site.store.bio || site.config.brand.tagline ? { description: plainText(site.store.bio || site.config.brand.tagline, 300) } : {}),
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />
      <Site rc={rc} previewBar={site.preview} />
      {!site.preview && <VisitBeacon sub={sub} />}
    </>
  );
}
