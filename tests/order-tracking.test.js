import { describe, it, expect, vi } from 'vitest';
import {
  FULFILLMENT_STEPS,
  maskGuestPhone,
  maskStreetLine1,
  canAccessOrder,
} from '@/lib/orderTracking';

describe('FULFILLMENT_STEPS', () => {
  it('defines the 4 canonical fulfillment stages in order', () => {
    expect(FULFILLMENT_STEPS).toEqual([
      'Placed',
      'Packed',
      'Shipped',
      'Delivered',
    ]);
  });
});

describe('guest PII masking helpers', () => {
  it('maskGuestPhone preserves only the last 4 digits', () => {
    expect(maskGuestPhone('9876543210')).toBe('******3210');
    expect(maskGuestPhone('+91 98765 43210')).toBe('********3210');
    expect(maskGuestPhone('1234')).toBe('****');
    expect(maskGuestPhone('')).toBe('****');
  });

  it('maskStreetLine1 partially masks street line without leaking full address', () => {
    expect(maskStreetLine1('42 Indiranagar 100ft Rd')).toBe('42 Indiranagar ***');
    expect(maskStreetLine1('Apartment')).toBe('Ap***');
    expect(maskStreetLine1('')).toBe('***');
  });
});

describe('canAccessOrder', () => {
  const sampleOrder = {
    orderNumber: 'ATL-20261214-A1B2C3',
    userId: 'user_owner_1',
    email: 'shopper@example.com',
  };

  it('grants owner access when session.user.id matches order.userId', () => {
    const res = canAccessOrder({
      order: sampleOrder,
      session: { user: { id: 'user_owner_1', role: 'customer' } },
      token: '',
      verifyTokenFn: vi.fn().mockReturnValue(false),
    });

    expect(res).toEqual({ allowed: true, accessMode: 'owner' });
  });

  it('grants admin access when session.user.role is admin and user does not own order', () => {
    const res = canAccessOrder({
      order: sampleOrder,
      session: { user: { id: 'admin_1', role: 'admin' } },
      token: '',
      verifyTokenFn: vi.fn().mockReturnValue(false),
    });

    expect(res).toEqual({ allowed: true, accessMode: 'admin' });
  });

  it('grants guest_token access when verifyTokenFn returns true', () => {
    const verifyTokenFn = vi.fn().mockReturnValue(true);
    const res = canAccessOrder({
      order: sampleOrder,
      session: null,
      token: 'valid_hmac_token',
      verifyTokenFn,
    });

    expect(verifyTokenFn).toHaveBeenCalledWith({
      orderNumber: sampleOrder.orderNumber,
      email: sampleOrder.email,
      token: 'valid_hmac_token',
    });
    expect(res).toEqual({ allowed: true, accessMode: 'guest_token' });
  });

  it('denies access when order is missing or neither session nor token authorizes', () => {
    expect(
      canAccessOrder({
        order: null,
        session: { user: { id: 'user_owner_1', role: 'admin' } },
        token: 'abc',
        verifyTokenFn: () => true,
      })
    ).toEqual({ allowed: false, accessMode: null });

    expect(
      canAccessOrder({
        order: sampleOrder,
        session: { user: { id: 'other_user', role: 'customer' } },
        token: 'wrong_token',
        verifyTokenFn: () => false,
      })
    ).toEqual({ allowed: false, accessMode: null });
  });
});
