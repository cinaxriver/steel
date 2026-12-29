"use client";

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect, type ReactNode } from "react";

export type Actor = "saver" | "vault" | "market" | "seller" | "trend" | "yours" | "calm";

type Tone = "coin" | "usdc" | "down" | "up" | "fg";

export type Flow = { path: keyof typeof paths; label?: string; tone: Tone };

export type Value = {
  text?: string;
  number?: number;
  unit?: string;
  note?: string;
  tone?: Tone;
};

export type Frame = {
  focus: Actor[];
  flows: Flow[];
  values: Partial<Record<Actor, Value>>;
  price: "flat" | "falls" | "rises";
  pile: number;
  agents?: boolean;
  rules?: { lines: string[]; share?: number };
};

const left = [142, 480, -45, 430, 118, 290];
const top = [200, 185, 200, 40, 262, 45];
const right = [236, 252, 330, 245, 322, 158];

function reverse([x1, y1, cx, cy, x2, y2]: number[]) {
  return [x2, y2, cx, cy, x1, y1];
}

const paths = {
  lend: { curve: [98, 50, 170, 50, 165, 188], pill: [150, 80] },
  sell: { curve: top, pill: [214, 72] },
  back: { curve: reverse(top), pill: [214, 72] },
  spend: { curve: right, pill: [304, 222] },
  buy: { curve: reverse(right), pill: [304, 222] },
  post: { curve: left, pill: [46, 408] },
  cover: { curve: left, pill: [46, 408] },
  pay: { curve: reverse(left), pill: [92, 408] },
  first: { curve: [62, 164, 80, 212, 132, 228], pill: [0, 0] },
  second: { curve: [180, 162, 180, 175, 180, 188], pill: [0, 0] },
  third: { curve: [298, 164, 280, 212, 228, 228], pill: [0, 0] },
};

const tones = {
  coin: "var(--color-coin)",
  usdc: "var(--color-usdc)",
  down: "var(--color-down)",
  up: "var(--color-up)",
  fg: "var(--color-muted)",
};

const agents: Actor[] = ["trend", "yours", "calm"];

const centers: Record<Actor, [number, number]> = {
  saver: [62, 60],
  vault: [180, 235],
  market: [298, 60],
  seller: [180, 475],
  trend: [62, 60],
  yours: [180, 60],
  calm: [298, 60],
};

const names: Record<Actor, string> = {
  saver: "Lender",
  vault: "Vault custody",
  market: "Soroswap",
  seller: "Trader / Bot",
  trend: "Agent: trend",
  yours: "Your agent",
  calm: "Agent: calm",
};

function at([x1, y1, cx, cy, x2, y2]: number[], t: number) {
  const s = 1 - t;
  return [s * s * x1 + 2 * s * t * cx + t * t * x2, s * s * y1 + 2 * s * t * cy + t * t * y2];
}

