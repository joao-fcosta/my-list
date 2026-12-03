"use client";

import { useState } from "react";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const compact = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Até 4 marcas "redondas" de 0 (ou do mínimo) até cobrir o máximo. */
function ticks(min: number, max: number, count = 3): number[] {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
  const start = Math.floor(min / step) * step;
  const out: number[] = [];
  for (let v = start; v < max + step; v += step) {
    out.push(Number(v.toFixed(6)));
    if (v >= max) break;
  }
  return out;
}

export type Column = { key: string; label: string; value: number; detail: string };

/** Colunas de uma série só (gasto por mês). */
export function ColumnChart({ data, ariaLabel }: { data: Column[]; ariaLabel: string }) {
  const [active, setActive] = useState(data.length - 1);
  const W = 340, H = 190, top = 28, bottom = 24, left = 34;
  const plotH = H - top - bottom;
  const max = Math.max(...data.map((d) => d.value), 1);
  const yTicks = ticks(0, max);
  const yMax = yTicks[yTicks.length - 1];
  const band = (W - left) / data.length;
  const barW = Math.min(24, band * 0.6);
  const y = (v: number) => top + plotH - (v / yMax) * plotH;
  const current = data[active];

  return (
    <div>
      <p className="muted small" aria-live="polite" style={{ minHeight: 20 }}>
        {current && (
          <>
            <strong style={{ color: "var(--text)" }}>{brl.format(current.value)}</strong> · {current.detail}
          </>
        )}
      </p>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel}>
        {yTicks.map((t) => (
          <g key={t}>
            <line className="grid" x1={left} x2={W} y1={y(t)} y2={y(t)} />
            <text x={left - 8} y={y(t) + 4} textAnchor="end">
              {compact.format(t)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = left + band * i + band / 2;
          const h = Math.max(0, y(0) - y(d.value));
          const r = Math.min(4, h, barW / 2);
          const x0 = cx - barW / 2, x1 = cx + barW / 2, yb = y(0), yt = yb - h;
          const path =
            h <= 0
              ? ""
              : `M${x0},${yb} V${yt + r} Q${x0},${yt} ${x0 + r},${yt} H${x1 - r} Q${x1},${yt} ${x1},${yt + r} V${yb} Z`;
          return (
            <g key={d.key}>
              {path && <path className={`mark ${i === active ? "" : "dim"}`} d={path} />}
              {i === active && d.value > 0 && (
                <text className="value-label" x={cx} y={yt - 8} textAnchor="middle">
                  {compact.format(d.value)}
                </text>
              )}
              <text x={cx} y={H - 6} textAnchor="middle">
                {d.label}
              </text>
              <rect
                className="hit"
                x={cx - band / 2}
                y={top - 20}
                width={band}
                height={plotH + 20 + bottom}
                onPointerEnter={() => setActive(i)}
                onClick={() => setActive(i)}
              >
                <title>{`${d.label}: ${brl.format(d.value)}`}</title>
              </rect>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export type PricePoint = { t: number; value: number; label: string };

/** Linha de preço unitário ao longo do tempo. */
export function PriceChart({ points, unit }: { points: PricePoint[]; unit: string }) {
  const [active, setActive] = useState(points.length - 1);
  const W = 340, H = 170, top = 14, bottom = 12, left = 40, right = 10;
  const values = points.map((p) => p.value);
  const lo = Math.min(...values), hi = Math.max(...values);
  const pad = (hi - lo) * 0.15 || hi * 0.1 || 1;
  const yTicks = ticks(Math.max(0, lo - pad), hi + pad);
  const yMin = yTicks[0], yMax = yTicks[yTicks.length - 1];
  const t0 = points[0].t, t1 = points[points.length - 1].t;
  const x = (t: number) =>
    t1 === t0 ? (left + W - right) / 2 : left + ((t - t0) / (t1 - t0)) * (W - left - right);
  const y = (v: number) => top + (1 - (v - yMin) / (yMax - yMin || 1)) * (H - top - bottom);
  const current = points[active];

  return (
    <div>
      <p className="muted small" aria-live="polite" style={{ minHeight: 20 }}>
        <strong style={{ color: "var(--text)" }}>
          {brl.format(current.value)}/{unit.toLowerCase()}
        </strong>{" "}
        · {current.label}
      </p>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Preço pago ao longo do tempo">
        {yTicks.map((t) => (
          <g key={t}>
            <line className="grid" x1={left} x2={W} y1={y(t)} y2={y(t)} />
            <text x={left - 8} y={y(t) + 4} textAnchor="end">
              {cents.format(t)}
            </text>
          </g>
        ))}
        {points.length > 1 && (
          <polyline className="line" points={points.map((p) => `${x(p.t)},${y(p.value)}`).join(" ")} />
        )}
        {points.map((p, i) => (
          <g key={i}>
            <circle className="dot" cx={x(p.t)} cy={y(p.value)} r={i === active ? 6 : 4} />
            <circle
              className="hit"
              cx={x(p.t)}
              cy={y(p.value)}
              r={16}
              onPointerEnter={() => setActive(i)}
              onClick={() => setActive(i)}
            >
              <title>{`${brl.format(p.value)} · ${p.label}`}</title>
            </circle>
          </g>
        ))}
      </svg>
    </div>
  );
}
