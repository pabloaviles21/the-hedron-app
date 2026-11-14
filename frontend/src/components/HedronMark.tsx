export default function HedronMark({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`hedron-mark ${className}`}
      viewBox="0 0 100 126"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M50 4 91 51 50 122 9 51Z"
        fill="currentColor"
        fillOpacity=".07"
      />
      <path
        d="M50 4 91 51 50 122 9 51 50 4Zm0 0L35 55l15 67 15-67L50 4ZM9 51l26 4 15-12 15 12 26-4M50 43V4M35 55l15 10 15-10M50 65v57"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="m40 32 5-8 4 5-5 8m14-9 7 9-5 3m-38 9 4-8 4 3-3 8m45-7 4-3 5 7-4 3m-52 9 5 13-4-1 4 12m41-24-5 12 4-1-4 12M43 76l7-5 7 5-7 10-7-10Zm3 18 4 8 4-8"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="m50 50 5 7-5 5-5-5Z" fill="currentColor" />
    </svg>
  );
}
