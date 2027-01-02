'use client';

import { useEffect, useMemo, useState } from 'react';
import { FiSearch, FiX, FiTrendingUp } from 'react-icons/fi';
import ui from '../ui/ui.module.css';
import { Empty, SkeletonRows, Thumb, cx } from '../ui/parts';
import { rupees } from '../ui/format';
import config from '../../../utils/config';

const COLS = 10;

// One product row: price, every cost that comes out of it, and what is left.
function ProfitRow({ p }) {
    // list rows send one image URL; the SKU search sends the product's image array
    const image = Array.isArray(p.image) ? p.image[0] : p.image;
    return (
        <tr>
            <td>
                <div className={ui.productCell}>
                    <Thumb src={image} alt="" />
                    <div style={{ minWidth: 0 }}>
                        <span className={ui.cellTitle} title={p.title}>{p.title}</span>
                        <span className={cx(ui.cellSub, ui.mono)}>{p.sku || `ID ${p.id}`}</span>
                    </div>
                </div>
            </td>
            <td className={ui.num}>{rupees(p.price)}</td>
            <td className={ui.num}>{rupees(p.discount)}</td>
            <td className={ui.num}>{rupees(p.cost)}</td>
            <td className={ui.num}>{rupees(p.delivery_charge)}</td>
            <td className={ui.num}>
                {rupees(p.gateway_fee, { decimals: 2 })}
                <span className={ui.cellSub}>{p.gateway_fee_percent}%</span>
            </td>
            <td className={ui.num}>{rupees(p.marketplace_fee)}</td>
            <td className={ui.num}>
                {rupees(p.affiliate_commission)}
                <span className={ui.cellSub}>{p.affiliate_percent ? `${p.affiliate_percent}%` : 'Off'}</span>
            </td>
            <td className={ui.num}>{rupees(p.total_cost, { decimals: 2 })}</td>
            <td className={cx(ui.num, p.profit >= 0 ? ui.positive : ui.negative)}>{rupees(p.profit, { decimals: 2 })}</td>
        </tr>
    );
}

