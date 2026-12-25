// brand.aajteq.com/{section}/{tab} (and /brand/{section}/{tab} on localhost)
import BrandApp from '../BrandApp';
import { loadSession } from '../../_dashboard/session';
import { roleMetadata, RoleJsonLd } from '../../_dashboard/seo';

export const generateMetadata = () => roleMetadata('brand');

export default async function BrandPage({ params }) {
    const { section } = await params;
    return (
        <>
            <RoleJsonLd role="brand" />
            <BrandApp result={await loadSession()} initialPath={section || []} />
        </>
    );
}
