import { readFileSync } from "node:fs";

const ORDERS_FILE = new URL("../../data/orders.json", import.meta.url);

export interface Order {
  order_id: string;
  status: string;
  [key: string]: unknown;
}

export function loadOrders(): Order[] {
  return JSON.parse(readFileSync(ORDERS_FILE, "utf8")) as Order[];
}

export function lookupOrder(orderId: string, orders: Order[] = loadOrders()): string {
  const wanted = orderId.trim().toUpperCase();
  const order = orders.find((o) => o.order_id.toUpperCase() === wanted);
  return order ? JSON.stringify(order, null, 2) : "ORDER_NOT_FOUND";
}
