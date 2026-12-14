import Link from "next/link";
import { User as UserIcon, Search } from "lucide-react";
import { auth, signOut } from "@/auth";
import CartButton from "@/components/layout/CartButton";

export default async function Navbar() {
    const session = await auth();
    const user = session?.user;

    return (
        <header className="sticky top-0 z-40 w-full border-b border-slate-200 bg-white/95 backdrop-blur">
            {/* Announcement Bar */}
            <div className="bg-slate-900 px-4 py-2 text-center text-xs font-medium tracking-wide text-white">
                Free shipping on orders ₹999+ · Use code <span className="font-bold underline">FIRST20</span> for 20% off
            </div>

            {/* Main Navbar */}
            <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
                {/* Brand / Logo */}
                <div className="flex items-center gap-8">
                    <Link href="/" className="text-xl font-bold tracking-widest text-slate-900">
                        ATELIER
                    </Link>
                    <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
                        <Link href="/products" className="hover:text-slate-900 transition-colors">
                            Shop All
                        </Link>
                        <Link href="/products?category=Shirts" className="hover:text-slate-900 transition-colors">
                            Shirts
                        </Link>
                        <Link href="/products?category=T-Shirts" className="hover:text-slate-900 transition-colors">
                            T-Shirts
                        </Link>
                        <Link href="/products?category=Trousers" className="hover:text-slate-900 transition-colors">
                            Trousers
                        </Link>
                        <Link href="/products?category=Outerwear" className="hover:text-slate-900 transition-colors">
                            Outerwear
                        </Link>
                        <Link href="/products?category=Dresses" className="hover:text-slate-900 transition-colors">
                            Dresses
                        </Link>
                    </nav>
                </div>

                {/* Search & Actions */}
                <div className="flex items-center gap-4">
                    <form action="/products" method="GET" className="hidden sm:flex items-center relative">
                        <Search className="absolute left-3 h-4 w-4 text-slate-400" />
                        <input
                            type="text"
                            name="q"
                            placeholder="Search apparel..."
                            className="w-48 lg:w-64 rounded-full border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-4 text-xs text-slate-900 placeholder-slate-400 focus:border-slate-900 focus:outline-none"
                        />
                    </form>

                    {/* User Auth Menu */}
                    {user ? (
                        <div className="flex items-center gap-3 text-xs font-medium text-slate-700">
                            <span className="hidden lg:inline">Hi, {user.name || user.email}</span>
                            <Link
                                href="/orders"
                                className="hover:text-slate-900 transition-colors"
                            >
                                Orders
                            </Link>
                            {user.role === "admin" && (
                                <Link
                                    href="/admin"
                                    className="rounded bg-slate-100 px-2.5 py-1 font-semibold text-slate-900 hover:bg-slate-200 transition-colors"
                                >
                                    Admin
                                </Link>
                            )}
                            <form
                                action={async () => {
                                    "use server";
                                    await signOut({ redirectTo: "/" });
                                }}
                            >
                                <button type="submit" className="text-slate-500 hover:text-slate-900">
                                    Sign Out
                                </button>
                            </form>
                        </div>
                    ) : (
                        <div className="flex items-center gap-3">
                            <Link
                                href="/orders"
                                className="text-xs font-medium text-slate-700 hover:text-slate-900 transition-colors"
                            >
                                Track Order
                            </Link>
                            <Link
                                href="/login"
                                className="flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 transition-colors"
                            >
                                <UserIcon className="h-4 w-4" />
                                <span>Sign In</span>
                            </Link>
                        </div>
                    )}

                    {/* Cart Drawer Trigger */}
                    <CartButton />
                </div>
            </div>
        </header>
    );
}
