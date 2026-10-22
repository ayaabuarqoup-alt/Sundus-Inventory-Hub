export interface OnlineSalesTotals {
  salesOrders: number;
  units: number;
  knownRevenueCents: number;
  unpricedLines: number;
}
export interface OnlineSalesReport {
  from: string;
  to: string;
  timezone: string;
  team: string;
  summary: OnlineSalesTotals & { orders: number; revenueCents: number | null };
  statuses: { status: string; orders: number }[];
  daily: (OnlineSalesTotals & { date: string })[];
  employees: (OnlineSalesTotals & { id: string; name: string })[];
  sales: {
    id: string; orderId: string; employeeId: string; employeeName: string;
    productName: string; branchName: string; quantity: number;
    revenueCents: number | null; date: string;
  }[];
  limitations: string[];
}
