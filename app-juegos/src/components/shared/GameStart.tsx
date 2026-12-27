import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import type { StartColors } from "./startColors";
import { centeredRow, centeredCard } from "./centeredRow";

// Building blocks for a game's start page, so every game explains itself the same way: a few short
// numbered steps instead of a paragraph, and each option written as a question with choices that say
// what they do (never an ON/OFF switch with the explanation in small grey print).

export function GameTitle({ icon, name, colors }: { icon: IconName; name: string; colors: StartColors }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 12, fontWeight: 900, fontSize: 30, lineHeight: 1.15, color: colors.title, margin: "6px 0 16px" }}>
      <Icon name={icon} size={34} /> {name}
    </div>
  );
}

export function GameSteps({ steps, note, colors }: { steps: { title: string; body: string }[]; note?: ReactNode; colors: StartColors }) {
  return (
    <>
      <ol style={{ listStyle: "none", margin: "0 auto", padding: 0, maxWidth: 760, ...centeredRow(12) }}>
        {steps.map((s, i) => (
          <li key={s.title} style={{ ...centeredCard(steps.length, 200, 12), background: colors.panel, borderRadius: 16, padding: "16px 14px", textAlign: "center" }}>
            <div style={{ width: 34, height: 34, margin: "0 auto 8px", borderRadius: "50%", background: colors.accent, color: colors.onAccent, fontWeight: 900, fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</div>
            <div style={{ fontWeight: 900, fontSize: 18, color: colors.text }}>{s.title}</div>
            <div style={{ fontSize: 15, lineHeight: 1.45, color: colors.muted, marginTop: 4 }}>{s.body}</div>
          </li>
        ))}
      </ol>
      <p style={{ margin: "14px auto 16px", maxWidth: 700, fontSize: 15, lineHeight: 1.45, color: colors.text, fontWeight: 600 }}>{note}</p>
    </>
  );
}

type Choice<T extends string> = { id: T; icon?: IconName; title: string; body?: string };

export function GameChoice<T extends string>({ question, choices, value, onChange, colors, helpId }: {
  question: string; choices: Choice<T>[]; value: T; onChange: (id: T) => void; colors: StartColors; helpId?: string;
}) {
  const gap = choices.length > 2 ? 10 : 12;
  // Three choices with icons: more room, and the explanation gets the card's full width.
  const roomy = choices.length === 3 && choices.some(c => c.icon);
  const minWidth = choices.length <= 2 ? 220 : choices.length === 3 ? (roomy ? 200 : 160) : 125;
  return (
    <div role="radiogroup" aria-label={question} data-help={helpId} style={{ maxWidth: roomy ? 760 : 620, margin: "0 auto 22px" }}>
      <div style={{ fontSize: 17, fontWeight: 900, color: colors.text, marginBottom: 10 }}>{question}</div>
      <div style={centeredRow(gap)}>
        {choices.map(c => {
          const on = c.id === value;
          return (
            <button
              key={c.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(c.id)}
              style={{ ...centeredCard(choices.length, minWidth, gap), display: "flex", flexWrap: roomy ? "wrap" : "nowrap", alignItems: "flex-start", alignContent: "flex-start", gap: roomy ? "6px 9px" : 11, textAlign: "left", padding: choices.length > 2 ? 12 : 14, borderRadius: 14, cursor: "pointer", fontFamily: "inherit", color: colors.text, background: on ? colors.selected : colors.panel, border: `3px solid ${on ? colors.accent : colors.border}` }}
            >
              {c.icon && <span style={{ flexShrink: 0, marginTop: 2, color: on ? colors.accent : colors.muted }}><Icon name={c.icon} size={22} /></span>}
              <span style={{ flex: 1 }}>
                <span style={{ display: "block", fontWeight: 900, fontSize: 16 }}>{c.title}</span>
                {c.body && !roomy && <span style={{ display: "block", fontSize: 14, lineHeight: 1.4, color: colors.muted, marginTop: 2 }}>{c.body}</span>}
              </span>
              <span aria-hidden="true" style={{ flexShrink: 0, width: 22, height: 22, boxSizing: "border-box", borderRadius: "50%", border: `2px solid ${on ? colors.accent : colors.muted}`, background: on ? colors.accent : "transparent", color: colors.onAccent, display: "flex", alignItems: "center", justifyContent: "center" }}>{on && <Icon name="check" size={12} />}</span>
              {c.body && roomy && <span style={{ flexBasis: "100%", fontSize: 14, lineHeight: 1.4, color: colors.muted }}>{c.body}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// "Where is it played?" for every game with a phone mode. Always the first option on the page.
export function ScreenOrPhones({ question, screen, phone, value, onScreen, onPhone, colors }: {
  question: string; screen: string; phone: string; value: "screen" | "phone"; onScreen: () => void; onPhone: () => void; colors: StartColors;
}) {
  return (
    <GameChoice
      question={question} colors={colors} helpId="start-where" value={value}
      onChange={id => (id === "phone" ? onPhone() : onScreen())}
      choices={[
        { id: "screen", icon: "screen", title: "On this screen", body: screen },
        { id: "phone", icon: "phone", title: "On their phones", body: phone },
      ]}
    />
  );
}

export function CpuOrTeacher({ value, onChange, teacher = "The teacher takes the other team's turns.", colors }: {
  value: "cpu" | "teacher"; onChange: (id: "cpu" | "teacher") => void; teacher?: string; colors: StartColors;
}) {
  return (
    <GameChoice
      question="Who is the other team?" colors={colors} helpId="start-opponent" value={value} onChange={onChange}
      choices={[
        { id: "cpu", icon: "robot", title: "The computer", body: "It takes its own turns." },
        { id: "teacher", icon: "person", title: "The teacher", body: teacher },
      ]}
    />
  );
}

// A row of plain numbers (people per team, rounds...), with one line saying what the number does.
export function GameNumbers({ question, options, value, onChange, note, colors, helpId }: {
  question: string; options: number[]; value: number; onChange: (n: number) => void; note?: string; colors: StartColors; helpId?: string;
}) {
  return (
    <div role="radiogroup" aria-label={question} data-help={helpId} style={{ maxWidth: 620, margin: "0 auto 22px" }}>
      <div style={{ fontSize: 17, fontWeight: 900, color: colors.text, marginBottom: 10 }}>{question}</div>
      <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
        {options.map(n => {
          const on = n === value;
          return (
            <button key={n} type="button" role="radio" aria-checked={on} onClick={() => onChange(n)} style={{ width: 48, height: 48, borderRadius: 12, fontFamily: "inherit", fontWeight: 900, fontSize: 18, cursor: "pointer", color: on ? colors.onAccent : colors.text, background: on ? colors.accent : colors.panel, border: `3px solid ${on ? colors.accent : colors.border}` }}>{n}</button>
          );
        })}
      </div>
      {note && <div style={{ fontSize: 14, lineHeight: 1.4, color: colors.muted, marginTop: 8 }}>{note}</div>}
    </div>
  );
}
