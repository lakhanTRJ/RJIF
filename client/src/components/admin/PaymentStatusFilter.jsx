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
  const [result, setResult] = useState(null);

  useEffect(() => {
    if ((!status && !registrationType) || section !== kind) return;
    let active = true;
    api(
      `/admin/${kind}?${new URLSearchParams({ ...(status ? { payment_status: status } : {}), ...(registrationType ? { registration_type: registrationType } : {}) })}`,
    )
      .then((data) => {
        if (active)
          setResult({
            status,
            registrationType,
            sourceRows,
            rows: kind === 'awards' ? data.applications : data,
          });
      })
      .catch((error) => {
        if (active) setResult({ status, registrationType, sourceRows, error: error.message });
      });
    return () => {
      active = false;
    };
  }, [kind, section, status, registrationType, sourceRows]);

  const current =
    result?.status === status &&
    result.registrationType === registrationType &&
    result.sourceRows === sourceRows
      ? result
      : null;
  return {
    status,
    setStatus,
    registrationType,
    setRegistrationType,
    rows: status || registrationType ? current?.rows || [] : sourceRows,
    loading: Boolean((status || registrationType) && !current),
    error: current?.error,
  };
}

export default function PaymentStatusFilter({ kind, filter }) {
  return (
    <div>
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
      {filter.loading && <p role="status">Loading matching records…</p>}
      {filter.error && <p role="alert">{filter.error}</p>}
      {filter.status && !filter.loading && !filter.error && !filter.rows.length && (
        <p>No records match this payment status.</p>
      )}
    </div>
  );
}
