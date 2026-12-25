/* Motion is data: a list of "this element's property goes from A to B between
   these times". compile() turns the list into one native browser animation per
   element and property, so any moment of the ad can be shown by setting a time. */
export const EASE = {
  linear: "linear",
  out: "cubic-bezier(.22,1,.36,1)",
  outSoft: "cubic-bezier(.33,1,.68,1)",
  in: "cubic-bezier(.64,0,.78,0)",
  inSoft: "cubic-bezier(.32,0,.67,0)",
  inOut: "cubic-bezier(.76,0,.24,1)",
  inOutSoft: "cubic-bezier(.65,0,.35,1)",
  spring: "cubic-bezier(.34,1.56,.64,1)",
};

/** How things move. Smooth and playful arrive in stage 3; scenes only read these values. */
export const STYLES = {
  punchy: { name: "Punchy", enter: "out", exit: "in", settle: "inOutSoft", pop: "spring", rise: 60, blur: 14, gap: 0.11, pace: 1 },
};

const px = (n) => `${Math.round(n * 1000) / 1000}px`;
const css = {
  translate: ([x, y]) => `${px(x)} ${px(y)}`,
  scale: (v) => (Array.isArray(v) ? v.join(" ") : `${v} ${v}`),
  blur: (v) => `blur(${px(v)})`,
  turn: ([x, y]) => `rotateX(${x}deg) rotateY(${y}deg)`,
};
const prop = { blur: "filter", turn: "transform" };

export function timeline() {
  const list = [];
  return {
    list,
    /** ids: one element id or several. values: { property: [from, to] }. Times in seconds. */
    move(ids, values, at, duration, ease = "out", stagger = 0) {
      [ids].flat().forEach((id, i) => {
        for (const [key, [from, to]] of Object.entries(values)) {
          const write = css[key] ?? String, start = at + i * stagger;
          list.push({ id, prop: prop[key] ?? key, start, end: start + duration, from: write(from), to: write(to), ease: EASE[ease] });
        }
      });
    },
    /** Switch a property at one moment. */
    set(id, key, before, after, at) { this.move(id, { [key]: [before, after] }, at, 0, "linear"); },
  };
}

export function compile(list, total) {
  const tracks = new Map();
  for (const step of list) {
    const key = `${step.id}|${step.prop}`;
    if (!tracks.has(key)) tracks.set(key, []);
    tracks.get(key).push(step);
  }
  const at = (t) => Math.min(1, Math.max(0, Math.round((t / total) * 1e7) / 1e7));
  return [...tracks.values()].map((steps) => {
    steps.sort((a, b) => a.start - b.start);
    const { id, prop: name } = steps[0], frames = [];
    if (at(steps[0].start) > 0) frames.push({ offset: 0, [name]: steps[0].from });
    steps.forEach((s, i) => {
      const end = Math.min(s.end, steps[i + 1]?.start ?? Infinity); // on very fast songs a move finishes early to make room for the next
      frames.push({ offset: at(s.start), [name]: s.from, easing: s.ease }, { offset: at(end), [name]: s.to });
    });
    if (frames.at(-1).offset < 1) frames.push({ offset: 1, [name]: steps.at(-1).to });
    return { id, frames };
  });
}
