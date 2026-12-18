// brand.aajteq.com (and /brand on localhost)
import BrandApp from './BrandApp';
import { loadSession } from '../_dashboard/session';
import { roleMetadata, RoleJsonLd } from '../_dashboard/seo';

export const generateMetadata = () => roleMetadata('brand');

export default async function BrandPage() {
    return (
        <>
            <RoleJsonLd role="brand" />
            <BrandApp result={await loadSession()} />
        </>
    );
}
