"use client";

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect, type ReactNode } from "react";

export type Actor = "saver" | "vault" | "market" | "seller" | "trend" | "yours" | "calm";

const agents: Actor[] = ["trend", "yours", "calm"];

export type Flow = {
  path: keyof typeof paths;
  label: string;
  tone: "coin" | "usdc" | "down" | "fg";
};

export type Frame = {
  view: string;
  focus: Actor[];
  flows: Flow[];
  values: Partial<Record<Actor, { value: number; unit: string; note: string }>>;
  price: "flat" | "falls" | "rises";
  pile: number;
};

const paths = {
  lend: [120, 105, 205, 40, 278, 105],
  post: [262, 345, 185, 275, 262, 195],
  sell: [365, 100, 445, 45, 525, 100],
  buy: [520, 195, 445, 270, 372, 200],
  cover: [378, 345, 460, 275, 384, 190],
  pay: [384, 190, 460, 275, 378, 345],
  first: [180, 20, 200, 70, 272, 106],
  second: [320, 20, 320, 56, 320, 92],
  third: [460, 20, 440, 70, 368, 106],
};

const tones = {
  coin: "var(--color-coin)",
  usdc: "var(--color-usdc)",
  down: "var(--color-down)",
  fg: "var(--color-muted)",
};

const centers: Record<Actor, [number, number]> = {
  saver: [90, 140],
  vault: [320, 145],
  market: [550, 140],
  seller: [320, 350],
  trend: [180, -110],
  yours: [320, -110],
  calm: [460, -110],
};

const names: Record<Actor, string> = {
  saver: "you",
  vault: "vault",
  market: "soroswap",
  seller: "short seller",
  trend: "agent: trend",
  yours: "your agent",
  calm: "agent: calm",
};

function at([x1, y1, cx, cy, x2, y2]: number[], t: number) {
  const s = 1 - t;
  return [s * s * x1 + 2 * s * t * cx + t * t * x2, s * s * y1 + 2 * s * t * cy + t * t * y2];
}

function Line({ d, delay = 0, width = 2.2 }: { d: string; delay?: number; width?: number }) {
  return (
    <motion.path
      d={d}
      fill="none"
      stroke="currentColor"
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      initial={{ pathLength: 0 }}
      whileInView={{ pathLength: 1 }}
      viewport={{ once: true }}
      transition={{ duration: 1.2, delay }}
    />
  );
}

function Coins({ flow, delay }: { flow: Flow; delay: number }) {
  const still = useReducedMotion();
  const curve = paths[flow.path];
  const wide = flow.label.length * 6.6 + 26;
  const points = Array.from({ length: 17 }, (_, index) => at(curve, index / 16));
  const [x, y] = at(curve, 0.5);
  const [x1, y1, cx, cy, x2, y2] = curve;

  return (
    <g>
      <motion.path
        d={`M${x1} ${y1}Q${cx} ${cy} ${x2} ${y2}`}
        fill="none"
        stroke={tones[flow.tone]}
        strokeWidth={1.5}
        strokeLinecap="round"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 0.45 }}
        transition={{ duration: 0.7, delay }}
      />
      {!still &&
        [0, 0.8].flatMap((wave) =>
          [0, 1, 2, 3, 4, 5].map((ghost) => (
            <motion.circle
              key={`${wave}-${ghost}`}
              r={9 - ghost * 1.1}
              fill={tones[flow.tone]}
              initial={{ cx: x1, cy: y1, opacity: 0 }}
              animate={{
                cx: points.map(([px]) => px),
                cy: points.map(([, py]) => py),
                opacity: points.map((_, index) =>
                  index === 0 || index === 16 ? 0 : 1 - ghost * 0.17,
                ),
              }}
              transition={{
                duration: 1.6,
                delay: delay + wave + ghost * 0.035,
                repeat: Infinity,
                ease: [0.6, 0.05, 0.3, 0.95],
              }}
            />
          )),
        )}
      <motion.g
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: delay + 0.4 }}
      >
        <rect
          x={x - wide / 2}
          y={y - 13}
          width={wide}
          height={26}
          rx={13}
          fill="var(--color-canvas)"
          stroke={tones[flow.tone]}
        />
        <text
          x={x}
          y={y + 4}
          textAnchor="middle"
          fontSize={12}
          fontWeight={500}
          fill="currentColor"
        >
          {flow.label}
        </text>
      </motion.g>
    </g>
  );
}

function Count({ value, unit }: { value: number; unit: string }) {
  const current = useMotionValue(value);
  const text = useTransform(current, (now) =>
    unit === "%" ? `${Math.round(now)}%` : `${Math.round(now * 10) / 10} ${unit}`,
  );
  useEffect(() => {
    const controls = animate(current, value, { duration: 0.9 });
    return () => controls.stop();
  }, [current, value]);
  return <motion.tspan>{text}</motion.tspan>;
}

function Figure({ actor, frame, children }: { actor: Actor; frame: Frame; children: ReactNode }) {
  const [x, y] = centers[actor];
  const on = frame.focus.includes(actor);
  const { value, unit, note } = frame.values[actor] ?? { value: 0, unit: "", note: "" };
  const rest = agents.includes(actor) ? 0 : 0.22;

  return (
    <motion.g animate={{ opacity: on ? 1 : rest }} transition={{ duration: 0.5 }}>
      <g transform={`translate(${x} ${y})`}>
        <motion.circle
          r={58}
          fill="var(--color-line)"
          animate={{ scale: on ? 1 : 0.6, opacity: on ? 0.55 : 0 }}
          transition={{ type: "spring", stiffness: 120, damping: 14 }}
        />
        {children}
        <text y={76} textAnchor="middle" fontSize={13} fill="var(--color-muted)">
          {names[actor]}
        </text>
        <text
          y={97}
          textAnchor="middle"
          fontSize={17}
          fontWeight={600}
          letterSpacing="-0.02em"
          fill="currentColor"
        >
          {value > 0 ? <Count value={value} unit={unit} /> : unit}
        </text>
        <text y={116} textAnchor="middle" fontSize={11} fill="var(--color-muted)">
          {note}
        </text>
      </g>
    </motion.g>
  );
}

