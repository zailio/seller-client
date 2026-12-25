// distributor.aajteq.com / brand-distributor.aajteq.com /{section}/{tab}
// (and /distributor/{section}/{tab} on localhost)
import DistributorApp from '../DistributorApp';
import { loadSession } from '../../_dashboard/session';
import { roleMetadata, RoleJsonLd } from '../../_dashboard/seo';

export const generateMetadata = () => roleMetadata('brand_distributor');

export default async function DistributorPage({ params }) {
    const { section } = await params;
    return (
        <>
            <RoleJsonLd role="brand_distributor" />
            <DistributorApp result={await loadSession()} initialPath={section || []} />
        </>
    );
}
