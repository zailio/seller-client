'use client';

// The dashboard frame shared by the seller, brand and distributor apps: sign-in form,
// sidebar, top bar with notifications, and the screens every role has (app/_shared).
// Each role passes its own menu (`nav`) and its role-only screens (`renderRoleView`).
import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Cookies from 'js-cookie';
import { useSearchParams } from 'next/navigation';
import { MdLogout, MdMenu } from 'react-icons/md';
import { IoClose } from 'react-icons/io5';

import styles from './shell.module.css';
import { ITEMS } from './items';
import { ROLES, isRole, dashboardUrl } from './roles';
import NotificationBell from './NotificationBell';
import { useNotificationSummary } from './notifications';
import { useVacationMode } from './vacation';
import { parseRoute, detectBasePath, currentSegments, buildPath } from './route';

import FullPageLoading from '../../components/FullPageLoading';
import Messages from '../../components/messages';
import Alert from '../../components/alert';
import { useStore } from '../../context/store';
import { useWebSocket } from '../../context/ws';
import config from '../../utils/config';
import { createCdnToken } from '../../utils/cdnToken';

import DeliveryWarehousePage from '../_shared/components/delivery';
import WalletPayouts from '../_shared/wallet/main';
import InventorySellerPage from '../_shared/inventory/main';
import SalesManage from '../_shared/sales/main';
import CouponManage from '../_shared/coupon/main';
import SellerProfileEdit from '../_shared/components/profile';
import ChatInterface from '../_shared/components/chat';
import ProductAnalytics from '../_shared/components/analytics';
import Uploadproduct from '../_shared/upload/main';
import SellerBusinessLocations from '../_shared/components/shop';
import AbandonedCartsPage from '../_shared/abandoned/main';
import OrderManagement from '../_shared/order/main';
import PreorderModal from '../_shared/preorder/main';
import EstimatedProduct from '../_shared/components/estimation';
import WebsiteStudioCard from '../_shared/storefront/WebsiteStudioCard';
import SupportCenter from '../_shared/support/main';
import ProductsHub from '../_shared/products/ProductsHub';
import EventOffers from '../_shared/event-offers/main';
import NotificationsScreen from '../_shared/notifications/main';
import VmsScreen from '../_shared/vms/main';
import { Spinner, cx } from '../_shared/ui/parts';

