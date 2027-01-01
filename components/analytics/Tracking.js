// AajTeq's Meta Pixel + Google Tag Manager, like the main site (../client components/analytics), PageView only:
// purchases happen on aajteq.com. Respects the shared consent cookie (aajeq_consent = v1.ads-0.* -> no Pixel).
// If the visitor turns advertising back on in Cookie settings, window.__aajteqLoadPixel() loads it then.
import Script from 'next/script';
import { CONSENT_COOKIE } from '@/lib/consent';

const GTM_ID = (process.env.NEXT_PUBLIC_GTM_ID || 'GTM-PZC4DHRX').trim();
const PIXEL_IDS = [...new Set([(process.env.NEXT_PUBLIC_META_PIXEL_ID || '1194764423123773').trim(), '1698214581746502'])].filter((id) => /^\d{5,20}$/.test(id));

export default function Tracking() {
  const inits = PIXEL_IDS.map((id) => `fbq('set','autoConfig',false,'${id}');fbq('init','${id}');`).join('');
  return (
    <>
      {/^GTM-[A-Z0-9]+$/.test(GTM_ID) && (
        <Script id="gtm-init" strategy="afterInteractive">
          {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});
var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;
j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${GTM_ID}');`}
        </Script>
      )}
      {PIXEL_IDS.length > 0 && (
        <Script id="meta-pixel" strategy="afterInteractive">
          {`(function(){window.__aajteqLoadPixel=function(){if(window.__aajteqPixel)return;
!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('consent','grant');${inits}fbq('track','PageView');window.__aajteqPixel=true;};
if(/(?:^|; )${CONSENT_COOKIE}=v1\\.ads-0\\./.test(document.cookie))return;window.__aajteqLoadPixel();})();`}
        </Script>
      )}
    </>
  );
}
