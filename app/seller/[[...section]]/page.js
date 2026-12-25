// sellers.aajteq.com/{section}/{tab} (and /seller/{section}/{tab} on localhost).
// The optional catch-all keeps the open screen in the URL, so a refresh stays on it.
import SellerApp from '../SellerApp';
import { loadSession } from '../../_dashboard/session';
import { roleMetadata, RoleJsonLd } from '../../_dashboard/seo';

export const generateMetadata = () => roleMetadata('seller');

export default async function SellerPage({ params }) {
    const { section } = await params;
    return (
        <>
            <RoleJsonLd role="seller" />
            <SellerApp result={await loadSession()} initialPath={section || []} />
        </>
    );
}
