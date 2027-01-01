// distributor.aajteq.com / brand-distributor.aajteq.com /{section}/{tab}
// (and /distributor/{section}/{tab} on localhost)
import DistributorApp from '../DistributorApp';
import { DISTRIBUTOR_NAV } from '../nav';
import { loadSession } from '../../../_dashboard/session';
import { roleMetadata, RoleJsonLd, requireRoute } from '../../../_dashboard/seo';

// Each real screen gets its own title and self-canonical; any other address is a real
// 404 (requireRoute), decided before anything streams.
export async function generateMetadata({ params }) {
    return roleMetadata('brand_distributor', DISTRIBUTOR_NAV, (await params).section);
}

export default async function DistributorPage({ params }) {
    const { section } = await params;
    requireRoute(DISTRIBUTOR_NAV, section);
    return (
        <>
            <RoleJsonLd role="brand_distributor" />
            <DistributorApp result={await loadSession()} initialPath={section || []} />
        </>
    );
}
