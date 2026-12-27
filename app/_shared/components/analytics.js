'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FiShoppingCart, FiEye, FiPercent, FiRefreshCw, FiPackage, FiCreditCard } from 'react-icons/fi';
import Chart from 'chart.js/auto';
import styles from './css/analytics.module.css';
import Wait from '../../../components/wait';
import { bizPost } from '../../../utils/bizApi';

// Every number on this page comes from POST /seller/analytics-charts. No samples.

const PERIODS = [
  { id: 'week', label: 'Last 7 days' },
  { id: 'month', label: 'Last 30 days' },
  { id: 'year', label: 'Last 12 months' },
  { id: 'overall', label: 'Overall' },
];

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('en-IN');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const isNil = (v) => v === null || v === undefined;
const fmtNum = (v) => (isNil(v) ? '-' : num.format(v));
const fmtMoney = (v) => (isNil(v) ? '-' : inr.format(v));
// rates arrive from the server already as percentages; shown as given
const fmtRate = (v) => (isNil(v) ? '-' : `${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`);

// "2026-12-21" -> "21 Dec", "2026-12" -> "Dec 2026"
const fmtLabel = (s) => {
  const [y, m, d] = String(s).split('-');
  const mon = MONTHS[Number(m) - 1];
  if (!mon) return s;
  return d ? `${Number(d)} ${mon}` : `${mon} ${y}`;
};
const fmtDate = (s) => {
  const [y, m, d] = String(s).slice(0, 10).split('-');
  const mon = MONTHS[Number(m) - 1];
  return mon && d ? `${Number(d)} ${mon} ${y}` : s;
};

const COLORS = {
  views: '#3498db',
  orders: '#2ecc71',
  revenue: '#9b59b6',
  bar: 'rgba(52, 152, 219, 0.75)',
  barBorder: 'rgba(52, 152, 219, 1)',
};

const Empty = ({ text = 'No orders in this period' }) => <div className={styles.empty}>{text}</div>;