export function Scene({ frame }: { frame: Frame }) {
  const still = useReducedMotion();
  const trend = {
    flat: "M -24 6 C -16 2, -10 10, -2 5 C 6 0, 14 4, 24 6",
    falls: "M -24 -8 C -14 -12, -10 4, -2 0 C 6 -4, 10 16, 24 16",
    rises: "M -24 14 C -14 18, -10 2, -2 6 C 6 10, 10 -10, 24 -10",
  }[frame.price];

  return (
    <motion.svg
      className="h-[min(40dvh,32rem)] w-full sm:h-[min(52dvh,32rem)]"
      initial={{ viewBox: frame.view }}
      animate={{ viewBox: frame.view }}
      transition={{ duration: still ? 0 : 1, ease: [0.65, 0, 0.35, 1] }}
      role="img"
      aria-label="how xlm moves between you, the vault, soroswap and the short seller"
    >
      <Figure actor="saver" frame={frame}>
        <Line d="M-2 -34a15 15 0 1 1-.1 0" />
        <Line d="M-30 34c1-24 12-33 29-33s28 10 29 33" delay={0.2} />
        <Line d="M-8 -22q6 6 13 0" delay={0.6} width={1.8} />
      </Figure>

      <Figure actor="vault" frame={frame}>
        <Line d="M-48 -50q48-5 96 0q5 48 0 92q-48 5-96 0q-5-48 0-92z" />
        <Line d="M-36 44v10M36 44v10" delay={0.8} />
        <Line d="M-36 -38q36-3 72 0q3 36 0 68q-36 3-72 0q-3-36 0-68z" delay={0.3} width={1.6} />
        {[0, 1, 2, 3, 4, 5].map((coin) => (
          <motion.ellipse
            key={coin}
            cx={-12}
            rx={17}
            ry={5}
            fill="var(--color-coin)"
            stroke="var(--color-canvas)"
            animate={{ cy: 22 - coin * 8, opacity: coin < frame.pile ? 1 : 0 }}
            transition={{ type: "spring", delay: coin * 0.06 }}
          />
        ))}
        <motion.g
          animate={{ rotate: Number(frame.view.split(" ")[0]) * 2 }}
          transition={{ duration: 1 }}
        >
          <circle cx={19} cy={-6} r={11} fill="none" stroke="currentColor" strokeWidth={2} />
          <path d="M19 -17v22M8 -6h22" stroke="currentColor" strokeWidth={2} />
        </motion.g>
      </Figure>

      <Figure actor="market" frame={frame}>
        <motion.g
          animate={still || !frame.focus.includes("market") ? { rotate: 0 } : { rotate: 360 }}
          transition={{ duration: 6, repeat: Infinity, ease: "linear" }}
        >
          <Line d="M-34 -6a35 35 0 0 1 61-20M27 -40v15h-15" />
          <Line d="M34 6a35 35 0 0 1-61 20M-27 40v-15h15" delay={0.3} />
        </motion.g>
        <circle r={13} fill="var(--color-usdc)" />
        <text y={5} textAnchor="middle" fontSize={14} fontWeight={600} fill="var(--color-canvas)">
          $
        </text>
      </Figure>

      <Figure actor="seller" frame={frame}>
        <Line d="M-38 -34q38-4 76 0q3 26 0 52q-38 4-76 0q-3-26 0-52z" />
        <Line d="M-48 30q48 6 96 0" delay={0.5} />
        <motion.path
          fill="none"
          strokeWidth={3}
          strokeLinecap="round"
          transform="translate(0 -10)"
          animate={{
            d: trend,
            stroke:
              frame.price === "flat"
                ? "var(--color-muted)"
                : frame.price === "falls"
                  ? "var(--color-up)"
                  : "var(--color-down)",
          }}
          transition={{ duration: 0.8 }}
        />
      </Figure>

      {agents.map((actor, index) => (
        <Figure key={actor} actor={actor} frame={frame}>
          <Line d="M -28 -18 Q 0 -24 28 -18 Q 32 4 28 24 Q 0 30 -28 24 Q -32 4 -28 -18 Z" />
          <Line d="M 0 -22 L 0 -36" delay={0.3} />
          <motion.circle
            cy={-40}
            r={4}
            fill="var(--color-coin)"
            animate={{ scale: [1, 1.5, 1] }}
            transition={{ duration: 1.4, delay: index * 0.3, repeat: Infinity }}
          />
          <motion.g
            animate={{ scaleY: [1, 1, 0.1, 1] }}
            transition={{ duration: 3, delay: index * 0.7, repeat: Infinity }}
          >
            <circle cx={-11} cy={-2} r={4} fill="currentColor" />
            <circle cx={11} cy={-2} r={4} fill="currentColor" />
          </motion.g>
          <Line d="M -10 12 Q 0 18 10 12" delay={0.6} width={1.8} />
        </Figure>
      ))}

      {frame.flows.map((flow, index) => (
        <Coins key={`${flow.path}-${flow.label}`} flow={flow} delay={0.5 + index * 0.6} />
      ))}
    </motion.svg>
  );
}
