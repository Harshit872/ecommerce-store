import { describe, it, expect, vi } from 'vitest';
import {
  FULFILLMENT_STEPS,
  ALLOWED_NEXT_STATUS,
  advanceOrderStatus,
  cancelAdminOrder,
} from '@/lib/adminOrders';

describe('Admin order fulfillment state machine (lib/adminOrders.js)', () => {
  it('exports canonical fulfillment steps and single-step transition map', () => {
    expect(FULFILLMENT_STEPS).toEqual([
      'Placed',
      'Packed',
      'Shipped',
      'Delivered',
    ]);
    expect(ALLOWED_NEXT_STATUS).toEqual({
      Placed: 'Packed',
      Packed: 'Shipped',
      Shipped: 'Delivered',
    });
  });

  it('transitions Placed -> Packed -> Shipped -> Delivered and rejects skipped/backward/cancelled transitions with 400', async () => {
    const validTransitions = [
      ['Placed', 'Packed'],
      ['Packed', 'Shipped'],
      ['Shipped', 'Delivered'],
    ];

    for (const [fromStatus, toStatus] of validTransitions) {
      const findOneAndUpdate = vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: 'ord_1',
          orderNumber: 'ATL-20261214-000001',
          fulfillmentStatus: toStatus,
          paymentMethod: 'razorpay',
          paymentStatus: 'paid',
        }),
      });

      const OrderModel = {
        findById: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue({
            _id: 'ord_1',
            orderNumber: 'ATL-20261214-000001',
            fulfillmentStatus: fromStatus,
            paymentMethod: 'razorpay',
            paymentStatus: 'paid',
          }),
        }),
        findOneAndUpdate,
      };

      const res = await advanceOrderStatus({
        orderId: 'ord_1',
        targetStatus: toStatus,
        deps: { connectFn: vi.fn(), OrderModel },
      });

      expect(res.ok).toBe(true);
      expect(res.statusCode).toBe(200);
      expect(res.order.fulfillmentStatus).toBe(toStatus);
      expect(findOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: 'ord_1',
          fulfillmentStatus: fromStatus,
          paymentStatus: 'paid',
        },
        { $set: { fulfillmentStatus: toStatus } },
        { new: true }
      );
    }

    for (const unpaidStatus of ['pending', 'failed']) {
      const findOneAndUpdate = vi.fn();
      const res = await advanceOrderStatus({
        orderId: 'ord_unpaid_rzp',
        targetStatus: 'Packed',
        deps: {
          connectFn: vi.fn(),
          OrderModel: {
            findById: vi.fn().mockReturnValue({
              lean: vi.fn().mockResolvedValue({
                _id: 'ord_unpaid_rzp',
                fulfillmentStatus: 'Placed',
                paymentMethod: 'razorpay',
                paymentStatus: unpaidStatus,
                stockCommitted: false,
              }),
            }),
            findOneAndUpdate,
          },
        },
      });

      expect(res.ok).toBe(false);
      expect(res.statusCode).toBe(400);
      expect(findOneAndUpdate).not.toHaveBeenCalled();
    }

    const invalidTransitions = [
      ['Placed', 'Shipped'],
      ['Placed', 'Delivered'],
      ['Shipped', 'Packed'],
      ['Delivered', 'Shipped'],
      ['Cancelled', 'Packed'],
      ['Cancelled', 'Delivered'],
    ];

    for (const [fromStatus, toStatus] of invalidTransitions) {
      const findOneAndUpdate = vi.fn();
      const OrderModel = {
        findById: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue({
            _id: 'ord_bad',
            fulfillmentStatus: fromStatus,
            paymentMethod: 'razorpay',
            paymentStatus: 'paid',
          }),
        }),
        findOneAndUpdate,
      };

      const res = await advanceOrderStatus({
        orderId: 'ord_bad',
        targetStatus: toStatus,
        deps: { connectFn: vi.fn(), OrderModel },
      });

      expect(res.ok).toBe(false);
      expect(res.statusCode).toBe(400);
      expect(findOneAndUpdate).not.toHaveBeenCalled();
    }
  });

  it('marks pending COD order as paid when advancing to Delivered, while leaving Razorpay paymentStatus intact', async () => {
    const codUpdate = vi.fn().mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: 'ord_cod',
        fulfillmentStatus: 'Delivered',
        paymentMethod: 'cod',
        paymentStatus: 'paid',
      }),
    });

    const codRes = await advanceOrderStatus({
      orderId: 'ord_cod',
      targetStatus: 'Delivered',
      deps: {
        connectFn: vi.fn(),
        OrderModel: {
          findById: vi.fn().mockReturnValue({
            lean: vi.fn().mockResolvedValue({
              _id: 'ord_cod',
              fulfillmentStatus: 'Shipped',
              paymentMethod: 'cod',
              paymentStatus: 'pending',
            }),
          }),
          findOneAndUpdate: codUpdate,
        },
      },
    });

    expect(codRes.ok).toBe(true);
    expect(codUpdate).toHaveBeenCalledWith(
      {
        _id: 'ord_cod',
        fulfillmentStatus: 'Shipped',
        paymentStatus: 'pending',
      },
      { $set: { fulfillmentStatus: 'Delivered', paymentStatus: 'paid' } },
      { new: true }
    );
    expect(codRes.order.paymentStatus).toBe('paid');

    const rzpUpdate = vi.fn().mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: 'ord_rzp',
        fulfillmentStatus: 'Delivered',
        paymentMethod: 'razorpay',
        paymentStatus: 'paid',
      }),
    });

    const rzpRes = await advanceOrderStatus({
      orderId: 'ord_rzp',
      targetStatus: 'Delivered',
      deps: {
        connectFn: vi.fn(),
        OrderModel: {
          findById: vi.fn().mockReturnValue({
            lean: vi.fn().mockResolvedValue({
              _id: 'ord_rzp',
              fulfillmentStatus: 'Shipped',
              paymentMethod: 'razorpay',
              paymentStatus: 'paid',
            }),
          }),
          findOneAndUpdate: rzpUpdate,
        },
      },
    });

    expect(rzpRes.ok).toBe(true);
    expect(rzpUpdate).toHaveBeenCalledWith(
      {
        _id: 'ord_rzp',
        fulfillmentStatus: 'Shipped',
        paymentStatus: 'paid',
      },
      { $set: { fulfillmentStatus: 'Delivered' } },
      { new: true }
    );
  });

  it('cancels Placed and Packed orders with atomic stock restoration when stockCommitted is true, and blocks Shipped/Delivered with 400', async () => {
    for (const status of ['Placed', 'Packed']) {
      const productUpdateOne = vi.fn().mockResolvedValue({ modifiedCount: 1 });
      const orderClaim = {
        _id: 'ord_cancel_1',
        orderNumber: 'ATL-20261214-CAN1',
        fulfillmentStatus: 'Cancelled',
        paymentMethod: 'cod',
        paymentStatus: 'pending',
        stockCommitted: true,
        items: [
          { productId: 'prod_1', sku: 'ATL-SHIRT-M-BLK', quantity: 2 },
          { productId: 'prod_2', sku: 'ATL-PANT-32-NVY', quantity: 1 },
        ],
      };

      const findOneAndUpdate = vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue(orderClaim),
      });

      const res = await cancelAdminOrder({
        orderId: 'ord_cancel_1',
        reason: 'Customer requested cancellation',
        deps: {
          connectFn: vi.fn(),
          OrderModel: {
            findById: vi.fn().mockReturnValue({
              lean: vi.fn().mockResolvedValue({
                _id: 'ord_cancel_1',
                fulfillmentStatus: status,
                paymentMethod: 'cod',
                paymentStatus: 'pending',
                stockCommitted: true,
              }),
            }),
            findOneAndUpdate,
          },
          ProductModel: { updateOne: productUpdateOne },
        },
      });

      expect(res.ok).toBe(true);
      expect(res.statusCode).toBe(200);
      expect(res.order.fulfillmentStatus).toBe('Cancelled');
      expect(findOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: 'ord_cancel_1',
          fulfillmentStatus: { $in: ['Placed', 'Packed'] },
        },
        { $set: { fulfillmentStatus: 'Cancelled' } },
        { new: true }
      );
      expect(productUpdateOne).toHaveBeenCalledTimes(2);
      expect(productUpdateOne).toHaveBeenNthCalledWith(
        1,
        { _id: 'prod_1', 'variants.sku': 'ATL-SHIRT-M-BLK' },
        { $inc: { 'variants.$[elem].stock': 2 } },
        { arrayFilters: [{ 'elem.sku': 'ATL-SHIRT-M-BLK' }] }
      );
      expect(productUpdateOne).toHaveBeenNthCalledWith(
        2,
        { _id: 'prod_2', 'variants.sku': 'ATL-PANT-32-NVY' },
        { $inc: { 'variants.$[elem].stock': 1 } },
        { arrayFilters: [{ 'elem.sku': 'ATL-PANT-32-NVY' }] }
      );
    }

    for (const blockedStatus of ['Shipped', 'Delivered']) {
      const productUpdateOne = vi.fn();
      const findOneAndUpdate = vi.fn();

      const res = await cancelAdminOrder({
        orderId: 'ord_blocked',
        deps: {
          connectFn: vi.fn(),
          OrderModel: {
            findById: vi.fn().mockReturnValue({
              lean: vi.fn().mockResolvedValue({
                _id: 'ord_blocked',
                fulfillmentStatus: blockedStatus,
                paymentMethod: 'cod',
                paymentStatus: 'pending',
                stockCommitted: true,
              }),
            }),
            findOneAndUpdate,
          },
          ProductModel: { updateOne: productUpdateOne },
        },
      });

      expect(res.ok).toBe(false);
      expect(res.statusCode).toBe(400);
      expect(findOneAndUpdate).not.toHaveBeenCalled();
      expect(productUpdateOne).not.toHaveBeenCalled();
    }
  });

  it('guards against concurrent double-cancel so variant stock is never restored twice', async () => {
    let alreadyCancelled = false;
    const productUpdateOne = vi.fn().mockResolvedValue({ modifiedCount: 1 });

    const OrderModel = {
      findById: vi.fn().mockImplementation(() => ({
        lean: vi.fn().mockResolvedValue({
          _id: 'ord_race',
          orderNumber: 'ATL-20261214-RACE1',
          fulfillmentStatus: 'Placed',
          paymentMethod: 'cod',
          paymentStatus: 'pending',
          stockCommitted: true,
          items: [{ productId: 'prod_1', sku: 'ATL-TEE-L-WHT', quantity: 3 }],
        }),
      })),
      findOneAndUpdate: vi.fn().mockImplementation(() => ({
        lean: vi.fn().mockImplementation(async () => {
          if (alreadyCancelled) return null;
          alreadyCancelled = true;
          return {
            _id: 'ord_race',
            orderNumber: 'ATL-20261214-RACE1',
            fulfillmentStatus: 'Cancelled',
            paymentMethod: 'cod',
            paymentStatus: 'pending',
            stockCommitted: true,
            items: [
              { productId: 'prod_1', sku: 'ATL-TEE-L-WHT', quantity: 3 },
            ],
          };
        }),
      })),
    };

    const [first, second] = await Promise.all([
      cancelAdminOrder({
        orderId: 'ord_race',
        deps: {
          connectFn: vi.fn(),
          OrderModel,
          ProductModel: { updateOne: productUpdateOne },
        },
      }),
      cancelAdminOrder({
        orderId: 'ord_race',
        deps: {
          connectFn: vi.fn(),
          OrderModel,
          ProductModel: { updateOne: productUpdateOne },
        },
      }),
    ]);

    const statuses = [first.statusCode, second.statusCode].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
    expect(productUpdateOne).toHaveBeenCalledTimes(1);
  });

  it('triggers Razorpay refund and marks paymentStatus refunded when cancelling a paid Razorpay order', async () => {
    const refundMock = vi.fn().mockResolvedValue({ id: 'rfnd_admin_1' });
    const productUpdateOne = vi.fn().mockResolvedValue({ modifiedCount: 1 });
    const findByIdAndUpdate = vi.fn().mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: 'ord_rzp_paid',
        orderNumber: 'ATL-20261214-RZP1',
        fulfillmentStatus: 'Cancelled',
        paymentMethod: 'razorpay',
        paymentStatus: 'refunded',
        razorpayPaymentId: 'pay_live_999',
        stockCommitted: true,
        items: [{ productId: 'prod_1', sku: 'ATL-JKT-M-BLK', quantity: 1 }],
      }),
    });

    const OrderModel = {
      findById: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: 'ord_rzp_paid',
          orderNumber: 'ATL-20261214-RZP1',
          fulfillmentStatus: 'Packed',
          paymentMethod: 'razorpay',
          paymentStatus: 'paid',
          razorpayPaymentId: 'pay_live_999',
          stockCommitted: true,
          items: [{ productId: 'prod_1', sku: 'ATL-JKT-M-BLK', quantity: 1 }],
        }),
      }),
      findOneAndUpdate: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: 'ord_rzp_paid',
          orderNumber: 'ATL-20261214-RZP1',
          fulfillmentStatus: 'Cancelled',
          paymentMethod: 'razorpay',
          paymentStatus: 'paid',
          razorpayPaymentId: 'pay_live_999',
          stockCommitted: true,
          items: [{ productId: 'prod_1', sku: 'ATL-JKT-M-BLK', quantity: 1 }],
        }),
      }),
      findByIdAndUpdate,
    };

    const res = await cancelAdminOrder({
      orderId: 'ord_rzp_paid',
      reason: 'Out of dispatch slot',
      deps: {
        connectFn: vi.fn(),
        OrderModel,
        ProductModel: { updateOne: productUpdateOne },
        getRazorpayFn: () => ({ payments: { refund: refundMock } }),
      },
    });

    expect(res.ok).toBe(true);
    expect(res.statusCode).toBe(200);
    expect(refundMock).toHaveBeenCalledWith('pay_live_999', {
      speed: 'normal',
      notes: {
        orderNumber: 'ATL-20261214-RZP1',
        reason: 'Out of dispatch slot',
      },
    });
    expect(findByIdAndUpdate).toHaveBeenCalledWith(
      'ord_rzp_paid',
      { $set: { paymentStatus: 'refunded' } },
      { new: true }
    );
    expect(res.order.paymentStatus).toBe('refunded');
    expect(productUpdateOne).toHaveBeenCalledTimes(1);
  });

  it('immediately deletes InventoryLock and marks unpaid pending Razorpay order paymentStatus=failed on cancel without restoring product stock', async () => {
    const refundMock = vi.fn();
    const productUpdateOne = vi.fn();
    const lockDeleteMany = vi.fn().mockResolvedValue({ deletedCount: 2 });
    const findByIdAndUpdate = vi.fn().mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: 'ord_rzp_unpaid',
        orderNumber: 'ATL-20261215-RZP2',
        fulfillmentStatus: 'Cancelled',
        paymentMethod: 'razorpay',
        paymentStatus: 'failed',
        checkoutSessionId: 'sess_unpaid_123',
        stockCommitted: false,
        items: [{ productId: 'prod_1', sku: 'ATL-JKT-M-BLK', quantity: 1 }],
      }),
    });

    const OrderModel = {
      findById: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: 'ord_rzp_unpaid',
          orderNumber: 'ATL-20261215-RZP2',
          fulfillmentStatus: 'Placed',
          paymentMethod: 'razorpay',
          paymentStatus: 'pending',
          checkoutSessionId: 'sess_unpaid_123',
          stockCommitted: false,
          items: [{ productId: 'prod_1', sku: 'ATL-JKT-M-BLK', quantity: 1 }],
        }),
      }),
      findOneAndUpdate: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: 'ord_rzp_unpaid',
          orderNumber: 'ATL-20261215-RZP2',
          fulfillmentStatus: 'Cancelled',
          paymentMethod: 'razorpay',
          paymentStatus: 'pending',
          checkoutSessionId: 'sess_unpaid_123',
          stockCommitted: false,
          items: [{ productId: 'prod_1', sku: 'ATL-JKT-M-BLK', quantity: 1 }],
        }),
      }),
      findByIdAndUpdate,
    };

    const res = await cancelAdminOrder({
      orderId: 'ord_rzp_unpaid',
      reason: 'Fraud check cancelled before capture',
      deps: {
        connectFn: vi.fn(),
        OrderModel,
        ProductModel: { updateOne: productUpdateOne },
        InventoryLockModel: { deleteMany: lockDeleteMany },
        getRazorpayFn: () => ({ payments: { refund: refundMock } }),
      },
    });

    expect(res.ok).toBe(true);
    expect(res.statusCode).toBe(200);
    expect(lockDeleteMany).toHaveBeenCalledWith({
      sessionId: 'sess_unpaid_123',
    });
    expect(findByIdAndUpdate).toHaveBeenCalledWith(
      'ord_rzp_unpaid',
      { $set: { paymentStatus: 'failed' } },
      { new: true }
    );
    expect(res.order.paymentStatus).toBe('failed');
    expect(productUpdateOne).not.toHaveBeenCalled();
    expect(refundMock).not.toHaveBeenCalled();
  });
});
