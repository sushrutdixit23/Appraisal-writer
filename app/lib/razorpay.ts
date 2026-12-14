// The parts of Razorpay's checkout script (https://checkout.razorpay.com/v1/checkout.js) that the resume pages use. The script puts a
// Razorpay constructor on window once it has loaded.

export type RazorpayPayment = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };

export type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  handler: (resp: RazorpayPayment) => void | Promise<void>;
  modal?: { ondismiss?: () => void };
  theme?: { color?: string };
};

type RazorpayCheckout = new (options: RazorpayOptions) => { open: () => void };

/** The checkout constructor, or undefined until the script has loaded. */
export function razorpay(): RazorpayCheckout | undefined {
  return (window as unknown as { Razorpay?: RazorpayCheckout }).Razorpay;
}