const EstimatedProduct = ({ auth, session, addNotification, setFullPageLoading }) => {
    const [productData, setProductData] = useState(false); // false = loading, 'error', or the list
    const [skuSearch, setSkuSearch] = useState('');
    const [loadedSku, setLoadedSku] = useState(false);

    useEffect(() => {
        if (productData && productData !== 'error') return;
        async function serverData() {
            try {
                const res = await fetch(config.SERVER_URL + '/seller/product-estimation', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
                    body: JSON.stringify({ session_id: session }),
                });
                if (!res.ok) throw new Error(`Error: ${res.statusText}`);
                const result = await res.json();
                if (result.data.status) setProductData(result.data.list);
                else throw Error('error');
            } catch (e) {
                console.log(e);
                setProductData('error');
            }
        }
        serverData();
    }, []);

    const loadSKUProduct = async (e) => {
        e.preventDefault();
        if (!skuSearch) {
            addNotification({ h2: 'SKU needed', desc: 'Copy a SKU from the Products tab', tag: 'error' });
            return;
        }
        setFullPageLoading(true);
        try {
            const res = await fetch(config.SERVER_URL + '/seller/search-by-sku', {
                method: 'POST',
                body: JSON.stringify({ session_id: session, sku: skuSearch }),
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
            });
            if (!res.ok) throw new Error(`Error: ${res.statusText}`);
            const result = await res.json();
            if (result.data.status) {
                addNotification({ h2: 'Product found', desc: result.data.data.title, tag: 'done' });
                setLoadedSku(result.data.data);
            } else {
                addNotification({ h2: 'No product with this SKU', desc: 'Copy a valid SKU from the Products tab', tag: 'error' });
                if (loadedSku) setLoadedSku(false);
            }
        } catch (err) {
            console.log(err);
        } finally {
            setFullPageLoading(false);
        }
    };

    const clearSku = () => {
        setLoadedSku(false);
        setSkuSearch('');
    };

    const list = Array.isArray(productData) ? productData : [];
    const rows = loadedSku ? [loadedSku] : list;

    // average margin = profit as a share of the selling price, across the listed products
    const avgMargin = useMemo(() => {
        const priced = list.filter((p) => Number(p.discount) > 0);
        if (!priced.length) return null;
        return priced.reduce((sum, p) => sum + (p.profit / p.discount) * 100, 0) / priced.length;
    }, [list]);
    const lossCount = list.filter((p) => p.profit < 0).length;

    return (
        <div className={ui.page}>
            <div className={ui.header}>
                <div>
                    <h1 className={ui.title}>Estimated profit</h1>
                    <p className={ui.subtitle}>What you keep from one sale of each product, after courier and fees</p>
                </div>
            </div>

            <div className={ui.cards}>
                <div className={ui.card}>
                    <span className={ui.cardLabel}>Products</span>
                    <span className={ui.cardValue}>{productData === false ? '…' : list.length}</span>
                </div>
                <div className={ui.card}>
                    <span className={ui.cardLabel}>Average margin</span>
                    <span className={cx(ui.cardValue, avgMargin != null && (avgMargin >= 0 ? ui.positive : ui.negative))}>
                        {avgMargin == null ? '—' : `${avgMargin.toFixed(1)}%`}
                    </span>
                    <span className={ui.cardHint}>Profit as a share of selling price</span>
                </div>
                <div className={ui.card}>
                    <span className={ui.cardLabel}>Selling at a loss</span>
                    <span className={cx(ui.cardValue, lossCount > 0 && ui.negative)}>{productData === false ? '…' : lossCount}</span>
                </div>
            </div>

            <div className={ui.panel}>
                <form onSubmit={loadSKUProduct} className={ui.toolbar}>
                    <div className={ui.search}>
                        <FiSearch size={16} aria-hidden="true" />
                        <input
                            type="text"
                            className={ui.input}
                            value={skuSearch}
                            onChange={(e) => setSkuSearch(e.target.value.replace(/[^a-zA-Z0-9-]/g, '').toUpperCase())}
                            placeholder="Search by SKU"
                            aria-label="Search by SKU"
                        />
                    </div>
                    <button type="submit" className={ui.btn}>Search</button>
                    {loadedSku && (
                        <button type="button" className={cx(ui.btn, ui.btnLink)} onClick={clearSku}>
                            <FiX size={16} aria-hidden="true" /> Show all
                        </button>
                    )}
                </form>

                {productData === 'error' ? (
                    <Empty title="Could not load products">Refresh the page to try again</Empty>
                ) : (
                    <div className={ui.tableWrap}>
                        <table className={ui.table}>
                            <thead>
                                <tr>
                                    <th>Product</th>
                                    <th className={ui.num}>MRP</th>
                                    <th className={ui.num}>Selling price</th>
                                    <th className={ui.num}>Product cost</th>
                                    <th className={ui.num}>Courier</th>
                                    <th className={ui.num}>Gateway fee</th>
                                    <th className={ui.num}>Marketplace fee</th>
                                    <th className={ui.num}>Affiliate</th>
                                    <th className={ui.num}>Total cost</th>
                                    <th className={ui.num}>Profit</th>
                                </tr>
                            </thead>
                            <tbody>
                                {productData === false
                                    ? <SkeletonRows rows={5} cols={COLS} />
                                    : rows.map((p) => <ProfitRow key={p.id} p={p} />)}
                            </tbody>
                        </table>
                        {Array.isArray(productData) && rows.length === 0 && (
                            <Empty icon={FiTrendingUp} title="No products yet">Upload a product to see its profit here</Empty>
                        )}
                    </div>
                )}
            </div>

            <p className={ui.notice}>
                Gateway fee is 2% of the selling price. Marketplace fee is ₹5 per order. Affiliate commission is the
                category’s % of (selling price − product cost), only when affiliation is on. Profit = selling price −
                (product cost + courier + gateway fee + marketplace fee + affiliate commission).
            </p>
        </div>
    );
};

export default EstimatedProduct;
