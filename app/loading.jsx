export default function HomeLoading() {
  return (
    <main className="bg-white">
      <section className="border-b border-slate-100 bg-slate-50/70">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-20">
          <div className="space-y-4 lg:col-span-6">
            <div className="h-7 w-64 animate-pulse rounded-full bg-slate-200" />
            <div className="h-12 w-full animate-pulse rounded-lg bg-slate-200" />
            <div className="h-12 w-4/5 animate-pulse rounded-lg bg-slate-200" />
            <div className="h-20 w-full animate-pulse rounded-lg bg-slate-200" />
            <div className="flex gap-3 pt-2">
              <div className="h-11 w-40 animate-pulse rounded-lg bg-slate-200" />
              <div className="h-11 w-40 animate-pulse rounded-lg bg-slate-200" />
            </div>
          </div>
          <div className="lg:col-span-6">
            <div className="aspect-[5/4] w-full animate-pulse rounded-2xl bg-slate-200" />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="h-7 w-48 animate-pulse rounded bg-slate-200" />
        <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="aspect-[3/4] animate-pulse rounded-xl bg-slate-200" />
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
        <div className="h-7 w-48 animate-pulse rounded bg-slate-200" />
        <div className="mt-8 grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="space-y-3">
              <div className="aspect-[3/4] animate-pulse rounded-lg bg-slate-200" />
              <div className="h-4 w-3/4 animate-pulse rounded bg-slate-200" />
              <div className="h-4 w-1/3 animate-pulse rounded bg-slate-200" />
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
