const STATUS_STYLES: Record<string, string> = {
  // Orders
  'Awaiting payment': 'bg-amber-50 text-amber-700 ring-amber-200/80',
  'Ready for dispatch': 'bg-sky-50 text-sky-700 ring-sky-200/80',
  Dispatched: 'bg-blue-50 text-blue-700 ring-blue-200/80',
  Delivered: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80',
  Cancelled: 'bg-rose-50 text-rose-700 ring-rose-200/80',
  // Payments & Refunds
  Paid: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80',
  Pending: 'bg-amber-50 text-amber-700 ring-amber-200/80',
  'COD Pending': 'bg-amber-50 text-amber-700 ring-amber-200/80',
  Refunded: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80',
  // Returns
  Submitted: 'bg-amber-50 text-amber-700 ring-amber-200/80',
  Approved: 'bg-blue-50 text-blue-700 ring-blue-200/80',
  Rejected: 'bg-rose-50 text-rose-700 ring-rose-200/80',
  Inspected: 'bg-indigo-50 text-indigo-700 ring-indigo-200/80',
  // Catalogue & Stock & Accounts
  Active: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80',
  Healthy: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80',
  'Low stock': 'bg-amber-50 text-amber-700 ring-amber-200/80',
  Deactivated: 'bg-rose-50 text-rose-700 ring-rose-200/80',
  Disabled: 'bg-rose-50 text-rose-700 ring-rose-200/80',
  Administrator: 'bg-neutral-900 text-white ring-neutral-900',
  Customer: 'bg-neutral-100 text-neutral-700 ring-neutral-200',
  // Stock movements
  Receipt: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80',
  Adjustment: 'bg-amber-50 text-amber-700 ring-amber-200/80',
  Dispatch: 'bg-blue-50 text-blue-700 ring-blue-200/80',
  Return: 'bg-indigo-50 text-indigo-700 ring-indigo-200/80',
  Sent: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80',
  Failed: 'bg-rose-50 text-rose-700 ring-rose-200/80',
};

export function StatusBadge({ label, className = '' }: { label: string; className?: string }) {
  const tone = STATUS_STYLES[label] || 'bg-neutral-100 text-neutral-700 ring-neutral-200';
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ${tone} ${className}`}
    >
      {label}
    </span>
  );
}
