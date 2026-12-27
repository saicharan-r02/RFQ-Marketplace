/** Product mark: three bid towers under a gold budget line, the shortest one highlighted. */
export function LogoMark({ size = 28 }) {
    return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="6" fill="#2536cf" />
            <rect x="6" y="12" width="5.6" height="14" fill="#f4efe2" />
            <rect x="13.2" y="17" width="5.6" height="9" fill="#ffd23f" />
            <rect x="20.4" y="7" width="5.6" height="19" fill="#f4efe2" />
            <rect x="4" y="10" width="24" height="1.8" fill="#ffd23f" />
        </svg>
    );
}

export default function Logo({ light = false }) {
    return (
        <span className="inline-flex items-center gap-2.5">
            <LogoMark />
            <span className={`font-extrabold wide text-[1.0625rem] tracking-tight ${light ? 'text-white' : 'text-ink'}`}>
                MarketFlow <span className={light ? 'text-gold' : 'text-brand'}>RFQ</span>
            </span>
        </span>
    );
}
