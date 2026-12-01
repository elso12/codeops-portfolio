export const AREAS = ['Bole', 'Kazanchis', 'Piassa', 'Megenagna'] as const;

export type Area = (typeof AREAS)[number];

export type OrderStatus =
  | 'PENDING'
  | 'PREPARING'
  | 'ON_THE_WAY'
  | 'DELIVERED'
  | 'CANCELLED';

export type Dish = {
  name: string;
  priceSantim: number;
};

export type Order = {
  readonly id: number;
  customer: string;
  area: Area;
  status: OrderStatus;
  dishes: Dish[];
  telebirrPhone?: string;
  totalSantim: number;
};

const FREE_DELIVERY_MIN_SANTIM = 50000;
const BOLE_DELIVERY_FEE_SANTIM = 4000;
const DEFAULT_DELIVERY_FEE_SANTIM = 6000;

const etbFormatter = new Intl.NumberFormat('en-ET', {
  style: 'currency',
  currency: 'ETB',
});

export function formatEtb(santim: number): string {
  return etbFormatter.format(santim / 100);
}

export function deliveryFee(order: Order): number {
  if (order.totalSantim >= FREE_DELIVERY_MIN_SANTIM) {
    return 0;
  }
  if (order.area === 'Bole') {
    return BOLE_DELIVERY_FEE_SANTIM;
  }
  return DEFAULT_DELIVERY_FEE_SANTIM;
}
