import { env } from "../config/env";

export function sslcommerzConfigured(): boolean {
  return Boolean(env.sslcommerz.storeId && env.sslcommerz.storePassword);
}

function sessionUrl(): string {
  return env.sslcommerz.isSandbox
    ? "https://sandbox.sslcommerz.com/gwprocess/v4/api.php"
    : "https://securepay.sslcommerz.com/gwprocess/v4/api.php";
}

function validationUrl(): string {
  return env.sslcommerz.isSandbox
    ? "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php"
    : "https://securepay.sslcommerz.com/validator/api/validationserverAPI.php";
}

export interface InitPaymentParams {
  tranId: string;
  amount: number;
  bookingCode: string;
  packageTitle: string;
  customer: { name: string; email: string; phone?: string; address?: string };
}

/** Create an SSLCommerz session; returns the gateway redirect URL. */
export async function initSslcommerzSession(p: InitPaymentParams): Promise<string> {
  const body = new URLSearchParams({
    store_id: env.sslcommerz.storeId,
    store_passwd: env.sslcommerz.storePassword,
    total_amount: p.amount.toFixed(2),
    currency: "BDT",
    tran_id: p.tranId,
    success_url: `${env.serverUrl}/api/payments/sslcommerz/success`,
    fail_url: `${env.serverUrl}/api/payments/sslcommerz/fail`,
    cancel_url: `${env.serverUrl}/api/payments/sslcommerz/cancel`,
    ipn_url: `${env.serverUrl}/api/payments/sslcommerz/ipn`,
    shipping_method: "NO",
    product_name: p.packageTitle.slice(0, 100),
    product_category: "Catering Service",
    product_profile: "general",
    cus_name: p.customer.name,
    cus_email: p.customer.email,
    cus_add1: p.customer.address || "Dhaka",
    cus_city: "Dhaka",
    cus_country: "Bangladesh",
    cus_phone: p.customer.phone || "01700000000",
    value_a: p.bookingCode,
  });

  const res = await fetch(sessionUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = (await res.json().catch(() => ({}))) as {
    status?: string;
    GatewayPageURL?: string;
    failedreason?: string;
  };
  if (data.status !== "SUCCESS" || !data.GatewayPageURL) {
    throw new Error(data.failedreason || "SSLCommerz session creation failed");
  }
  return data.GatewayPageURL;
}

export interface ValidationResult {
  status?: string;
  tran_id?: string;
  val_id?: string;
  amount?: string;
  currency?: string;
  card_type?: string;
  [key: string]: unknown;
}

/** Server-to-server validation of a completed transaction by val_id. */
export async function validateSslcommerzTransaction(
  valId: string
): Promise<ValidationResult> {
  const qs = new URLSearchParams({
    val_id: valId,
    store_id: env.sslcommerz.storeId,
    store_passwd: env.sslcommerz.storePassword,
    format: "json",
  });
  const res = await fetch(`${validationUrl()}?${qs.toString()}`);
  return (await res.json().catch(() => ({}))) as ValidationResult;
}
