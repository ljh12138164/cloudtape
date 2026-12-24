export function TableSkeletonRows({ rows = 6, cols = 5, hideCols = [] as number[] }: { rows?: number; cols?: number; hideCols?: number[] }) {
  const widths = ["78%", "68%", "52%", "56%", "64%", "58%", "44%"];
  return (
    <>
      {Array.from({ length: rows }).map((_, rIdx) => (
        <tr key={`sk-${rIdx}`} aria-hidden="true">
          {Array.from({ length: cols }).map((__, cIdx) => {
            const hide = hideCols.includes(cIdx);
            return (
              <td key={cIdx} className={hide ? "col-hide-sm" : undefined}>
                <span className="sk sk-line" style={{ width: widths[(rIdx + cIdx) % widths.length] }} />
                {cIdx === 0 && <span className="sk sk-line-sm" style={{ width: "46%" }} />}
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
