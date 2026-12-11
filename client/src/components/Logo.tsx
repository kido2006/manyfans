export function Logo({ admin = false, compact = false }: { admin?: boolean; compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        className="h-7 w-7 shrink-0"
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="40" height="40" rx="9" fill="#0066FF" />
        <path
          d="M8.5 28V12.5H12.4L16.2 21.8L20 12.5H23.8V28H20.6V17.9L17.4 25.7H15L11.7 17.9V28H8.5Z"
          fill="#FFFFFF"
        />
        <path
          d="M25.8 28V12.5H33.5V15.4H29V19H32.9V21.8H29V28H25.8Z"
          fill="#FFFFFF"
          fillOpacity="0.92"
        />
      </svg>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-[15px] font-bold tracking-tight text-neutral-950">
            Many<span className="text-[#0066FF]">Fans</span>
            {admin && <span className="ml-1 font-semibold text-neutral-900">Admin</span>}
          </span>
          {admin && (
            <span className="mt-0.5 text-[10px] font-medium text-neutral-400">
              Architectural Fans
            </span>
          )}
        </span>
      )}
    </span>
  );
}
