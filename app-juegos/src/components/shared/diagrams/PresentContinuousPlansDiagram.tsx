import { hexToRgba } from "../../../data/themes";
import { Icon } from "../Icon";

// The thing learners get wrong here is rarely the tense itself, it's the ORDER: the time word
// drifts into the middle of the verb, or a question keeps statement order. So the diagram is two
// rows of building blocks (statement, then question) with the classic misplaced-time mistake.
export function PresentContinuousPlansDiagram({ variant, accentColor = "#2563EB" }: { variant: "screen" | "print"; accentColor?: string }) {
  const isScreen = variant === "screen";
  const accent = isScreen ? accentColor : "#1F2937";
  const ink = "#1F2937";
  const caption = isScreen ? "#6B7280" : "#4B5563";
  const fill = isScreen ? hexToRgba(accentColor, 0.12) : "white";
  const wrong = isScreen ? "#DC2626" : "#1F2937";
  const right = isScreen ? "#16A34A" : "#1F2937";

  const statement = [
    { x: 10, w: 46, label: "who", word: "I" },
    { x: 62, w: 58, label: "am/is/are", word: "am" },
    { x: 126, w: 78, label: "verb-ing", word: "meeting" },
    { x: 210, w: 52, label: "who/what", word: "Ana" },
    { x: 268, w: 88, label: "where", word: "at the café" },
    { x: 362, w: 88, label: "when", word: "on Friday" },
  ];
  const question = [
    { x: 40, w: 70, label: "question word", word: "What" },
    { x: 116, w: 58, label: "am/is/are", word: "are" },
    { x: 180, w: 50, label: "who", word: "you" },
    { x: 236, w: 70, label: "verb-ing", word: "doing" },
    { x: 312, w: 108, label: "when", word: "this weekend?" },
  ];

  const row = (blocks: typeof statement, y: number) =>
    blocks.map(b => (
      <g key={`${y}-${b.label}`}>
        <text fontWeight="700" x={b.x + b.w / 2} y={y - 5} textAnchor="middle" fontSize="8.5" fill={caption}>{b.label}</text>
        <rect x={b.x} y={y} width={b.w} height="30" rx="7" fill={fill} stroke={accent} strokeWidth="2" />
        <text x={b.x + b.w / 2} y={y + 20} textAnchor="middle" fontSize="11.5" fontWeight="800" fill={ink}>{b.word}</text>
      </g>
    ));

  return (
    <div
      style={{
        position: "relative",
        border: `2px solid ${isScreen ? hexToRgba(accentColor, 0.3) : "#9CA3AF"}`,
        borderRadius: "14px",
        background: isScreen ? hexToRgba(accentColor, 0.05) : "white",
        padding: isScreen ? "16px 18px 12px" : "10px 12px 8px",
        margin: isScreen ? "0 0 20px" : "0 0 8px",
      }}
    >
      {isScreen && (
        <div
          style={{
            position: "absolute", top: "-12px", right: "16px", width: "28px", height: "28px", borderRadius: "50%",
            background: accentColor, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 6px rgba(0,0,0,0.18)",
          }}
        >
          <Icon name="pencil" size={13} color="white" />
        </div>
      )}
      <div style={{ fontWeight: "800", fontSize: isScreen ? "11.5px" : "10px", textTransform: "uppercase", letterSpacing: "0.04em", color: isScreen ? accentColor : "#374151", marginBottom: "6px" }}>
        Build your plan in this order
      </div>
      <svg viewBox="0 0 460 180" style={{ width: "100%", height: "auto", display: "block" }}>
        {row(statement, 18)}
        {row(question, 82)}
        <line x1="20" y1="126" x2="440" y2="126" stroke={caption} strokeWidth="1" strokeDasharray="2 4" />
        <text x="230" y="147" textAnchor="middle" fontSize="11" fontWeight="800" fill={wrong}>✗ I'm on Friday meeting Ana.</text>
        <text x="230" y="167" textAnchor="middle" fontSize="11" fontWeight="800" fill={right}>✓ I'm meeting Ana on Friday.</text>
      </svg>
    </div>
  );
}