const ProductAnalytics = ({ auth, session }) => {
  const [period, setPeriod] = useState('week');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const requestId = useRef(0);

  const canvases = useRef({});
  const instances = useRef({});

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const res = await bizPost('analytics-charts', { auth, session }, { period });
      const d = res?.summary ? res : res?.data;
      if (!d?.summary) throw new Error('The server sent no analytics data.');
      if (id === requestId.current) setData(d);
    } catch (e) {
      console.error('analytics-charts error:', e);
      if (id === requestId.current) {
        setData(null);
        setError(e.message || 'Could not load analytics.');
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [auth, session, period]);

  useEffect(() => { load(); }, [load]);

  const s = data?.summary;
  const hasOrders = !!s && Number(s.orders) > 0;
  const funnel = (data?.funnel || []).filter((f) => !isNil(f.count));
  const topProducts = data?.top_products || [];
  const performance = data?.product_performance || [];
  const byState = data?.orders_by_state || [];
  const vp = data?.visits_vs_purchases;
  const showViewsNote = !!(data?.views_since && data?.from && String(data.from).slice(0, 10) < String(data.views_since).slice(0, 10));

  // (Re)build the charts whenever new data arrives.
  useEffect(() => {
    const destroyAll = () => {
      Object.values(instances.current).forEach((c) => c?.destroy());
      instances.current = {};
    };
    destroyAll();
    if (!data) return destroyAll;

    const make = (key, cfg) => {
      const el = canvases.current[key];
      if (el) instances.current[key] = new Chart(el, cfg);
    };

    if (vp?.labels?.length) {
      make('visits', {
        type: 'line',
        data: {
          labels: vp.labels.map(fmtLabel),
          datasets: [
            {
              label: 'Product views',
              data: vp.views || [],
              yAxisID: 'yViews',
              borderColor: COLORS.views,
              backgroundColor: 'rgba(52, 152, 219, 0.1)',
              borderWidth: 2,
              tension: 0.3,
              spanGaps: false, // null = not recorded: a gap, never 0
            },
            {
              label: 'Orders',
              data: vp.orders || [],
              yAxisID: 'yOrders',
              borderColor: COLORS.orders,
              backgroundColor: 'rgba(46, 204, 113, 0.1)',
              borderWidth: 2,
              tension: 0.3,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { position: 'top' },
            tooltip: {
              callbacks: {
                label: (ctx) => `${ctx.dataset.label}: ${isNil(ctx.raw) ? 'not recorded' : num.format(ctx.raw)}`,
                afterBody: (items) => {
                  const r = vp.revenue?.[items[0]?.dataIndex];
                  return isNil(r) ? '' : `Revenue: ${inr.format(r)}`;
                },
              },
            },
          },
          scales: {
            yViews: { type: 'linear', position: 'left', beginAtZero: true, title: { display: true, text: 'Views' } },
            yOrders: {
              type: 'linear', position: 'right', beginAtZero: true,
              title: { display: true, text: 'Orders' },
              grid: { drawOnChartArea: false },
              ticks: { precision: 0 },
            },
          },
        },
      });
    }

    if (funnel.length) {
      make('funnel', {
        type: 'bar',
        data: {
          labels: funnel.map((f) => f.label || f.step),
          datasets: [{
            label: 'Count',
            data: funnel.map((f) => f.count),
            backgroundColor: COLORS.bar,
            borderColor: COLORS.barBorder,
            borderWidth: 1,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (ctx) => num.format(ctx.raw) } },
          },
          scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
        },
      });
    }

    if (topProducts.length) {
      make('top', {
        type: 'bar',
        data: {
          labels: topProducts.map((p) => p.title),
          datasets: [{
            label: 'Revenue',
            data: topProducts.map((p) => p.revenue),
            backgroundColor: 'rgba(46, 204, 113, 0.75)',
            borderColor: 'rgba(46, 204, 113, 1)',
            borderWidth: 1,
          }],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (ctx) => inr.format(ctx.raw) } },
          },
          scales: {
            x: { beginAtZero: true, ticks: { callback: (v) => inr.format(v) } },
            y: { ticks: { callback(v) { const t = this.getLabelForValue(v); return t.length > 22 ? `${t.slice(0, 21)}…` : t; } } },
          },
        },
      });
    }

    if (byState.length) {
      make('states', {
        type: 'bar',
        data: {
          labels: byState.map((r) => r.state || 'Unknown'),
          datasets: [{
            label: 'Orders',
            data: byState.map((r) => r.orders),
            backgroundColor: COLORS.bar,
            borderColor: COLORS.barBorder,
            borderWidth: 1,
          }],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (ctx) => `${num.format(ctx.raw)} orders` } },
          },
          scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
        },
      });
    }

    return destroyAll;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const periodLabel = PERIODS.find((p) => p.id === period)?.label;
  const payment = data?.orders_by_payment;

  return (
    <div className={styles.an}>
      <div className={styles.pageHead}>
        <h2 className={styles.pageTitle}>Analytics</h2>
        <div className={styles.selection} role="tablist" aria-label="Period">
          {PERIODS.map((p) => (
            <span
              key={p.id}
              role="tab"
              aria-selected={period === p.id}
              className={period === p.id ? styles.active : ''}
              onClick={() => !loading && setPeriod(p.id)}
            >
              {p.label}
            </span>
          ))}
        </div>
      </div>

      {loading ? (
        <Wait />
      ) : error ? (
        <div className={styles.errorBox}>
          <p>{error}</p>
          <button type="button" className={styles.retryBtn} onClick={load}>
            <FiRefreshCw /> Retry
          </button>
        </div>
      ) : (
        <>
          <div className={styles.statsContainer}>
            <div className={styles.statCard}>
              <h3 className={styles.statTitle}><FiPackage className="icon" /> Orders</h3>
              <div className={styles.statValue}>{fmtNum(s.orders)}</div>
              <div className={styles.statDescription}>
                {payment ? `COD ${fmtNum(payment.cod)} · Prepaid ${fmtNum(payment.prepaid)}` : periodLabel}
              </div>
            </div>
            <div className={styles.statCard}>
              <h3 className={styles.statTitle}><FiCreditCard className="icon" /> Revenue</h3>
              <div className={styles.statValue}>{fmtMoney(s.revenue)}</div>
              <div className={styles.statDescription}>Avg. order {fmtMoney(s.average_order_value)}</div>
            </div>
            <div className={styles.statCard}>
              <h3 className={styles.statTitle}><FiEye className="icon" /> Product views</h3>
              <div className={styles.statValue}>{fmtNum(s.product_views)}</div>
              <div className={styles.statDescription}>{periodLabel}</div>
            </div>
            <div className={styles.statCard}>
              <h3 className={styles.statTitle}><FiPercent className="icon" /> Conversion rate</h3>
              <div className={styles.statValue}>{fmtRate(s.conversion_rate)}</div>
              <div className={styles.statDescription}>Orders / product views</div>
            </div>
            <div className={styles.statCard}>
              <h3 className={styles.statTitle}><FiShoppingCart className="icon" /> Checkout abandonment</h3>
              <div className={styles.statValue}>{fmtRate(s.abandonment_rate)}</div>
              <div className={styles.statDescription}>
                {fmtNum(s.unpaid_checkouts)} unpaid of {fmtNum(s.checkouts)} checkouts
              </div>
            </div>
          </div>

          {!hasOrders && <div className={styles.notice}>No orders in this period</div>}

          <div className={styles.chartGrid}>
            <div className={styles.container}>
              <div className={styles.header}>
                <h2 className={styles.title}>Visits vs purchases</h2>
              </div>
              {vp?.labels?.length ? (
                <div className={styles.chartWrapper}>
                  <canvas ref={(el) => { canvases.current.visits = el; }} />
                </div>
              ) : <Empty text="No data in this period" />}
              {showViewsNote && (
                <p className={styles.chartNote}>Daily views are recorded since {fmtDate(data.views_since)}</p>
              )}
            </div>

            <div className={styles.container}>
              <div className={styles.header}>
                <h2 className={styles.title}>Orders by state</h2>
              </div>
              {byState.length ? (
                <div className={styles.chartWrapper}>
                  <canvas ref={(el) => { canvases.current.states = el; }} />
                </div>
              ) : <Empty />}
            </div>

            <div className={styles.container}>
              <div className={styles.header}>
                <h2 className={styles.title}>Conversion funnel</h2>
              </div>
              {funnel.length ? (
                <div className={styles.chartWrapper}>
                  <canvas ref={(el) => { canvases.current.funnel = el; }} />
                </div>
              ) : <Empty text="No data in this period" />}
            </div>

            <div className={styles.container}>
              <div className={styles.header}>
                <h2 className={styles.title}>Top products by revenue</h2>
              </div>
              {topProducts.length ? (
                <div className={styles.chartWrapper}>
                  <canvas ref={(el) => { canvases.current.top = el; }} />
                </div>
              ) : <Empty />}
            </div>
          </div>

          <div className={styles.container}>
            <div className={styles.header}>
              <h2 className={styles.title}>Product performance</h2>
            </div>
            {performance.length ? (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th className={styles.num}>Views</th>
                      <th className={styles.num}>Orders</th>
                      <th className={styles.num}>Conversion</th>
                      <th className={styles.num}>Revenue</th>
                      <th className={styles.num}>Rating</th>
                      <th className={styles.num}>Returns</th>
                    </tr>
                  </thead>
                  <tbody>
                    {performance.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <div className={styles.productCell}>
                            {p.image && <img src={p.image} alt="" loading="lazy" />}
                            <span title={p.title}>{p.title}</span>
                          </div>
                        </td>
                        <td className={styles.num}>{fmtNum(p.views)}</td>
                        <td className={styles.num}>{fmtNum(p.orders)}</td>
                        <td className={styles.num}>{fmtRate(p.conversion_rate)}</td>
                        <td className={styles.num}>{fmtMoney(p.revenue)}</td>
                        <td className={styles.num}>{isNil(p.rating) ? '-' : Number(p.rating).toLocaleString('en-IN', { maximumFractionDigits: 1 })}</td>
                        <td className={styles.num}>{fmtNum(p.returns)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty />}
          </div>
        </>
      )}
    </div>
  );
};

export default ProductAnalytics;
