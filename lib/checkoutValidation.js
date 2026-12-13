import { z } from 'zod';

export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

/**
 * Normalize Indian mobile input by stripping spaces, dashes, and leading +91 / 0.
 */
export function normalizeIndianPhone(value) {
  const digits = String(value || '').replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91') && digits.length === 13) {
    return digits.slice(3);
  }
  if (digits.startsWith('91') && digits.length === 12) {
    return digits.slice(2);
  }
  if (digits.startsWith('0') && digits.length === 11) {
    return digits.slice(1);
  }
  return digits;
}

export const checkoutAddressSchema = z.object({
  email: z.email({ error: 'Enter a valid email address' }),
  shippingAddress: z.object({
    name: z
      .string({ error: 'Full name is required' })
      .trim()
      .min(2, { error: 'Enter your full name (min 2 characters)' }),
    phone: z
      .string({ error: 'Mobile number is required' })
      .transform(normalizeIndianPhone)
      .refine((val) => /^[6-9]\d{9}$/.test(val), {
        error: 'Enter a valid 10-digit Indian mobile number',
      }),
    line1: z
      .string({ error: 'Street address is required' })
      .trim()
      .min(5, { error: 'Enter house/flat number, building, and street' }),
    city: z
      .string({ error: 'City is required' })
      .trim()
      .min(2, { error: 'Enter a valid city name' }),
    state: z
      .string({ error: 'State is required' })
      .trim()
      .min(2, { error: 'Select your state or union territory' }),
    pincode: z
      .string({ error: 'Pincode is required' })
      .trim()
      .regex(/^\d{6}$/, { error: 'Enter a valid 6-digit Indian pincode' }),
  }),
});
