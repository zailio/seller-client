import { useState, useEffect, useCallback, useRef } from 'react';
import styles from './css/deliveryWarehouse.module.css';
import ship from './css/shipping.module.css';
import { ImSpinner2 } from 'react-icons/im';
import { CiEdit } from "react-icons/ci";
import { FaWarehouse, FaTags, FaWallet, FaHistory, FaRupeeSign, FaInfoCircle } from 'react-icons/fa';
import { sellerPost, rupees } from '../../../utils/sellerApi';
import LabelBranding from './LabelBranding';
import WalletRecharge, { DEFAULT_RULES, getPendingRecharge, pollRechargeStatus } from './WalletRecharge';

// Shipping runs on AajTeq's Delhivery account: the seller only registers pickup
// warehouses here and keeps money in the wallet. Booking a shipment takes Delhivery's
// charge from the wallet (Orders → Confirmed).

// 2-60 letters/numbers/space . _ & -  (unique across AajTeq, cannot change later)
const WAREHOUSE_NAME = /^[A-Za-z0-9 ._&-]{2,60}$/;
const MAX_WAREHOUSES = 10;

const EMPTY_FORM = {
  name: '',
  registered_name: '',
  phone: '',
  email: '',
  address: '',
  city: '',
  pin: '',
  country: 'India',
  return_address: '',
  return_city: '',
  return_pin: '',
  return_state: '',
  return_country: 'India',
};

const FIELD_LABELS = {
  name: 'Warehouse name', registered_name: 'Registered name', phone: 'Phone', email: 'Email',
  address: 'Address', city: 'City', pin: 'Pincode', country: 'Country',
  return_address: 'Return address', return_city: 'Return city', return_pin: 'Return pincode',
  return_state: 'Return state', return_country: 'Return country',
};

const fmtDateTime = (v) => {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d.getTime())) return String(v);
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
};

// The API returns the warehouse list either directly or as { warehouse: [...] }.
const pickList = (v) => (Array.isArray(v) ? v : Array.isArray(v?.warehouse) ? v.warehouse : null);

