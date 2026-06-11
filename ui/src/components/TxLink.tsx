/** Renders a shortened, clickable BscScan link for a transaction hash. */
export function TxLink({ hash }: { hash: string }) {
  const short = hash.length > 12 ? `${hash.slice(0, 6)}...${hash.slice(-4)}` : hash;
  return (
    <a
      href={`https://bscscan.com/tx/${hash}`}
      target="_blank"
      rel="noreferrer"
      className="font-mono text-cyan-400 underline decoration-dotted underline-offset-2 hover:text-cyan-300"
    >
      {short}
    </a>
  );
}
