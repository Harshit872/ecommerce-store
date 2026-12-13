import CheckoutClient from '@/components/checkout/CheckoutClient';

export const metadata = {
  title: 'Checkout — ATELIER',
  description:
    'Complete your ATELIER apparel order with 10-minute stock reservation, server-verified INR pricing, Razorpay, or Cash on Delivery.',
};

export default function CheckoutPage() {
  return <CheckoutClient />;
}
