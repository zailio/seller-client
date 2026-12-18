// seller.aajteq.com (and /seller on localhost)
import SellerApp from './SellerApp';
import { loadSession } from '../_dashboard/session';
import { roleMetadata, RoleJsonLd } from '../_dashboard/seo';

export const generateMetadata = () => roleMetadata('seller');

export default async function SellerPage() {
    return (
        <>
            <RoleJsonLd role="seller" />
            <SellerApp result={await loadSession()} />
        </>
    );
}
