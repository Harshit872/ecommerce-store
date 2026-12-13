export default function ProductDetailLoading() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 h-4 w-56 animate-pulse rounded bg-slate-200" />
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-14">
        <div className="aspect-[3/4] animate-pulse rounded-2xl bg-slate-200 lg:col-span-6" />
        <div className="space-y-5 lg:col-span-6">
          <div className="h-4 w-24 animate-pulse rounded bg-slate-200" />
          <div className="h-9 w-3/4 animate-pulse rounded bg-slate-200" />
          <div className="h-16 w-full animate-pulse rounded bg-slate-200" />
          <div className="h-8 w-36 animate-pulse rounded bg-slate-200" />
          <div className="h-12 w-full animate-pulse rounded-lg bg-slate-200" />
          <div className="h-12 w-full animate-pulse rounded-lg bg-slate-200" />
        </div>
      </div>
    </main>
  );
}
