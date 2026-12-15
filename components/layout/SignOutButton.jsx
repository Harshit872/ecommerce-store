'use client';

import { useState } from 'react';
import { signOut } from 'next-auth/react';

export default function SignOutButton() {
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut({ callbackUrl: '/' });
    } catch {
      setSigningOut(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={signingOut}
      className="text-slate-500 transition-colors hover:text-slate-900 disabled:opacity-50"
    >
      {signingOut ? 'Signing out...' : 'Sign Out'}
    </button>
  );
}
