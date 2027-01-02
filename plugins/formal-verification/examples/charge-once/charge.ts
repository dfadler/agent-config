/** Example code for the formal-verification skill: take payment for an order once. */
export interface Db {
  /** INSERT ... ON CONFLICT DO NOTHING: true only for the one caller that inserted the row. */
  claim(orderId: string): Promise<boolean>;
}
export interface Gateway {
  charge(orderId: string): Promise<void>;
}

export async function chargeOnce(orderId: string, db: Db, gateway: Gateway): Promise<void> {
  if (!(await db.claim(orderId))) return;
  await gateway.charge(orderId);
}
