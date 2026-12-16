export function SiteHeader() {
  return (
    <header className="border-b border-zinc-200 bg-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 text-xs font-semibold text-white">
            TW
          </span>
          <span className="text-base font-semibold tracking-tight text-zinc-900">
            TokenWise
          </span>
        </div>
        <span className="text-xs font-medium text-zinc-500">
          by Meterline
        </span>
      </div>
    </header>
  );
}
