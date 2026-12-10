import { useState, useEffect } from 'react';
import styles from './css/deliveryWarehouse.module.css';
import { ImSpinner2 } from 'react-icons/im';
import { CiEdit } from "react-icons/ci";
import {
  FaShippingFast, FaExternalLinkAlt, FaWarehouse,
  FaTags, FaWallet, FaHistory, FaRupeeSign, FaClock
} from 'react-icons/fa';
import config from '../../../utils/config';
import { Spinner } from '../ui/parts';
import LabelBranding from './LabelBranding';

const DeliveryWarehousePage = ({
  auth,
  session,
  addNotification,
  warehouse,
  setWareHouse
}) => {
  const [activeTab, setActiveTab] = useState('warehouses');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingWarehouse, setEditingWarehouse] = useState(null);
  const [subm, setSubm] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [walletBalance, setWalletBalance] = useState(2450.00);
  const [transactions, setTransactions] = useState([
    { id: 1, date: '2025-11-01', time: '10:30 AM', desc: 'Wallet Recharge', type: 'credit', amount: 5000 },
    { id: 2, date: '2025-11-02', time: '02:45 PM', desc: 'Shipping Label #AWB123456', type: 'debit', amount: 120 },
    { id: 3, date: '2025-11-03', time: '11:20 AM', desc: 'Shipping Label #AWB987654', type: 'debit', amount: 240 },
    { id: 4, date: '2025-11-05', time: '09:15 AM', desc: 'Refund for Order #9988', type: 'credit', amount: 120 },
  ]);

  // Days of week for pickup
  const daysOfWeek = [
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
    'sunday'
  ];

  // Time options for pickup (hour:minute AM/PM)
  const generateTimeOptions = () => {
    const options = [];
    for (let hour = 0; hour < 24; hour++) {
      for (let minute = 0; minute < 60; minute += 30) {
        const period = hour >= 12 ? 'PM' : 'AM';
        const displayHour = hour % 12 || 12;
        const displayMinute = minute.toString().padStart(2, '0');
        const value = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;
        const display = `${displayHour}:${displayMinute} ${period}`;
        options.push({ value, display });
      }
    }
    return options;
  };

  const timeOptions = generateTimeOptions();

  const [formData, setFormData] = useState({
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
    // Pickup settings
    pickup_days: [], // Array of selected days
    pickup_time: '09:00',
  });

  // Helper function to format time for display
  const formatTimeForDisplay = (timeValue) => {
    if (!timeValue) return '';
    const [hour, minute] = timeValue.split(':').map(Number);
    const period = hour >= 12 ? 'PM' : 'AM';
    const displayHour = hour % 12 || 12;
    return `${displayHour}:${minute.toString().padStart(2, '0')} ${period}`;
  };

  // Helper function to get day abbreviations
  const getDayAbbreviation = (day) => {
    const abbreviations = {
      'Monday': 'Mon',
      'Tuesday': 'Tue',
      'Wednesday': 'Wed',
      'Thursday': 'Thu',
      'Friday': 'Fri',
      'Saturday': 'Sat',
      'Sunday': 'Sun'
    };
    return abbreviations[day] || day.substring(0, 3);
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;

    if (name === 'pickup_days') {
      // Handle day checkbox
      setFormData(prev => {
        // Ensure currentDays is always an array
        const currentDays = Array.isArray(prev.pickup_days) ? [...prev.pickup_days] : [];

        if (checked) {
          // Add day if checked and not already included
          if (!currentDays.includes(value)) {
            return { ...prev, pickup_days: [...currentDays, value] };
          }
        } else {
          // Remove day if unchecked
          return { ...prev, pickup_days: currentDays.filter(day => day !== value) };
        }
        return prev;
      });
    } else if (type === 'checkbox') {
      // Handle other checkboxes
      setFormData(prev => ({ ...prev, [name]: checked }));
    } else {
      // Handle regular inputs
      setFormData(prev => ({ ...prev, [name]: value }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubm(true);

    // Validate pickup days - ensure it's an array and has items
    const pickupDays = Array.isArray(formData.pickup_days) ? formData.pickup_days : [];
    if (pickupDays.length === 0) {
      addNotification({ h2: "Error", desc: "Please select at least one pickup day" });
      setSubm(false);
      return;
    }

    const submissionData = {
      ...formData,
      pickup_days: pickupDays, // Ensure it's an array
      pickup_time_display: formatTimeForDisplay(formData.pickup_time),
      pickup_days_abbr: pickupDays.map(day => getDayAbbreviation(day)).join(', ')
    };

    try {
      const res = await fetch(config.SERVER_URL + `/seller/${editingWarehouse ? 'update-ware-house' : 'add-ware-houses'}`, {
        method: 'POST',
        body: JSON.stringify({
          session_id: session,
          data: submissionData
        }),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth}`,
        }
      });

      if (!res.ok) throw new Error(`Error: ${res.statusText}`);

      const result = await res.json();
      if (result.data.status) {
        if (editingWarehouse) {
          setWareHouse(warehouse.map(w =>
            w.id === editingWarehouse.id ? { ...editingWarehouse, ...submissionData } : w
          ));
          addNotification({
            h2: "Updated",
            desc: `Warehouse updated successfully`
          });
        } else {
          const newWarehouse = {
            id: Date.now(),
            ...submissionData,
            created_at: new Date().toLocaleString()
          };
          setWareHouse([...warehouse, newWarehouse]);
          addNotification({
            h2: "Created",
            desc: `Warehouse added successfully`
          });
        }
      } else throw new Error(`Error`);
    } catch (_) {
      addNotification({ h2: "Error", desc: "Warehouse adding not completed" });
    } finally {
      setSubm(false);
      resetForm();
    }
  };

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    if (!paymentAmount || paymentAmount <= 0) return;
    setIsProcessingPayment(true);
    setTimeout(() => {
      const amount = parseFloat(paymentAmount);
      setWalletBalance(prev => prev + amount);
      setTransactions([
        {
          id: Date.now(),
          date: new Date().toLocaleDateString(),
          time: new Date().toLocaleTimeString(),
          desc: 'Wallet Recharge',
          type: 'credit',
          amount: amount
        },
        ...transactions
      ]);
      setIsProcessingPayment(false);
      setShowPaymentModal(false);
      setPaymentAmount('');
      addNotification({
        h2: "Success",
        desc: `Successfully added ₹${amount} to your wallet`
      });
    }, 1500);
  };

  const resetForm = () => {
    setFormData({
      name: '', registered_name: '', phone: '', email: '', address: '',
      city: '', pin: '', country: 'India', return_address: '', return_city: '',
      return_pin: '', return_state: '', return_country: 'India',
      pickup_days: [], pickup_time: '09:00',
    });
    setShowCreateForm(false);
    setEditingWarehouse(null);
  };

  const editWarehouse = (warehouse) => {
    setFormData({
      name: warehouse.name || '',
      registered_name: warehouse.registered_name || '',
      phone: warehouse.phone || '',
      email: warehouse.email || '',
      address: warehouse.address || '',
      city: warehouse.city || '',
      pin: warehouse.pin || '',
      country: warehouse.country || 'India',
      return_address: warehouse.return_address || '',
      return_city: warehouse.return_city || '',
      return_pin: warehouse.return_pin || '',
      return_state: warehouse.return_state || '',
      return_country: warehouse.return_country || 'India',
      // Pickup settings with defaults for old warehouses
      pickup_days: Array.isArray(warehouse.pickup_days) ? warehouse.pickup_days : [],
      pickup_time: warehouse.pickup_time || '09:00',
    });
    setEditingWarehouse(warehouse);
    setShowCreateForm(true);
  };

  const copyReturnAddress = () => {
    setFormData(prev => ({
      ...prev, return_address: prev.address, return_city: prev.city,
      return_pin: prev.pin, return_state: prev.city
    }));
  };

  const handleConnect = async () => {
    if (!apiKey.trim()) {
      addNotification({ h2: "Error", desc: "Please enter your Delhivery API key" });
      return;
    }
    setIsConnecting(true);
    try {
      const res = await fetch(config.SERVER_URL + `/seller/connect-delhivery`, {
        method: 'POST',
        body: JSON.stringify({ session_id: session, api_key: apiKey }),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` }
      });
      if (!res.ok) throw new Error(`Error: ${res.statusText}`);
      const result = await res.json();
      if (result.data.status) {
        setWareHouse(result.data.data);
      } else throw new Error(result.data.message);
    } catch (e) {
      addNotification({ h2: "Error", desc: e.message });
    } finally {
      setIsConnecting(false);
    }
  };


  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        if (showCreateForm) resetForm();
        if (showPaymentModal) setShowPaymentModal(false);
      }
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [showCreateForm, showPaymentModal]);

  const renderWarehousesTab = () => (
    <div className={styles.tabContent}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Warehouse Management</h2>
        <button className={styles.primaryBtn} onClick={() => setShowCreateForm(true)}>
          <span className={styles.btnIcon}>+</span> Add Warehouse
        </button>
      </div>

      <div className={styles.warehouseListContainer}>
        <div className={styles.warehouseGrid}>
          {warehouse.map(w => (
            <div key={w.id} className={styles.warehouseCard}>
              <div className={styles.warehouseHeader}>
                <h3 className={styles.warehouseName}>{w.name}</h3>
                <div className={styles.warehouseActions}>
                  <button className={styles.actionBtn} onClick={() => editWarehouse(w)} title="Edit Warehouse">
                    <CiEdit size={22} />
                  </button>
                </div>
              </div>

              {/* Pickup Schedule Display */}
              {Array.isArray(w.pickup_days) && w.pickup_days.length > 0 ? (
                <div className={styles.pickupSchedule}>
                  <div className={styles.pickupBadge}>
                    <FaClock className={styles.pickupIcon} />
                    <span className={styles.pickupDays}>
                      {w.pickup_days_abbr || w.pickup_days.map(day => getDayAbbreviation(day)).join(', ')}
                    </span>
                  </div>
                </div>
              ) : (
                <div className={styles.pickupSchedule} style={{ background: '#fef9c3', borderLeftColor: '#ca8a04' }}>
                  <div className={styles.pickupBadge}>
                    <FaClock className={styles.pickupIcon} style={{ color: '#ca8a04' }} />
                    <span className={styles.pickupDays} style={{ color: '#854d0e' }}>
                      Pickup schedule not set
                    </span>
                  </div>
                  <div className={styles.pickupTime} style={{ color: '#854d0e' }}>
                    Click edit to configure pickup days and time
                  </div>
                </div>
              )}

              <div className={styles.warehouseDetails}>
                <p><strong>Phone:</strong> {w.phone}</p>
                <p><strong>Email:</strong> {w.email}</p>
                <p><strong>Address:</strong> {w.address}, {w.city} - {w.pin}</p>
                <p><strong>Return Address:</strong> {w.return_address}, {w.return_city} - {w.return_pin}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {showCreateForm && (
        <div className={styles.modalOverlay} onClick={resetForm}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalContent}>
              <div className={styles.modalHeader}>
                <h3 className={styles.modalTitle}>{editingWarehouse ? 'Edit Warehouse' : 'Create New Warehouse'}</h3>
                <button className={styles.closeBtn} onClick={resetForm}>×</button>
              </div>

              {/* Pickup Schedule Section */}
              <div className={styles.pickupSection}>
                <h4 className={styles.sectionSubtitle}>Pickup Schedule</h4>

                <div className={styles.formGroup}>
                  <label className={styles.label}>Pickup Days <span className={styles.required}>*</span></label>
                  <div className={styles.daysGrid}>
                    {daysOfWeek.map(day => (
                      <label key={day} className={styles.dayCheckbox}>
                        <input
                          type="checkbox"
                          name="pickup_days"
                          value={day}
                          checked={formData.pickup_days && Array.isArray(formData.pickup_days) ? formData.pickup_days.includes(day) : false}
                          onChange={handleInputChange}
                        />
                        <span className={styles.dayLabel}>{day.substring(0, 3)}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Pickup Time</label>
                    <select
                      name="pickup_time"
                      value={formData.pickup_time}
                      onChange={handleInputChange}
                      className={styles.select}
                    >
                      {timeOptions.map(option => (
                        <option key={option.value} value={option.value}>
                          {option.display}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <form onSubmit={handleSubmit} className={styles.form}>
                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Warehouse Name <span className={styles.required}>*</span></label>
                    <input type="text" name="name" value={formData.name} onChange={handleInputChange} className={styles.input} required readOnly={!!editingWarehouse} />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Registered Name<span className={styles.required}>*(optional)</span></label>
                    <input type="text" name="registered_name" value={formData.registered_name} onChange={handleInputChange} className={styles.input} />
                  </div>
                </div>
                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Phone <span className={styles.required}>*</span></label>
                    <input type="tel" name="phone" value={formData.phone} onChange={handleInputChange} className={styles.input} required maxLength="10" />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Email</label>
                    <input type="email" name="email" value={formData.email} onChange={handleInputChange} className={styles.input} />
                  </div>
                </div>
                <div className={styles.formGroup}>
                  <label className={styles.label}>Address</label>
                  <textarea name="address" value={formData.address} onChange={handleInputChange} className={styles.textarea} rows="3" />
                </div>
                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>City</label>
                    <input type="text" name="city" value={formData.city} onChange={handleInputChange} className={styles.input} />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Pincode <span className={styles.required}>*</span></label>
                    <input type="text" name="pin" value={formData.pin} onChange={handleInputChange} className={styles.input} required maxLength="6" />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Country</label>
                    <select name="country" value={formData.country} onChange={handleInputChange} className={styles.select}><option value="India">India</option></select>
                  </div>
                </div>
                <div className={styles.sectionDivider}>
                  <h4 className={styles.sectionSubtitle}>Return Address</h4>
                  <button type="button" className={styles.copyBtn} onClick={copyReturnAddress}>Copy from above</button>
                </div>
                <div className={styles.formGroup}>
                  <label className={styles.label}>Return Address <span className={styles.required}>*</span></label>
                  <textarea name="return_address" value={formData.return_address} onChange={handleInputChange} className={styles.textarea} rows="3" required />
                </div>
                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Return City</label>
                    <input type="text" name="return_city" value={formData.return_city} onChange={handleInputChange} className={styles.input} />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Return Pincode</label>
                    <input type="text" name="return_pin" value={formData.return_pin} onChange={handleInputChange} className={styles.input} maxLength="6" />
                  </div>
                </div>
                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Return State</label>
                    <input type="text" name="return_state" value={formData.return_state} onChange={handleInputChange} className={styles.input} />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Return Country</label>
                    <select name="return_country" value={formData.return_country} onChange={handleInputChange} className={styles.select}>
                      <option value="India">India</option><option value="USA">USA</option><option value="UK">UK</option>
                    </select>
                  </div>
                </div>

                <div className={styles.formActions}>
                  <button type="button" className={styles.secondaryBtn} onClick={resetForm}>Cancel</button>
                  <button type="submit" className={styles.primaryBtn} disabled={subm}>
                    {subm ? <ImSpinner2 className={styles.spinner} /> : editingWarehouse ? 'Update Warehouse' : 'Create Warehouse'}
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

  const renderPaymentsTab = () => (
    <div className={styles.tabContent}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Wallet & Payments</h2>
      </div>

      <div className={styles.walletCard}>
        <div className={styles.walletBalance}>
          <div>
            <div className={styles.balanceLabel}>Current Wallet Balance</div>
            <div className={styles.balanceAmount}>₹{walletBalance.toFixed(2)}</div>
          </div>
          <button
            className={styles.addMoneyBtn}
            onClick={() => setShowPaymentModal(true)}
          >
            <FaRupeeSign /> Add Money
          </button>
        </div>
      </div>

      <div className={styles.sectionHeader}>
        <h3 className={styles.transactionsTitle}>
          <FaHistory /> Transaction History
        </h3>
      </div>

      <div className={styles.transactionsContainer}>
        <table className={styles.transactionsTable}>
          <thead>
            <tr>
              <th>Date & Time</th>
              <th>Description</th>
              <th>Type</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((tx) => (
              <tr key={tx.id}>
                <td>
                  {tx.date} {tx.time}
                </td>
                <td>{tx.desc}</td>
                <td>
                  <span className={`${styles.typeBadge} ${tx.type === 'credit' ? styles.credit : styles.debit}`}>
                    {tx.type === 'credit' ? 'Credited' : 'Deducted'}
                  </span>
                </td>
                <td className={`${styles.amount} ${tx.type === 'credit' ? styles.creditAmount : styles.debitAmount}`}>
                  {tx.type === 'credit' ? '+' : '-'}₹{tx.amount}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showPaymentModal && (
        <div className={styles.modalOverlay} onClick={() => setShowPaymentModal(false)}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalContent}>
              <div className={styles.modalHeader}>
                <h3 className={styles.modalTitle}>Add Funds to Wallet</h3>
                <button
                  className={styles.closeBtn}
                  onClick={() => setShowPaymentModal(false)}
                >
                  ×
                </button>
              </div>

              <form onSubmit={handlePaymentSubmit} className={styles.form}>
                <div className={styles.formGroup}>
                  <label className={styles.label}>Enter Amount (₹)</label>
                  <input
                    type="number"
                    className={styles.input}
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    placeholder="e.g. 1000"
                    min="1"
                    required
                  />
                </div>
                <div className={styles.formActions}>
                  <button type="button" className={styles.secondaryBtn} onClick={() => setShowPaymentModal(false)}>Cancel</button>
                  <button type="submit" className={styles.primaryBtn} disabled={isProcessingPayment}>
                    {isProcessingPayment ? (
                      <>
                        <ImSpinner2 size={20} className={styles.spinner} /> Processing
                      </>
                    ) : 'Pay & Add Balance'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className={styles.container}>
      {Array.isArray(warehouse) ? (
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
                <FaWallet className={styles.tabIcon} /> Wallet
              </button>
            </div>

            {activeTab === 'warehouses' && renderWarehousesTab()}
            {activeTab === 'labels' && renderLabelsTab()}
            {activeTab === 'payments' && renderPaymentsTab()}
          </div>
        </div>
      ) : (
        <div className={styles.integrationContainer}>
          <div className={styles.integrationHeader}>
            <h1>
              <FaShippingFast className={styles.headerIcon} />
              <span>Connect Delhivery Account</span>
            </h1>
          </div>

          <div className={styles.integrationContent}>
            <div className={styles.formGroup}>
              <label htmlFor="api-key">Delhivery API Key</label>
              <input
                type="password"
                id="api-key"
                className={styles.apiInput}
                placeholder="Enter your API key"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                disabled={isConnecting}
              />
            </div>

            <button
              className={styles.connectBtn}
              onClick={handleConnect}
              disabled={isConnecting}
            >
              {isConnecting && <Spinner />}{isConnecting ? 'Connecting...' : 'Connect Account'}
            </button>

            <a
              href="https://help.delhivery.com/docs/api-token-generation"
              target="_blank"
              rel="noopener noreferrer"
              className={styles.tutorialLink}
            >
              <FaExternalLinkAlt className={styles.linkIcon} />
              How to get API Key - Tutorial
            </a>
          </div>
        </div>
      )}

    </div>
  );
};

export default DeliveryWarehousePage;