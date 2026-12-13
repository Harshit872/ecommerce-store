import { describe, it, expect } from 'vitest';
import {
  checkoutAddressSchema,
  generateOrderNumber,
  signReceiptToken,
  verifyReceiptToken,
} from '@/lib/checkout';

describe('checkoutAddressSchema (Indian D2C validation)', () => {
  const validPayload = {
    email: 'Shopper@Example.com',
    shippingAddress: {
      name: 'Aarav Sharma',
      phone: '+91 9876543210',
      line1: '42 Indiranagar 100ft Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560038',
    },
  };

  it('accepts valid Indian mobile (+91 normalized) and 6-digit pincode', () => {
    const parsed = checkoutAddressSchema.safeParse(validPayload);
    expect(parsed.success).toBe(true);
    expect(parsed.data.shippingAddress.phone).toBe('9876543210');
  });

  it('rejects invalid Indian mobile numbers and non-6-digit pincodes', () => {
    const bad = checkoutAddressSchema.safeParse({
      email: 'bad-email',
      shippingAddress: {
        ...validPayload.shippingAddress,
        phone: '1234567890',
        pincode: '56003',
      },
    });

    expect(bad.success).toBe(false);
    const formatted = bad.error.format();
    expect(formatted.email?._errors?.length).toBeGreaterThan(0);
    expect(formatted.shippingAddress?.phone?._errors?.length).toBeGreaterThan(0);
    expect(formatted.shippingAddress?.pincode?._errors?.length).toBeGreaterThan(0);
  });
});

describe('generateOrderNumber & scoped receiptToken', () => {
  it('generates non-sequential ATL-YYYYMMDD-XXXXXX order numbers', () => {
    const fixedDate = new Date('2026-12-13T10:00:00Z');
    const a = generateOrderNumber(fixedDate);
    const b = generateOrderNumber(fixedDate);

    expect(a).toMatch(/^ATL-20261213-[0-9A-F]{6}$/);
    expect(b).toMatch(/^ATL-20261213-[0-9A-F]{6}$/);
    expect(a).not.toBe(b);
  });

  it('signs and verifies receipt tokens scoped to orderNumber and normalized email', () => {
    const token = signReceiptToken('ATL-20261213-A1B2C3', 'Buyer@Example.com');

    expect(
      verifyReceiptToken({
        orderNumber: 'ATL-20261213-A1B2C3',
        email: 'buyer@example.com',
        token,
      })
    ).toBe(true);

    expect(
      verifyReceiptToken({
        orderNumber: 'ATL-20261213-A1B2C3',
        email: 'attacker@example.com',
        token,
      })
    ).toBe(false);

    expect(
      verifyReceiptToken({
        orderNumber: 'ATL-20261213-OTHER1',
        email: 'buyer@example.com',
        token,
      })
    ).toBe(false);

    expect(
      verifyReceiptToken({
        orderNumber: 'ATL-20261213-A1B2C3',
        email: 'buyer@example.com',
        token: 'short',
      })
    ).toBe(false);
  });
});
