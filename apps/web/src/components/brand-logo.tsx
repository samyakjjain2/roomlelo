export function BrandMark({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 192 192"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="kl-mark-bg" cx="50%" cy="42%" r="65%">
          <stop offset="0%" stopColor="#3730a3" />
          <stop offset="100%" stopColor="#1e1b4b" />
        </radialGradient>
        <mask id="kl-mark-mask">
          <rect width="192" height="192" fill="black" />
          <path
            d="M96 40c-2.6 0-5.1 1-7 2.8L47 80.5c-2.2 2-3.5 4.8-3.5 7.8v50.7c0 6.1 4.9 11 11 11h83c6.1 0 11-4.9 11-11V88.3c0-3-1.3-5.8-3.5-7.8L103 42.8c-1.9-1.8-4.4-2.8-7-2.8Z"
            fill="white"
          />
          <circle cx="96" cy="105" r="19" fill="black" />
          <path d="M87 117h18l6.5 34H80.5L87 117Z" fill="black" />
        </mask>
      </defs>
      <rect width="192" height="192" rx="44" fill="url(#kl-mark-bg)" />
      <rect width="192" height="192" fill="#ffffff" mask="url(#kl-mark-mask)" />
      <path
        d="M96 94.5c1.1 5.1 5.4 9.4 10.5 10.5-5.1 1.1-9.4 5.4-10.5 10.5-1.1-5.1-5.4-9.4-10.5-10.5 5.1-1.1 9.4-5.4 10.5-10.5Z"
        fill="#f59e0b"
      />
    </svg>
  );
}
