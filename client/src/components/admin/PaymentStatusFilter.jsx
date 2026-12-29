/* eslint-disable react-refresh/only-export-components */
import { useEffect, useState } from 'react';
import { api } from '../../api.js';

const paymentStatuses = {
  pending: 'Pending',
  payment_pending: 'Awaiting payment',
  payment_created: 'Payment created',
  paid: 'Paid',
  failed: 'Failed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};

export function paymentStatusLabel(status) {
  return paymentStatuses[status] || status;
}

export function usePaymentStatusFilter(kind, section, sourceRows) {
  const [status, setStatus] = useState('');
  const [registrationType, setRegistrationType] = useState('');
  const [search, setSearch] = useState('');
  const query = kind === 'registrations' ? search.trim() : '';
  const filtered = Boolean(status || registrationType || query);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!filtered || section !== kind) return;
    let active = true;
    const timer = setTimeout(
      () => {
        api(
          `/admin/${kind}?${new URLSearchParams({ ...(status ? { payment_status: status } : {}), ...(registrationType ? { registration_type: registrationType } : {}), ...(query ? { q: query } : {}) })}`,
        )
          .then((data) => {
            if (active)
              setResult({
                status,
                registrationType,
                query,
                sourceRows,
                rows: kind === 'awards' ? data.applications : data,
              });
          })
          .catch((error) => {
            if (active) setResult({ status, registrationType, query, sourceRows, error: error.message });
          });
      },
      query ? 250 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [kind, section, status, registrationType, query, sourceRows, filtered]);

  const current =
    result?.status === status &&
    result.registrationType === registrationType &&
    result.query === query &&
    result.sourceRows === sourceRows
      ? result
      : null;
  return {
    status,
    setStatus,
    search,
    setSearch,
    registrationType,
    setRegistrationType,
    rows: filtered ? current?.rows || [] : sourceRows,
    loading: Boolean(filtered && !current),
    error: current?.error,
  };
}

export default function PaymentStatusFilter({ kind, filter }) {
  return (
    <div className="admin-registration-filters">
      {kind === 'registrations' && (
        <label>
          Registration type
          <select
            value={filter.registrationType}
            onChange={(event) => filter.setRegistrationType(event.target.value)}
          >
            <option value="">All registrations</option>
            <option value="complimentary">Complimentary passes</option>
            <option value="pending_approval">Complimentary — awaiting approval</option>
            <option value="approved">Complimentary — approved</option>
            <option value="rejected">Complimentary — rejected</option>
          </select>
        </label>
      )}
      <label>
        Payment status{' '}
        <select value={filter.status} onChange={(event) => filter.setStatus(event.target.value)}>
          <option value="">All statuses</option>
          {[
            'paid',
            'payment_created',
            ...(kind === 'awards' ? ['payment_pending'] : []),
            'pending',
            'failed',
            'cancelled',
            'refunded',
          ].map((status) => (
            <option key={status} value={status}>
              {paymentStatusLabel(status)}
            </option>
          ))}
        </select>
      </label>
      {kind === 'registrations' && (
        <label className="admin-registration-search">
          Search registrations
          <input
            type="search"
            value={filter.search}
            onChange={(e) => filter.setSearch(e.target.value)}
            placeholder="Name, company, email, phone or pass ID"
            maxLength={120}
          />
        </label>
      )}
      {filter.loading && <p role="status">Loading matching records…</p>}
      {filter.error && <p role="alert">{filter.error}</p>}
      {(filter.status || filter.registrationType || filter.search?.trim()) &&
        !filter.loading &&
        !filter.error &&
        !filter.rows.length && <p>No records match your search and filters.</p>}
    </div>
  );
}
