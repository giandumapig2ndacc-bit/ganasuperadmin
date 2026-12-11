export function WorkspaceSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading view">
      <div className="flex flex-col gap-2">
        <div className="h-5 w-32 rounded-full bg-white/[0.06]" />
        <div className="h-9 w-72 max-w-full rounded-[12px] bg-white/[0.06]" />
        <div className="h-4 w-96 max-w-full rounded-[8px] bg-white/[0.04]" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-[136px] rounded-[24px] bg-white/[0.03] p-[5px] ring-1 ring-white/[0.07]"
          >
            <div className="h-full rounded-[19px] bg-[#0a1322]/90" />
          </div>
        ))}
      </div>
      <div className="h-[260px] rounded-[24px] bg-white/[0.03] p-[5px] ring-1 ring-white/[0.07]">
        <div className="h-full rounded-[19px] bg-[#0a1322]/90" />
      </div>
    </div>
  );
}