const DeliveryWarehousePage = ({
  auth,
  session,
  addNotification,
  warehouse,
  setWareHouse,
  subTab, // tab from the URL (/delivery/labels)
  onSubTabChange,
}) => {
  const warehouses = Array.isArray(warehouse) ? warehouse : [];

  const urlTab = ['warehouses', 'labels', 'payments'].includes(subTab) ? subTab : 'warehouses';
  const [activeTab, setActiveTabState] = useState(urlTab);
  useEffect(() => { setActiveTabState(urlTab); }, [urlTab]);
  const setActiveTab = (tab) => { setActiveTabState(tab); onSubTabChange?.(tab); };
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingWarehouse, setEditingWarehouse] = useState(null);
  const [subm, setSubm] = useState(false);
  const [formError, setFormError] = useState('');
  const [missingKeys, setMissingKeys] = useState([]);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [loadingWarehouses, setLoadingWarehouses] = useState(false);

  // ---- wallet ----
  const [walletBalance, setWalletBalance] = useState(null);
  const [walletRules, setWalletRules] = useState(DEFAULT_RULES);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [historyView, setHistoryView] = useState('entries'); // entries | recharges
  const [history, setHistory] = useState({
    entries: { page: 0, items: [], hasMore: true, loading: false, error: '' },
    recharges: { page: 0, items: [], hasMore: true, loading: false, error: '' },
  });
  const checkingPending = useRef(false);

  const loadWarehouses = useCallback(async () => {
    setLoadingWarehouses(true);
    const r = await sellerPost('/seller/get-ware-houses', { session_id: session }, auth);
    setLoadingWarehouses(false);
    if (!r.ok) return;
    const list = pickList(r.data.data);
    if (list) setWareHouse(list);
    if (typeof r.data.wallet_balance === 'number') setWalletBalance(r.data.wallet_balance);
  }, [auth, session, setWareHouse]);

  const loadWallet = useCallback(async () => {
    const r = await sellerPost('/seller/wallet', { session_id: session }, auth);
    if (!r.ok) return;
    if (typeof r.data.balance === 'number') setWalletBalance(r.data.balance);
    if (r.data.rules) setWalletRules({ ...DEFAULT_RULES, ...r.data.rules });
  }, [auth, session]);

  const historyRef = useRef(history);
  historyRef.current = history;

  const loadHistory = useCallback(async (kind, reset = false) => {
    const nextPage = reset ? 1 : historyRef.current[kind].page + 1;
    setHistory((h) => ({ ...h, [kind]: { ...h[kind], loading: true, error: '' } }));
    const path = kind === 'entries' ? '/seller/wallet/entries' : '/seller/wallet/recharges';
    const r = await sellerPost(path, { session_id: session, page: nextPage }, auth);
    setHistory((h) => {
      if (!r.ok) return { ...h, [kind]: { ...h[kind], loading: false, error: r.data.message } };
      const rows = Array.isArray(r.data.data) ? r.data.data : [];
      const items = reset ? rows : [...h[kind].items, ...rows];
      return { ...h, [kind]: { page: nextPage, items, hasMore: Boolean(r.data.has_more), loading: false, error: '' } };
    });
  }, [auth, session]);

  // A recharge left open (Checkout closed, app switched away): ask the server again.
  const checkPendingRecharge = useCallback(async () => {
    const orderId = getPendingRecharge();
    if (!orderId || checkingPending.current) return;
    checkingPending.current = true;
    const res = await pollRechargeStatus({ auth, session, orderId });
    checkingPending.current = false;
    if (res?.recharge?.status === 'paid') {
      setWalletBalance(res.balance);
      addNotification({ h2: 'Money added', desc: `${rupees(res.recharge.amount)} added to your wallet.`, tag: 'done' });
      loadHistory('entries', true);
      loadHistory('recharges', true);
    }
  }, [auth, session, addNotification, loadHistory]);

  useEffect(() => {
    loadWarehouses();
    loadWallet();
    checkPendingRecharge();
    const onVisible = () => { if (document.visibilityState === 'visible') checkPendingRecharge(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeTab !== 'payments') return;
    if (history[historyView].page === 0 && !history[historyView].loading) loadHistory(historyView, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, historyView]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (missingKeys.includes(name)) setMissingKeys((k) => k.filter((x) => x !== name));
  };

  const resetForm = () => {
    setFormData(EMPTY_FORM);
    setShowCreateForm(false);
    setEditingWarehouse(null);
    setFormError('');
    setMissingKeys([]);
  };

  const openCreate = () => {
    if (warehouses.length >= MAX_WAREHOUSES) {
      addNotification({ h2: 'Limit reached', desc: `You can have at most ${MAX_WAREHOUSES} warehouses.`, tag: 'info' });
      return;
    }
    setFormData(EMPTY_FORM);
    setEditingWarehouse(null);
    setFormError('');
    setMissingKeys([]);
    setShowCreateForm(true);
  };

  const editWarehouse = (w) => {
    const next = { ...EMPTY_FORM };
    Object.keys(EMPTY_FORM).forEach((k) => { if (w[k] != null && w[k] !== '') next[k] = String(w[k]); });
    setFormData(next);
    setEditingWarehouse(w);
    setFormError('');
    setMissingKeys([]);
    setShowCreateForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setMissingKeys([]);

    const data = Object.fromEntries(Object.entries(formData).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
    if (!editingWarehouse && !WAREHOUSE_NAME.test(data.name)) {
      setFormError('Warehouse name must be 2–60 characters: letters, numbers, spaces and . _ & -');
      return;
    }
    if (!/^\d{10}$/.test(data.phone)) { setFormError('Enter a 10-digit phone number.'); return; }
    if (!/^\d{6}$/.test(data.pin)) { setFormError('Enter a 6-digit pincode.'); return; }
    if (data.return_pin && !/^\d{6}$/.test(data.return_pin)) { setFormError('Enter a 6-digit return pincode.'); return; }
    if (!data.registered_name) delete data.registered_name;

    setSubm(true);
    const r = await sellerPost(
      `/seller/${editingWarehouse ? 'update-ware-house' : 'add-ware-houses'}`,
      { session_id: session, data },
      auth
    );
    setSubm(false);

    if (!r.ok) {
      setFormError(r.data.message);
      if (Array.isArray(r.data.missing_keys)) setMissingKeys(r.data.missing_keys);
      return;
    }

    const list = pickList(r.data.data);
    if (list) setWareHouse(list);
    else if (editingWarehouse) setWareHouse(warehouses.map((w) => (w.name === editingWarehouse.name ? { ...w, ...data } : w)));
    else loadWarehouses();

    addNotification({
      h2: editingWarehouse ? 'Updated' : 'Created',
      desc: editingWarehouse ? 'Warehouse updated.' : 'Warehouse registered with Delhivery.',
      tag: 'done',
    });
    resetForm();
  };

  const copyReturnAddress = () => {
    setFormData(prev => ({
      ...prev, return_address: prev.address, return_city: prev.city, return_pin: prev.pin,
    }));
  };

  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape' && showCreateForm && !subm) resetForm();
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showCreateForm, subm]);

  const req = <span className={styles.required}>*</span>;
  const miss = (k) => (missingKeys.includes(k) ? { borderColor: '#dc2626' } : undefined);

  const renderWarehousesTab = () => (
    <div className={styles.tabContent}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Pickup warehouses</h2>
        <button className={styles.primaryBtn} onClick={openCreate}>
          <span className={styles.btnIcon}>+</span> Add Warehouse
        </button>
      </div>

      <p className={ship.infoBox}>
        <FaInfoCircle /> Shipping runs on AajTeq&apos;s Delhivery account — you don&apos;t need your own.
        Add the addresses the courier collects from, keep money in the <strong>Wallet</strong>, then book
        shipments from <strong>Orders → Confirmed</strong>. Courier pickups are scheduled from <strong>Orders → Pickup</strong>.
      </p>

      <div className={styles.warehouseListContainer}>
        {loadingWarehouses && !warehouses.length ? (
          <div className={ship.empty}><ImSpinner2 className={ship.spin} /> Loading warehouses…</div>
        ) : !warehouses.length ? (
          <div className={ship.empty}>No warehouse yet. Add one to start shipping orders.</div>
        ) : (
          <div className={styles.warehouseGrid}>
            {warehouses.map(w => (
              <div key={w.name} className={styles.warehouseCard}>
                <div className={styles.warehouseHeader}>
                  <h3 className={styles.warehouseName}>{w.name}</h3>
                  <div className={styles.warehouseActions}>
                    <button className={styles.actionBtn} onClick={() => editWarehouse(w)} title="Edit warehouse">
                      <CiEdit size={22} />
                    </button>
                  </div>
                </div>
                <div className={styles.warehouseDetails}>
                  {w.registered_name && <p><strong>Registered name:</strong> {w.registered_name}</p>}
                  <p><strong>Phone:</strong> {w.phone}</p>
                  {w.email && <p><strong>Email:</strong> {w.email}</p>}
                  <p><strong>Address:</strong> {[w.address, w.city].filter(Boolean).join(', ')} - {w.pin}</p>
                  <p><strong>Return address:</strong> {[w.return_address, w.return_city, w.return_state].filter(Boolean).join(', ')}{w.return_pin ? ` - ${w.return_pin}` : ''}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showCreateForm && (
        <div className={styles.modalOverlay} onClick={() => !subm && resetForm()}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalContent}>
              <div className={styles.modalHeader}>
                <h3 className={styles.modalTitle}>{editingWarehouse ? `Edit ${editingWarehouse.name}` : 'Add warehouse'}</h3>
                <button className={styles.closeBtn} onClick={resetForm} disabled={subm}>×</button>
              </div>

              <form onSubmit={handleSubmit} className={styles.form}>
                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Warehouse name {req}</label>
                    <input
                      type="text" name="name" value={formData.name} onChange={handleInputChange}
                      className={styles.input} style={miss('name')} required readOnly={!!editingWarehouse}
                      minLength={2} maxLength={60}
                      title="2-60 letters, numbers, spaces and . _ & -"
                    />
                    {!editingWarehouse && <small style={{ color: '#64748b' }}>Must be unique on AajTeq. It cannot be changed later.</small>}
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Registered name <span style={{ color: '#64748b', fontWeight: 400 }}>(optional)</span></label>
                    <input type="text" name="registered_name" value={formData.registered_name} onChange={handleInputChange} className={styles.input} />
                  </div>
                </div>
                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Phone {req}</label>
                    <input type="tel" name="phone" value={formData.phone} onChange={handleInputChange} className={styles.input} style={miss('phone')} required maxLength="10" inputMode="numeric" />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Email {req}</label>
                    <input type="email" name="email" value={formData.email} onChange={handleInputChange} className={styles.input} style={miss('email')} required />
                  </div>
                </div>
                <div className={styles.formGroup}>
                  <label className={styles.label}>Address {req}</label>
                  <textarea name="address" value={formData.address} onChange={handleInputChange} className={styles.textarea} style={miss('address')} rows="3" required />
                </div>
                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>City {req}</label>
                    <input type="text" name="city" value={formData.city} onChange={handleInputChange} className={styles.input} style={miss('city')} required />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Pincode {req}</label>
                    <input type="text" name="pin" value={formData.pin} onChange={handleInputChange} className={styles.input} style={miss('pin')} required maxLength="6" inputMode="numeric" />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Country</label>
                    <select name="country" value={formData.country} onChange={handleInputChange} className={styles.select}><option value="India">India</option></select>
                  </div>
                </div>
                <div className={styles.sectionDivider}>
                  <h4 className={styles.sectionSubtitle}>Return address</h4>
                  <button type="button" className={styles.copyBtn} onClick={copyReturnAddress}>Copy from above</button>
                </div>
                <div className={styles.formGroup}>
                  <label className={styles.label}>Return address {req}</label>
                  <textarea name="return_address" value={formData.return_address} onChange={handleInputChange} className={styles.textarea} style={miss('return_address')} rows="3" required />
                </div>
                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Return city {req}</label>
                    <input type="text" name="return_city" value={formData.return_city} onChange={handleInputChange} className={styles.input} style={miss('return_city')} required />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Return pincode {req}</label>
                    <input type="text" name="return_pin" value={formData.return_pin} onChange={handleInputChange} className={styles.input} style={miss('return_pin')} required maxLength="6" inputMode="numeric" />
                  </div>
                </div>
                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Return state {req}</label>
                    <input type="text" name="return_state" value={formData.return_state} onChange={handleInputChange} className={styles.input} style={miss('return_state')} required />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Return country</label>
                    <select name="return_country" value={formData.return_country} onChange={handleInputChange} className={styles.select}>
                      <option value="India">India</option>
                    </select>
                  </div>
                </div>

                {formError && (
                  <p className={ship.errBox}>
                    {formError}
                    {missingKeys.length > 0 && <> — missing: {missingKeys.map((k) => FIELD_LABELS[k] || k).join(', ')}</>}
                  </p>
                )}

                <div className={styles.formActions}>
                  <button type="button" className={styles.secondaryBtn} onClick={resetForm} disabled={subm}>Cancel</button>
                  <button type="submit" className={styles.primaryBtn} disabled={subm}>
                    {subm ? <ImSpinner2 className={styles.spinner} /> : editingWarehouse ? 'Update warehouse' : 'Register warehouse'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // Real label branding (icon + server-drawn sample). Customer phone / address are
  // never printed on seller labels — only name, district and state (with code).
  const renderLabelsTab = () => (
    <div className={styles.tabContent}>
      <LabelBranding auth={auth} session={session} addNotification={addNotification} />
    </div>
  );

  const KIND_LABEL = { recharge: 'Recharge', shipping: 'Shipping', shipping_refund: 'Shipping refund' };

  const renderPaymentsTab = () => {
    const h = history[historyView];
    return (
      <div className={styles.tabContent}>
        <div className={ship.walletTop}>
          <div>
            <div className={ship.label}>Shipping wallet balance</div>
            <div className={ship.balance}>{walletBalance == null ? '…' : rupees(walletBalance)}</div>
          </div>
          <button className={ship.btnPrimary} onClick={() => setShowPaymentModal(true)}>
            <FaRupeeSign /> Add money
          </button>
        </div>

        <p className={ship.muted} style={{ marginTop: 0 }}>
          Booking a shipment takes Delhivery&apos;s quoted charge from this wallet. Cancelling a booking before
          pickup puts the charge back.
        </p>

        <div className={styles.sectionHeader}>
          <h3 className={styles.transactionsTitle}><FaHistory /> History</h3>
        </div>
        <div className={ship.segmented} role="group" aria-label="History type">
          <button type="button" aria-pressed={historyView === 'entries'} onClick={() => setHistoryView('entries')}>Wallet entries</button>
          <button type="button" aria-pressed={historyView === 'recharges'} onClick={() => setHistoryView('recharges')}>Recharges</button>
        </div>

        {h.error && <p className={ship.errBox}>{h.error}</p>}

        <div className={ship.tableScroll}>
          {historyView === 'entries' ? (
            <table className={ship.requestTable}>
              <thead>
                <tr><th>Date</th><th>Description</th><th>Type</th><th>Amount</th><th>Balance after</th></tr>
              </thead>
              <tbody>
                {h.items.map((tx) => (
                  <tr key={tx.id}>
                    <td>{fmtDateTime(tx.created_at)}</td>
                    <td>{tx.description || KIND_LABEL[tx.kind] || tx.kind}</td>
                    <td><span className={`${ship.status} ${ship['status_' + tx.direction] || ''}`}>{KIND_LABEL[tx.kind] || tx.kind}</span></td>
                    <td className={tx.direction === 'credit' ? ship.credit : ship.debit}>
                      {tx.direction === 'credit' ? '+' : '−'}{rupees(tx.amount)}
                    </td>
                    <td>{rupees(tx.balance_after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className={ship.requestTable}>
              <thead>
                <tr><th>Created</th><th>Amount</th><th>Status</th><th>Paid at</th><th>Razorpay order</th></tr>
              </thead>
              <tbody>
                {h.items.map((rc) => (
                  <tr key={rc.razorpay_order_id || rc.id}>
                    <td>{fmtDateTime(rc.created_at)}</td>
                    <td className={ship.money}>{rupees(rc.amount)}</td>
                    <td><span className={`${ship.status} ${ship['status_' + rc.status] || ''}`}>{rc.status}</span></td>
                    <td>{rc.paid_at ? fmtDateTime(rc.paid_at) : '—'}</td>
                    <td><span className={ship.tracking}>{rc.razorpay_order_id}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {!h.loading && !h.error && h.page > 0 && !h.items.length && (
          <div className={ship.empty}>{historyView === 'entries' ? 'No wallet activity yet.' : 'No recharges yet.'}</div>
        )}
        <div className={ship.center}>
          {h.loading
            ? <span className={ship.muted}><ImSpinner2 className={ship.spin} /> Loading…</span>
            : h.hasMore && h.page > 0 && <button className={ship.btnGhost} onClick={() => loadHistory(historyView)}>Load more</button>}
        </div>

        {showPaymentModal && (
          <WalletRecharge
            auth={auth}
            session={session}
            addNotification={addNotification}
            rules={walletRules}
            onClose={() => setShowPaymentModal(false)}
            onCredited={(balance) => {
              if (typeof balance === 'number') setWalletBalance(balance);
              loadHistory('entries', true);
              loadHistory('recharges', true);
            }}
          />
        )}
      </div>
    );
  };

  return (
    <div className={styles.container}>
      <div className={styles.wrapper}>
        <div className={styles.tabContainer}>
          <div className={styles.tabHeader}>
            <button
              className={`${styles.tabBtn} ${activeTab === 'warehouses' ? styles.activeTab : ''}`}
              onClick={() => setActiveTab('warehouses')}
            >
              <FaWarehouse className={styles.tabIcon} /> Warehouses
            </button>
            <button
              className={`${styles.tabBtn} ${activeTab === 'labels' ? styles.activeTab : ''}`}
              onClick={() => setActiveTab('labels')}
            >
              <FaTags className={styles.tabIcon} /> Labels & Branding
            </button>
            <button
              className={`${styles.tabBtn} ${activeTab === 'payments' ? styles.activeTab : ''}`}
              onClick={() => setActiveTab('payments')}
            >
              <FaWallet className={styles.tabIcon} /> Wallet{walletBalance != null ? ` · ${rupees(walletBalance)}` : ''}
            </button>
          </div>

          {activeTab === 'warehouses' && renderWarehousesTab()}
          {activeTab === 'labels' && renderLabelsTab()}
          {activeTab === 'payments' && renderPaymentsTab()}
        </div>
      </div>
    </div>
  );
};

export default DeliveryWarehousePage;
