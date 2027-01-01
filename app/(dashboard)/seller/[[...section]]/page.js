// sellers.aajteq.com/{section}/{tab} (and /seller/{section}/{tab} on localhost).
// The optional catch-all keeps the open screen in the URL, so a refresh stays on it.
import SellerApp from '../SellerApp';
import { SELLER_NAV } from '../nav';
import { loadSession } from '../../../_dashboard/session';
import { roleMetadata, RoleJsonLd, requireRoute } from '../../../_dashboard/seo';

// Each real screen gets its own title and self-canonical; any other address is a real
// 404 (requireRoute), decided before anything streams.
export async function generateMetadata({ params }) {
    return roleMetadata('seller', SELLER_NAV, (await params).section);
}

export default async function SellerPage({ params }) {
    const { section } = await params;
    requireRoute(SELLER_NAV, section);
    return (
        <>
            <RoleJsonLd role="seller" />
            <SellerApp result={await loadSession()} initialPath={section || []} />
        </>
    );
}
