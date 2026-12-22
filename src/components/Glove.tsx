type Props = { points: number[]; kind: "you" | "human" | "mechanical" | "vacant"; className?: string };

const CHAINS = [
  [1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
];

/** Draws a foam glove around 21 hand points. Units are palm lengths. */
export function Glove({ points, kind, className }: Props) {
  const at = (i: number) => `${points[i * 2]} ${points[i * 2 + 1]}`;
  const line = (ids: number[]) => `M${ids.map(at).join("L")}`;
  const palm = `${line([0, 1, 5, 9, 13, 17])}Z`;
  const [wx, wy] = [points[0], points[1]];
  const sleeve = `M${wx - 0.36} ${wy + 0.12}L${wx - 0.42} 9L${wx + 0.42} 9L${wx + 0.36} ${wy + 0.12}Z`;
  const cuff = `M${wx - 0.42} ${wy + 0.28}L${wx + 0.42} ${wy + 0.28}`;
  return (
    <svg className={`glove glove-${kind} ${className ?? ""}`} viewBox="-2 -2.1 4 5" aria-hidden="true">
      <g className="ink">
        <path d={sleeve} strokeWidth={0.16} />
        <path d={cuff} strokeWidth={0.5} />
        <path d={palm} strokeWidth={0.62} />
        {CHAINS.map((c) => (
          <path key={c[0]} d={line(c)} strokeWidth={0.5} fill="none" />
        ))}
      </g>
      <path className="sleeve" d={sleeve} />
      <g className="skin">
        <path d={palm} strokeWidth={0.46} />
        {CHAINS.map((c) => (
          <path key={c[0]} d={line(c)} strokeWidth={0.34} fill="none" />
        ))}
      </g>
      <path className="cuff" d={cuff} strokeWidth={0.34} />
      {kind === "mechanical" &&
        points
          .filter((_, i) => i % 2 === 0)
          .map((_, i) => <circle key={i} className="bolt" cx={points[i * 2]} cy={points[i * 2 + 1]} r={0.07} />)}
    </svg>
  );
}
