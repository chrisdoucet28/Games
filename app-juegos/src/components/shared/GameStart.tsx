import { Icon, type IconName } from "./Icon";

// Building blocks for a game's start page, so every game explains itself the same way: a few short
// numbered steps instead of a paragraph, and each option written as a question with choices that say
// what they do (never an ON/OFF switch with the explanation in small grey print). Each game passes its
// own colors, so it keeps its own look.
export type StartColors = { accent: string; text: string; muted: string; panel: string; selected: string; border: string };

export function GameSteps({ steps, colors }: { steps: { title: string; body: string }[]; colors: StartColors }) {
  return (
    <ol style={{ listStyle: "none", margin: "0 auto", padding: 0, maxWidth: 760, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
      {steps.map((s, i) => (
        <li key={s.title} style={{ background: colors.panel, borderRadius: 16, padding: "16px 14px", textAlign: "center" }}>
          <div style={{ width: 34, height: 34, margin: "0 auto 8px", borderRadius: "50%", background: colors.accent, color: "#150F00", fontWeight: 900, fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</div>
          <div style={{ fontWeight: 900, fontSize: 18, color: colors.text }}>{s.title}</div>
          <div style={{ fontSize: 15, lineHeight: 1.45, color: colors.muted, marginTop: 4 }}>{s.body}</div>
        </li>
      ))}
    </ol>
  );
}

type Choice<T extends string> = { id: T; icon: IconName; title: string; body: string };

export function GameChoice<T extends string>({ question, choices, value, onChange, colors, helpId }: {
  question: string; choices: Choice<T>[]; value: T; onChange: (id: T) => void; colors: StartColors; helpId?: string;
}) {
  return (
    <div role="radiogroup" aria-label={question} data-help={helpId} style={{ maxWidth: 620, margin: "0 auto 22px" }}>
      <div style={{ fontSize: 17, fontWeight: 900, color: colors.text, marginBottom: 10 }}>{question}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
        {choices.map(c => {
          const on = c.id === value;
          return (
            <button
              key={c.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(c.id)}
              style={{ display: "flex", alignItems: "flex-start", gap: 11, textAlign: "left", padding: "14px", borderRadius: 14, cursor: "pointer", fontFamily: "inherit", color: colors.text, background: on ? colors.selected : colors.panel, border: `3px solid ${on ? colors.accent : colors.border}` }}
            >
              <span style={{ flexShrink: 0, marginTop: 2, color: on ? colors.accent : colors.muted }}><Icon name={c.icon} size={22} /></span>
              <span style={{ flex: 1 }}>
                <span style={{ display: "block", fontWeight: 900, fontSize: 16 }}>{c.title}</span>
                <span style={{ display: "block", fontSize: 14, lineHeight: 1.4, color: colors.muted, marginTop: 2 }}>{c.body}</span>
              </span>
              <span aria-hidden="true" style={{ flexShrink: 0, width: 22, height: 22, borderRadius: "50%", border: `2px solid ${on ? colors.accent : colors.muted}`, background: on ? colors.accent : "transparent", color: "#150F00", display: "flex", alignItems: "center", justifyContent: "center" }}>{on && <Icon name="check" size={12} />}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