function Line({ d, delay = 0, width = 2.4 }: { d: string; delay?: number; width?: number }) {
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
  const { curve } = paths[flow.path];
  const points = Array.from({ length: 17 }, (_, index) => at(curve, index / 16));
  const [x1, y1, cx, cy, x2, y2] = curve;

  return (
    <g>
      <motion.path
        d={`M${x1} ${y1}Q${cx} ${cy} ${x2} ${y2}`}
        fill="none"
        stroke={tones[flow.tone]}
        strokeWidth={2.4}
        strokeLinecap="round"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 0.75 }}
        transition={{ duration: 0.7, delay }}
      />
      <circle cx={x2} cy={y2} r={4.5} fill={tones[flow.tone]} />
      {!still &&
        [0, 0.8].flatMap((wave) =>
          [0, 1, 2, 3].map((ghost) => (
            <motion.circle
              key={`${wave}-${ghost}`}
              r={7 - ghost * 1.1}
              fill={tones[flow.tone]}
              initial={{ cx: x1, cy: y1, opacity: 0 }}
              animate={{
                cx: points.map(([px]) => px),
                cy: points.map(([, py]) => py),
                opacity: points.map((_, index) =>
                  index === 0 || index === 16 ? 0 : 1 - ghost * 0.22,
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
    </g>
  );
}

function Pill({ flow, delay }: { flow: Flow & { label: string }; delay: number }) {
  const [x, y] = paths[flow.path].pill;
  const wide = flow.label.length * 6.6 + 18;
  return (
    <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay }}>
      <rect
        x={x - wide / 2}
        y={y - 13}
        width={wide}
        height={26}
        rx={13}
        fill="var(--color-canvas)"
        stroke={tones[flow.tone]}
        strokeWidth={1.6}
      />
      <text
        x={x}
        y={y + 4.5}
        textAnchor="middle"
        fontSize={13}
        fontWeight={500}
        fill="currentColor"
      >
        {flow.label}
      </text>
    </motion.g>
  );
}

function Count({ value, unit }: { value: number; unit: string }) {
  const current = useMotionValue(value);
  const text = useTransform(current, (now) => `${Math.round(now * 10) / 10}${unit}`);
  useEffect(() => {
    const controls = animate(current, value, { duration: 0.9 });
    return () => controls.stop();
  }, [current, value]);
  return <motion.tspan>{text}</motion.tspan>;
}

function Figure({ actor, frame, children }: { actor: Actor; frame: Frame; children: ReactNode }) {
  const [x, y] = centers[actor];
  const on = frame.focus.includes(actor);
  const agent = agents.includes(actor);
  const hidden = frame.agents ? actor === "saver" || actor === "market" : agent;
  const { text, number, unit = "", note, tone } = frame.values[actor] ?? {};
  const aside = actor === "seller";
  const line = aside
    ? ([-13, 6, 23] as const)
    : actor === "vault"
      ? ([68, 87, 105] as const)
      : ([56, 75, 92] as const);
  const place = { x: aside ? 54 : 0, textAnchor: aside ? "start" : "middle" } as const;

  return (
    <motion.g animate={{ opacity: hidden ? 0 : on ? 1 : 0.5 }} transition={{ duration: 0.5 }}>
      <g transform={`translate(${x} ${y})`}>
        {actor !== "vault" && (
          <motion.circle
            r={aside ? 46 : 56}
            fill="var(--color-line)"
            animate={{ scale: on ? 1 : 0.6, opacity: on ? 0.55 : 0 }}
            transition={{ type: "spring", stiffness: 120, damping: 14 }}
          />
        )}
        {children}
        <text {...place} y={line[0]} fontSize={13} fill="var(--color-muted)">
          {names[actor]}
        </text>
        <text
          {...place}
          y={line[1]}
          fontSize={16}
          fontWeight={600}
          fill={tone ? tones[tone] : "currentColor"}
        >
          {number === undefined ? text : <Count key={unit} value={number} unit={unit} />}
        </text>
        <text {...place} y={line[2]} fontSize={13} fill="var(--color-muted)">
          {note}
        </text>
      </g>
    </motion.g>
  );
}

function Rules({ lines, share }: NonNullable<Frame["rules"]>) {
  const wide = share === undefined ? 156 : 240;
  return (
    <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}>
      <rect
        x={180 - wide / 2}
        y={380}
        width={wide}
        height={56}
        rx={12}
        fill="var(--color-canvas)"
        stroke="currentColor"
        strokeWidth={1.6}
      />
      {lines.map((text, index) => (
        <text
          key={index}
          x={180}
          y={397 + index * 16}
          textAnchor="middle"
          fontSize={13}
          fontWeight={index === 0 ? 600 : 400}
          fill={index === 0 ? "currentColor" : "var(--color-muted)"}
        >
          {text}
        </text>
      ))}
      {share !== undefined && (
        <>
          <rect x={80} y={406} width={200} height={7} rx={3.5} fill="var(--color-line)" />
          <motion.rect
            x={80}
            y={406}
            height={7}
            rx={3.5}
            fill="var(--color-coin)"
            animate={{ width: 200 * share }}
          />
        </>
      )}
    </motion.g>
  );
}

export function Scene({ frame }: { frame: Frame }) {
  const still = useReducedMotion();
  const busy = !still && frame.focus.includes("market");
  const spin = {
    animate: { rotate: busy ? 360 : 0 },
    transition: busy
      ? { duration: 6, repeat: Infinity, ease: "linear" as const }
      : { duration: 0.5 },
  };
  const trend = {
    flat: "M -24 6 C -16 2, -10 10, -2 5 C 6 0, 14 4, 24 6",
    falls: "M -24 -8 C -14 -12, -10 4, -2 0 C 6 -4, 10 16, 24 16",
    rises: "M -24 14 C -14 18, -10 2, -2 6 C 6 10, 10 -10, 24 -10",
  }[frame.price];
  const labelled = frame.flows.filter((flow): flow is Flow & { label: string } => !!flow.label);

  return (
    <svg
      className="max-h-[36rem] w-full"
      viewBox="0 0 360 512"
      role="img"
      aria-label="The vault keeps custody of the XLM. The trading bot can only send commands, which rules may limit, and cannot withdraw."
    >
      <rect
        x={100}
        y={172}
        width={160}
        height={186}
        rx={18}
        fill="none"
        stroke="var(--color-coin)"
        strokeWidth={2}
        strokeDasharray="6 5"
      />
      <path d="M180 442V370" stroke="var(--color-muted)" strokeWidth={2} strokeDasharray="3 5" />

      <Figure actor="saver" frame={frame}>
        <Line d="M-2 -34a15 15 0 1 1-.1 0" />
        <Line d="M-30 34c1-24 12-33 29-33s28 10 29 33" delay={0.2} />
        <Line d="M-8 -22q6 6 13 0" delay={0.6} width={2} />
      </Figure>

      <Figure actor="vault" frame={frame}>
        <Line d="M-48 -50q48-5 96 0q5 48 0 92q-48 5-96 0q-5-48 0-92z" />
        <Line d="M-36 44v6M36 44v6" delay={0.8} />
        <Line d="M-36 -38q36-3 72 0q3 36 0 68q-36 3-72 0q-3-36 0-68z" delay={0.3} width={1.8} />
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
        <motion.g {...spin}>
          <circle cx={19} cy={-6} r={11} fill="none" stroke="currentColor" strokeWidth={2} />
          <path d="M19 -17v22M8 -6h22" stroke="currentColor" strokeWidth={2} />
        </motion.g>
      </Figure>

      <Figure actor="market" frame={frame}>
        <motion.g {...spin}>
          <Line d="M-34 -6a35 35 0 0 1 61-20M27 -40v15h-15" />
          <Line d="M34 6a35 35 0 0 1-61 20M-27 40v-15h15" delay={0.3} />
        </motion.g>
        <circle r={13} fill="var(--color-usdc)" />
        <text y={5} textAnchor="middle" fontSize={14} fontWeight={600} fill="var(--color-canvas)">
          $
        </text>
      </Figure>

      <Figure actor="seller" frame={frame}>
        <Line d="M-32 -30q32-4 64 0q3 22 0 44q-32 4-64 0q-3-22 0-44z" />
        <Line d="M-40 24q40 6 80 0" delay={0.5} />
        <motion.path
          fill="none"
          strokeWidth={3.5}
          strokeLinecap="round"
          transform="translate(0 -10)"
          animate={{
            d: trend,
            stroke:
              frame.price === "flat" ? tones.fg : frame.price === "falls" ? tones.up : tones.down,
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
          <Line d="M -10 12 Q 0 18 10 12" delay={0.6} width={2} />
        </Figure>
      ))}

      {frame.flows.map((flow, index) => (
        <Coins key={flow.path} flow={flow} delay={0.3 + index * 0.4} />
      ))}

      <rect
        x={70}
        y={345}
        width={224}
        height={26}
        rx={13}
        fill="var(--color-canvas)"
        stroke="var(--color-coin)"
        strokeWidth={2}
      />
      <path
        d="M80 357h10v8h-10zM82 357v-3a3 3 0 0 1 6 0v3"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
      <text
        x={190}
        y={362.5}
        textAnchor="middle"
        fontSize={13}
        fontWeight={600}
        fill="currentColor"
      >
        No withdraw · commands only
      </text>

      {frame.rules && <Rules {...frame.rules} />}
      {labelled.map((flow, index) => (
        <Pill key={flow.path} flow={flow} delay={0.5 + index * 0.4} />
      ))}
    </svg>
  );
}