export default function DashboardShell({ result, role, nav, renderRoleView, initialPath }) {
    const meta = ROLES[role];
    const searchParams = useSearchParams();
    const { send, socket, isConnected } = useWebSocket();
    const { addNotification, genAlert, setTopLineLoad } = useStore();

    const [fullPageLoading, setFullPageLoading] = useState(false);
    const [menu, setMenu] = useState(false);
    // Open screen + its tab, mirrored in the URL (see ./route.js): /orders/confirmed
    const [route, setRoute] = useState(() => parseRoute(initialPath, nav));
    const { view, sub } = route;
    const [editSku, setEditSku] = useState('');
    const [sellerId, setSellerId] = useState('');
    const [sellerInfo, setSellerInfo] = useState(result?.data?.data || false);
    const [session, setSession] = useState(result?.data?.session_id);
    const [accountRole, setAccountRole] = useState(isRole(result?.data?.account_type) ? result.data.account_type : 'seller');
    const [errors, setErrors] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [warehouse, setWareHouse] = useState(result?.data?.warehouse);
    const [store, setStore] = useState(result?.data?.store || false);
    // Vacation mode: shared by the top banner and Profile → Vacation mode.
    const vacation = useVacationMode({ auth: result?.auth, session, initial: result?.data?.seller?.vacation_mode });

    // CDN token for direct reel uploads (data.cdn from /seller/login; null = feature off).
    // Memory / React state only — never cookies, storage, URLs or logs.
    const [cdn, setCdn] = useState(result?.data?.cdn || null);
    const [loggingOut, setLoggingOut] = useState(false);
    const sessionRef = useRef(session);
    sessionRef.current = session;
    const revokedRef = useRef(() => { });
    const cdnToken = useMemo(() => createCdnToken({
        initial: result?.data?.cdn || null,
        auth: result?.auth,
        getSession: () => sessionRef.current,
        onRevoked: () => revokedRef.current(),
        onChange: (next) => setCdn(next || null),
    }), [result?.auth]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => cdnToken.watch(), [cdnToken]);

    // Per-screen caches, kept here so switching screens does not refetch everything.
    const [coupons, setCoupons] = useState([]);
    const [inventory, setInventory] = useState([]);
    const [sales, setSales] = useState([]);
    const [preOrderProducts, setPreOrderProducts] = useState([]);
    const [preorders, setPreorders] = useState([]);
    const [orderOverall, setOrderOverall] = useState(false);
    const [ABcarts, setABCarts] = useState([]);
    const [rooms, setRooms] = useState(false);
    const [chats, setChats] = useState({});
    const [currentRoom, setCurrentRoom] = useState(false);
    const [onUpdate, setUpdate] = useState(false);
    const [formData, setFormData] = useState({
        icon: 'https://via.placeholder.com/150',
        username: 'N/A',
        sub_dom: 'N/A',
        number: 'N/A',
        email: 'N/A',
        createdAt: new Date(),
    });
    // Seller home (existing dashboard) metrics cache.
    const [homeMetrics, setHomeMetrics] = useState({});

    useEffect(() => {
        const orderId = searchParams.get('order_id');
        if (!orderId) return;
        const id = sessionStorage.getItem('delivery_id');
        if (id == orderId) {
            addNotification({ h2: 'Payment successful', desc: 'Your payment went through. Please refresh the page.' });
            sessionStorage.removeItem('delivery_id');
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchParams]);

    useEffect(() => {
        // Not signed in -> send to the main login page
        if (!result?.auth) setTopLineLoad(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [result?.auth]);

    useEffect(() => {
        if (!isConnected) return;
        socket.onmessage = (creds) => {
            const { event, data } = JSON.parse(creds.data);
            if (event === 'chat_response' && data.status) {
                setUpdate((prev) => prev + 1);
                setChats((a) => ({
                    ...a,
                    [data.chat_id]: {
                        ...a[data.chat_id],
                        today: [...(a[data.chat_id]?.today || []), { text: data.message, type: 'received', time: data.time, seen: 0 }],
                    },
                }));
            }
        };
    }, [isConnected, socket, currentRoom]);

    // Unread counts: bell, notification filters and the numbers on sidebar items.
    const notif = useNotificationSummary({ auth: result?.auth, session });

    // Address-bar prefix: '' on sellers.aajteq.com, '/seller' on localhost.
    const basePathRef = useRef('');
    useEffect(() => {
        basePathRef.current = detectBasePath(meta.path);
        // An unknown section (/foo) falls back to the first screen; fix the address bar too.
        const wanted = buildPath(basePathRef.current, parseRoute(currentSegments(basePathRef.current), nav), nav);
        if (wanted !== window.location.pathname) window.history.replaceState(null, '', wanted + window.location.search);
        // Back / forward buttons move between screens and tabs.
        const onPop = () => setRoute(parseRoute(currentSegments(basePathRef.current), nav));
        window.addEventListener('popstate', onPop);
        return () => window.removeEventListener('popstate', onPop);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const routeRef = useRef(route);
    routeRef.current = route;

    // history: 'push' adds a Back step, 'replace' just corrects the address bar.
    const applyRoute = useCallback((next, history = 'push') => {
        const prev = routeRef.current;
        if (prev.view === next.view && prev.sub === next.sub) return;
        routeRef.current = next;
        const path = buildPath(basePathRef.current, next, nav);
        if (path !== window.location.pathname) window.history[history === 'replace' ? 'replaceState' : 'pushState'](null, '', path);
        setRoute(next);
    }, [nav]);

    const goTo = (next) => applyRoute(next);

    // Screens with their own tabs (orders, products, notifications, …) report the tab
    // here so it lands in the URL: /orders → /orders/confirmed. The first report on a
    // bare /orders only fills the URL in; later tab clicks add a Back step.
    const setSubTab = useCallback((tab) => {
        const prev = routeRef.current;
        applyRoute({ view: prev.view, sub: tab || '' }, prev.sub ? 'push' : 'replace');
    }, [applyRoute]);

    const runShift = (key, tab = '') => {
        setMenu(false);
        goTo({ view: key, sub: tab });
        notif.clearTab(key);
    };

    const openNotifications = (category = 'all') => {
        setMenu(false);
        goTo({ view: 'notifications', sub: category === 'all' ? '' : category });
    };

    // Used by the notification bell, overview tiles and product actions.
    // 'feedback:questions' → Products & Feedback on the Questions tab, etc.
    const navigate = (target) => {
        if (!target) return;
        const [key, sub] = String(target).split(':');
        if (key === 'feedback') {
            runShift('products', sub || 'comments');
            return;
        }
        if (key === 'notifications') {
            openNotifications(sub || 'all');
            return;
        }
        if (nav.includes(key)) runShift(key, sub || '');
    };

    const editProduct = (sku) => {
        setEditSku(sku);
        runShift('upload');
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsSubmitting(true);
        setErrors(false);
        try {
            if (!result.auth) {
                setErrors('Authentication required. Please log in again.');
                setTopLineLoad(true);
                return;
            }
            const response = await fetch(`${config.SERVER_URL}/seller/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${result.auth}` },
                body: JSON.stringify({ seller_id: sellerId }),
            });
            if (!response.ok) throw new Error(`Auth service unavailable (${response.status})`);
            const data = await response.json();
            if (data?.data?.status) {
                const onRootDomain = window.location.hostname.endsWith(config.domain);
                await Cookies.set('seller-token', data.data.session_id, {
                    ...(onRootDomain ? { domain: `.${config.domain}` } : {}),
                    path: '/',
                    expires: 1 / 8, // 3 hours
                    secure: window.location.protocol === 'https:',
                    sameSite: 'Lax',
                });
                setSession(data.data.session_id);
                cdnToken.set(data.data.cdn || null);
                setAccountRole(isRole(data.data.account_type) ? data.data.account_type : 'seller');
                setWareHouse(data.data.warehouse);
                setStore(data.data.store);
                vacation.receive(data.data.seller?.vacation_mode);
            } else {
                setErrors(data?.data?.message || data?.message || 'Invalid credentials');
            }
        } catch (error) {
            console.error('Authentication error:', error);
            setErrors('Authentication failed. Please try again.');
        } finally {
            setIsSubmitting(false);
        }
    };

    // Forget the seller session here (cookie + state) and show the sign-in form.
    // AUTH-T is the shared aajteq.com sign-in and is left alone.
    const endLocalSession = () => {
        const onRootDomain = window.location.hostname.endsWith(config.domain);
        Cookies.remove('seller-token', { ...(onRootDomain ? { domain: `.${config.domain}` } : {}), path: '/' });
        cdnToken.clear();
        setSession(undefined);
        setMenu(false);
    };

    // A CDN / token call said the seller's tokens were revoked (logged out elsewhere, blocked).
    revokedRef.current = () => {
        endLocalSession();
        addNotification({ h2: 'Signed out', desc: 'You were logged out. Please sign in again.', tag: 'error' });
    };

    // POST /seller/logout revokes the CDN tokens; its errors are ignored (still log out here).
    const logout = async () => {
        setLoggingOut(true);
        try {
            await fetch(`${config.SERVER_URL}/seller/logout`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${result?.auth}` },
                body: JSON.stringify({ session_id: sessionRef.current }),
            });
        } catch (_) { /* ignore */ }
        setLoggingOut(false);
        endLocalSession();
    };

    const turnOffVacation = async () => {
        const ok = await vacation.save(false);
        if (!ok) addNotification({ h2: 'Not saved', desc: 'Could not change vacation mode. Please try again.', tag: 'error' });
    };

    const confirmLogout = () => genAlert({
        title: 'Log out?',
        message: 'You will need your ID to sign in again.',
        confirmText: 'Log out',
        cancelText: 'Cancel',
        onConfirm: logout,
    });

    // Everything a screen may need.
    const ctx = {
        role,
        auth: result?.auth,
        session,
        addNotification,
        genAlert,
        setFullPageLoading,
        navigate,
        editProduct,
        subTab: sub,
        setSubTab,
        sellerInfo,
        setSellerInfo,
        homeMetrics,
        setHomeMetrics,
        cdnToken,
        cdnEnabled: Boolean(cdn),
        logout,
    };
    const common = { auth: result?.auth, session, addNotification };

    // Screens shared by every role (app/_shared).
    const renderSharedView = (key) => {
        switch (key) {
            case 'wallet':
                return <WalletPayouts {...common} initialTab={sub || 'wallet'} onTabChange={(t) => setSubTab(t === 'wallet' ? '' : t)} />;
            case 'vms':
                return (
                    <VmsScreen
                        {...common}
                        genAlert={genAlert}
                        owner={`${accountRole}:${sellerInfo?.id ?? sellerInfo?.seller_id ?? sellerInfo?.username ?? sellerInfo?.name ?? ''}`}
                        initialTab={sub || 'scan'}
                        onTabChange={(t) => setSubTab(t === 'scan' ? '' : t)}
                    />
                );
            case 'delivery':
                return <DeliveryWarehousePage {...common} warehouse={warehouse} setWareHouse={setWareHouse} subTab={sub} onSubTabChange={setSubTab} />;
            case 'upload':
                return (
                    <Uploadproduct
                        {...common}
                        genAlert={genAlert}
                        setFullPageLoading={setFullPageLoading}
                        warehouse={warehouse}
                        initialSku={editSku}
                        onInitialSkuUsed={() => setEditSku('')}
                    />
                );
            case 'inventory':
                return <InventorySellerPage {...common} inventory={inventory} setInventory={setInventory} />;
            case 'sales':
                return <SalesManage {...common} sales={sales} setSales={setSales} />;
            case 'products':
                return <ProductsHub {...common} role={role} initialTab={sub || 'products'} onTabChange={(t) => setSubTab(t === 'products' ? '' : t)} onEditProduct={editProduct} />;
            case 'coupons':
                return <CouponManage {...common} coupons={coupons} setCoupons={setCoupons} />;
            case 'event-offers':
                return <EventOffers {...common} />;
            case 'notifications':
                return <NotificationsScreen {...common} summary={notif} initialCategory={sub || 'all'} onCategoryChange={(c) => setSubTab(c === 'all' ? '' : c)} onNavigate={navigate} />;
            case 'abandoned':
                return <AbandonedCartsPage {...common} carts={ABcarts} setCarts={setABCarts} />;
            case 'orders':
                return <OrderManagement {...common} overall={orderOverall} setOverall={setOrderOverall} warehouse={warehouse} subTab={sub} onSubTabChange={setSubTab} onNavigate={navigate} />;
            case 'preorders':
                return <PreorderModal {...common} products={preOrderProducts} setProducts={setPreOrderProducts} preorders={preorders} setPreorders={setPreorders} />;
            case 'estimation':
                return <EstimatedProduct {...common} setFullPageLoading={setFullPageLoading} />;
            case 'chats':
                return (
                    <ChatInterface
                        auth={result?.auth}
                        session={session}
                        send={send}
                        socket={socket}
                        isConnected={isConnected}
                        rooms={rooms}
                        setRooms={setRooms}
                        chats={chats}
                        setChats={setChats}
                        currentRoom={currentRoom}
                        setCurrentRoom={setCurrentRoom}
                        onUpdate={onUpdate}
                        setUpdate={setUpdate}
                    />
                );
            case 'shop':
                return <SellerBusinessLocations {...common} genAlert={genAlert} store={store} setStore={setStore} setFullPageLoading={setFullPageLoading} />;
            case 'storefront':
                return <WebsiteStudioCard subDomain={formData?.sub_dom} />;
            case 'analytics':
                return <ProductAnalytics auth={result?.auth} session={session} />;
            case 'profile':
                return <SellerProfileEdit {...common} subTab={sub} onSubTabChange={setSubTab} genAlert={genAlert} formData={formData} setFormData={setFormData} onLogout={logout} store={store} setStore={setStore} vacation={vacation} />;
            default:
                return <SupportCenter {...common} genAlert={genAlert} formData={formData} setFormData={setFormData} />;
        }
    };

    const renderView = () => (renderRoleView && renderRoleView(view, ctx)) || renderSharedView(view);

    // Signed in, but this account belongs to another dashboard (e.g. a brand account on
    // sellers.aajteq.com). The server would refuse role-only actions anyway; send it home.
    if (session && accountRole !== role) {
        const target = ROLES[accountRole];
        return (
            <div className={styles.body}>
                <div className={styles.wrongRole}>
                    <h2>This is a {target.label.toLowerCase()} account</h2>
                    <p>You are on the {meta.label.toLowerCase()} dashboard. Your account uses the {target.title.toLowerCase()}.</p>
                    <a href={dashboardUrl(accountRole)}>Open {target.title}</a>
                </div>
            </div>
        );
    }

    return (
        <div className={styles.body}>
            <Messages />
            <Alert />
            {!session ? (
                <div className={styles.auth}>
                    <div className={styles.authContainer}>
                        <h1 className={styles.title}>{meta.label} Authentication</h1>
                        <form onSubmit={handleSubmit} className={styles.authForm}>
                            <div className={styles.formGroup}>
                                <label htmlFor="sellerId" className={styles.label}>{meta.label} ID</label>
                                <input
                                    type="text"
                                    id="sellerId"
                                    value={sellerId}
                                    onChange={(e) => setSellerId(e.target.value)}
                                    className={styles.input}
                                    placeholder={`Enter your ${meta.label} ID`}
                                    disabled={isSubmitting}
                                    required
                                />
                                {errors && <div className={styles.errorMessage}>{errors}</div>}
                            </div>
                            <button type="submit" className={styles.submitBtn} disabled={isSubmitting}>
                                {isSubmitting && <Spinner />}{isSubmitting ? 'Authenticating...' : 'Authenticate'}
                            </button>
                        </form>
                        {/* new sellers apply on the main site's seller form (₹9 application fee) */}
                        <p className={styles.applyNote}>
                            No {meta.label.toLowerCase()} account yet?{' '}
                            <a href={`https://seller-form.${config.domain}`}>Apply to sell</a> (₹9 application fee)
                        </p>
                    </div>
                </div>
            ) : (
                <>
                    <header className={styles.mb}>
                        <button type="button" className={styles.iconButton} onClick={(e) => { e.stopPropagation(); setMenu(true); }} aria-label="Open menu">
                            <MdMenu size={22} />
                            {notif.total > 0 && <span className={styles.menuDot} aria-hidden="true" />}
                        </button>
                        <span className={styles.mbTitle}>{ITEMS[view]?.label}</span>
                        <NotificationBell auth={result.auth} session={session} summary={notif} onNavigate={navigate} onViewAll={openNotifications} />
                    </header>
                    <div className={styles.dashboard}>
                        {menu && <div className={styles.scrim} onClick={() => setMenu(false)} role="presentation" />}
                        <nav className={styles.sidebar} data-open={menu} aria-label="Main menu">
                            <div className={styles.sidebar_header}>
                                <span className={styles.brandMark} aria-hidden="true">{(sellerInfo?.name || meta.label).trim().charAt(0).toUpperCase()}</span>
                                <span className={styles.brandText}>
                                    <strong>{sellerInfo?.name || meta.title}</strong>
                                    <small>{meta.title}</small>
                                </span>
                                <button type="button" className={cx(styles.iconButton, styles.menu_close)} onClick={() => setMenu(false)} aria-label="Close menu">
                                    <IoClose size={20} />
                                </button>
                            </div>
                            <ul className={styles.sidebar_menu}>
                                {nav.map((key) => {
                                    const item = ITEMS[key];
                                    const Icon = item.icon;
                                    const count = notif.byTab[key] || 0;
                                    return (
                                        <li key={key}>
                                            <button
                                                type="button"
                                                className={view === key ? styles.active : ''}
                                                aria-current={view === key ? 'page' : undefined}
                                                onClick={() => runShift(key)}
                                            >
                                                <Icon size={18} aria-hidden="true" />
                                                <span className={styles.navLabel}>{item.label}</span>
                                                {count > 0 && (
                                                    <span className={styles.navCount} aria-label={`${count} new`}>{count > 99 ? '99+' : count}</span>
                                                )}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                            <div className={styles.sidebar_footer}>
                                <button type="button" className={styles.logoutItem} onClick={loggingOut ? undefined : confirmLogout} aria-disabled={loggingOut}>
                                    {loggingOut ? <Spinner /> : <MdLogout size={18} />}
                                    {loggingOut ? 'Logging out…' : 'Log out'}
                                </button>
                            </div>
                        </nav>
                        <main className={styles.main_content}>
                            <div className={styles.topbar}>
                                <span className={styles.topbarTitle}>{ITEMS[view]?.label}</span>
                                <span className={styles.roleChip}>{meta.label}</span>
                                <NotificationBell auth={result.auth} session={session} summary={notif} onNavigate={navigate} onViewAll={openNotifications} />
                            </div>
                            {vacation.on && (
                                <div className={styles.vacationBar} role="status">
                                    <span>Vacation mode is on. Customers can&apos;t order from you.</span>
                                    <button type="button" className={styles.vacationOff} onClick={turnOffVacation} disabled={vacation.saving}>
                                        {vacation.saving && <Spinner />} Turn off
                                    </button>
                                </div>
                            )}
                            {renderView()}
                        </main>
                    </div>
                </>
            )}
            {fullPageLoading && <FullPageLoading />}
        </div>
    );
}
