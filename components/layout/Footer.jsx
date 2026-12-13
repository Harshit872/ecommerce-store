"use client";
import Link from "next/link";
import { ShieldCheck, Truck, RotateCcw, Lock } from "lucide-react";

export default function Footer() {
    return (
        <footer className="border-t border-slate-200 bg-white text-slate-600">
            {/* Trust Badges Bar */}
            <div className="border-b border-slate-100 bg-slate-50 py-8">
                <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="flex items-center gap-4">
                        <div className="rounded-full bg-white p-3 shadow-sm border border-slate-200 text-slate-900">
                            <Truck className="h-6 w-6" />
                        </div>
                        <div>
                            <h4 className="text-sm font-semibold text-slate-900">Free Shipping</h4>
                            <p className="text-xs text-slate-500">On all prepaid orders above ₹999</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-4">
                        <div className="rounded-full bg-white p-3 shadow-sm border border-slate-200 text-slate-900">
                            <RotateCcw className="h-6 w-6" />
                        </div>
                        <div>
                            <h4 className="text-sm font-semibold text-slate-900">7-Day Returns</h4>
                            <p className="text-xs text-slate-500">Hassle-free size exchanges & returns</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-4">
                        <div className="rounded-full bg-white p-3 shadow-sm border border-slate-200 text-slate-900">
                            <Lock className="h-6 w-6" />
                        </div>
                        <div>
                            <h4 className="text-sm font-semibold text-slate-900">Secure Checkout</h4>
                            <p className="text-xs text-slate-500">Razorpay & Cash on Delivery</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-4">
                        <div className="rounded-full bg-white p-3 shadow-sm border border-slate-200 text-slate-900">
                            <ShieldCheck className="h-6 w-6" />
                        </div>
                        <div>
                            <h4 className="text-sm font-semibold text-slate-900">100% Authentic</h4>
                            <p className="text-xs text-slate-500">Premium craftsmanship & materials</p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Main Footer Links */}
            <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 grid grid-cols-2 gap-8 md:grid-cols-4">
                <div>
                    <h3 className="text-xs font-bold uppercase tracking-widest text-slate-900">Shop Apparel</h3>
                    <ul className="mt-4 space-y-2.5 text-xs">
                        <li>
                            <Link href="/products?category=Shirts" className="hover:text-slate-900 transition-colors">
                                Shirts
                            </Link>
                        </li>
                        <li>
                            <Link href="/products?category=T-Shirts" className="hover:text-slate-900 transition-colors">
                                T-Shirts
                            </Link>
                        </li>
                        <li>
                            <Link href="/products?category=Trousers" className="hover:text-slate-900 transition-colors">
                                Trousers
                            </Link>
                        </li>
                        <li>
                            <Link href="/products?category=Outerwear" className="hover:text-slate-900 transition-colors">
                                Outerwear
                            </Link>
                        </li>
                        <li>
                            <Link href="/products?category=Dresses" className="hover:text-slate-900 transition-colors">
                                Dresses
                            </Link>
                        </li>
                    </ul>
                </div>

                <div>
                    <h3 className="text-xs font-bold uppercase tracking-widest text-slate-900">Customer Care</h3>
                    <ul className="mt-4 space-y-2.5 text-xs">
                        <li>
                            <Link href="/orders" className="hover:text-slate-900 transition-colors">
                                Track Order
                            </Link>
                        </li>
                        <li>
                            <span className="cursor-pointer hover:text-slate-900">Shipping & Delivery</span>
                        </li>
                        <li>
                            <span className="cursor-pointer hover:text-slate-900">Returns & Exchanges</span>
                        </li>
                        <li>
                            <span className="cursor-pointer hover:text-slate-900">Size Guide</span>
                        </li>
                    </ul>
                </div>

                <div>
                    <h3 className="text-xs font-bold uppercase tracking-widest text-slate-900">About ATELIER</h3>
                    <ul className="mt-4 space-y-2.5 text-xs">
                        <li>
                            <span className="cursor-pointer hover:text-slate-900">Our Story</span>
                        </li>
                        <li>
                            <span className="cursor-pointer hover:text-slate-900">Sustainability</span>
                        </li>
                        <li>
                            <span className="cursor-pointer hover:text-slate-900">Press & Media</span>
                        </li>
                    </ul>
                </div>

                <div>
                    <h3 className="text-xs font-bold uppercase tracking-widest text-slate-900">Newsletter</h3>
                    <p className="mt-4 text-xs text-slate-500">Subscribe to receive updates on new arrivals, exclusive discounts, and style guides.</p>
                    <form onSubmit={(e) => e.preventDefault()} className="mt-4 flex gap-2">
                        <input
                            type="email"
                            placeholder="Enter your email"
                            className="w-full rounded border border-slate-300 px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:border-slate-900 focus:outline-none"
                        />
                        <button type="submit" className="rounded bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors">
                            Join
                        </button>
                    </form>
                </div>
            </div>

            <div className="border-t border-slate-100 py-6 text-center text-xs text-slate-400">
                &copy; {new Date().getFullYear()} ATELIER Apparel Store. All rights reserved. Server-authoritative pricing & live inventory enabled.
            </div>
        </footer>
    );
}
