import "server-only";
import Stripe from "stripe";
import { requireEnv } from "@/lib/env";

let stripeClient = null;

/**
 * Stripe client (default payments adapter).
 * If you switch to Razorpay, swap or extend this adapter behind src/features/billing.
 */
export function getStripe() {
  if (!stripeClient) {
    stripeClient = new Stripe(requireEnv("STRIPE_SECRET_KEY"));
  }
  return stripeClient;
}
