// brand.aajteq.com/{section}/{tab} (and /brand/{section}/{tab} on localhost)
import BrandApp from '../BrandApp';
import { BRAND_NAV } from '../nav';
import { loadSession } from '../../../_dashboard/session';
import { roleMetadata, RoleJsonLd, requireRoute } from '../../../_dashboard/seo';

// Each real screen gets its own title and self-canonical; any other address is a real
// 404 (requireRoute), decided before anything streams.
export async function generateMetadata({ params }) {
    return roleMetadata('brand', BRAND_NAV, (await params).section);
}

export default async function BrandPage({ params }) {
    const { section } = await params;
    requireRoute(BRAND_NAV, section);
    return (
        <>
            <RoleJsonLd role="brand" />
            <BrandApp result={await loadSession()} initialPath={section || []} />
        </>
    );
}
