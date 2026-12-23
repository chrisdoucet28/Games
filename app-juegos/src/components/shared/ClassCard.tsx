import { useEffect, useState, type CSSProperties } from "react";
import type { SavedClass, Team } from "../../types";
import { TEAM_COLORS, GAME_MODES, FREE_PLAN_LIMITS, STUDENT_ACCOUNTS_PAUSED } from "../../data/constants";
import { listClassMembers } from "../../lib/classMembership";
import { hexToRgba, type Theme } from "../../data/themes";
import { TeamIcon } from "./TeamIcon";
import { Icon, type IconName } from "./Icon";
import { ClassStudentsPanel } from "./ClassStudentsPanel";
import { ClassCoverageSummary } from "./ClassCoverageSummary";
import { ClassSuggestions } from "./ClassSuggestions";

type Tab = "play" | "students" | "progress";

type Props = {
  cls: SavedClass;
  theme: Theme;
  isPaid: boolean;
  onResume: () => void;
  onStart: () => void;
  onPreview: () => void;
  onToggleLeaderboard: () => void;
  onDelete: () => void;
};

// Falls back to a plain phrase when a game was renamed or retired since this class last saved its
// progress, instead of showing a teacher the raw stored id.
const gameLabel = (gameId: string | null) => {
  if (!gameId) return "a game";
  return GAME_MODES.find(g => g.id === gameId)?.name ?? "an unavailable game";
};

// One class on My Classes. Everything about it sits behind three labelled tabs, so a teacher sees at
// a glance that a class is also where students join and where covered topics are kept.
export function ClassCard({ cls, theme, isPaid, onResume, onStart, onPreview, onToggleLeaderboard, onDelete }: Props) {
  const [tab, setTab] = useState<Tab>("play");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [waiting, setWaiting] = useState(0);

  // Loaded up front so waiting students show on the tab before it is opened.
  useEffect(() => {
    if (STUDENT_ACCOUNTS_PAUSED) return;
    let cancelled = false;
    listClassMembers(cls.id)
      .then(m => { if (!cancelled) setWaiting(m.filter(x => x.status === "pending").length); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [cls.id]);

  // cls.teams is a permanent, ever-growing ledger (the leaderboard sync trigger depends on it never
  // dropping a name, see lib/classes.ts's mergeTeamsForPersist). active_team_names is the small
  // subset that played last time. Falls back to cls.teams for a class saved before it existed.
  const cap = isPaid ? 5 : FREE_PLAN_LIMITS.maxTeams;
  const activeTeams: Team[] = cls.active_team_names && cls.active_team_names.length > 0
    ? cls.active_team_names
        .slice(0, cap)
        .map(name => cls.teams.find(t => t.name.trim().toLowerCase() === name.trim().toLowerCase()))
        .filter((t): t is Team => !!t)
    : cls.teams;
  const activeNames = new Set(activeTeams.map(t => t.name));
  const otherTeams = cls.team_roster.filter(r => !activeNames.has(r.name));

  const tabs: { id: Tab; label: string; icon: IconName }[] = [
    { id: "play", label: "Play", icon: "controller" },
    ...(STUDENT_ACCOUNTS_PAUSED ? [] : [{ id: "students" as const, label: "Students", icon: "people" as const }]),
    { id: "progress", label: "Progress", icon: "chart" },
  ];
  const border = hexToRgba(theme.accentSolid, 0.3);
  const heading: CSSProperties = { fontWeight: 900, fontSize: "15px", color: "#1E1B4B", margin: "0 0 6px" };
  const note: CSSProperties = { fontSize: "14px", lineHeight: 1.45, color: "#4B5563", margin: "0 0 10px" };
  const mainButton: CSSProperties = { border: "none", color: "white", borderRadius: "12px", padding: "13px 20px", fontWeight: 800, fontSize: "16px", cursor: "pointer", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "8px" };
  const plainButton: CSSProperties = { background: "white", border: `2px solid ${theme.accentSolid}`, color: theme.accentSolid, borderRadius: "10px", padding: "8px 14px", fontWeight: 800, fontSize: "14px", cursor: "pointer", fontFamily: "inherit", display: "inline-flex", alignItems: "center", gap: "6px" };
  const chip: CSSProperties = { borderRadius: "8px", padding: "5px 11px", fontSize: "14px", fontWeight: 700 };

  return (
    <section aria-label={cls.name} style={{ background: "white", border: `2px solid ${border}`, borderRadius: "16px", overflow: "hidden" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px", padding: "16px 18px 12px" }}>
        <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
          <h3 style={{ fontWeight: 900, fontSize: "20px", color: "#1E1B4B", fontFamily: theme.headingFont, margin: 0 }}>{cls.name}</h3>
          {(cls.school || cls.default_level) && (
            <div style={{ fontSize: "14px", color: "#4B5563", fontWeight: 600, marginTop: "2px" }}>
              {[cls.default_level && `Level ${cls.default_level}`, cls.school].filter(Boolean).join(" · ")}
            </div>
          )}
        </div>
        <button type="button" data-help="class-settings" aria-expanded={settingsOpen} onClick={() => setSettingsOpen(o => !o)} style={{ ...plainButton, padding: "6px 12px", flexShrink: 0 }}>
          <Icon name="gear" size={14} /> Settings
        </button>
      </div>

      {settingsOpen && (
        <div style={{ margin: "0 18px 14px", background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: "12px", padding: "12px 14px", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "15px", fontWeight: 700, color: "#1F2937", cursor: "pointer" }}>
            <input type="checkbox" checked={!cls.hide_from_leaderboard} onChange={onToggleLeaderboard} style={{ width: 18, height: 18 }} />
            Show this class on the Leaderboard
          </label>
          <button type="button" onClick={onDelete} style={{ ...plainButton, borderColor: "#B91C1C", color: "#B91C1C" }}>
            <Icon name="trash" size={14} /> Delete class
          </button>
        </div>
      )}

      <div role="tablist" aria-label={`${cls.name} sections`} style={{ display: "flex", borderTop: `1px solid ${border}`, borderBottom: `1px solid ${border}`, background: "#F8FAFC" }}>
        {tabs.map(t => {
          const on = t.id === tab;
          return (
            <button
              key={t.id} type="button" role="tab" aria-selected={on} data-help={`class-${t.id}`} onClick={() => setTab(t.id)}
              style={{ flex: "1 1 0", minWidth: 0, minHeight: "48px", padding: "8px 4px", border: "none", borderBottom: `4px solid ${on ? theme.accentSolid : "transparent"}`, background: on ? "white" : "transparent", color: on ? theme.accentSolid : "#374151", fontWeight: 800, fontSize: "15px", cursor: "pointer", fontFamily: "inherit", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: "2px 7px" }}
            >
              <Icon name={t.icon} size={16} /> {t.label}
              {t.id === "students" && waiting > 0 && (
                <span style={{ background: "#DC2626", color: "white", borderRadius: "999px", padding: "1px 8px", fontSize: "12px", fontWeight: 900 }}>{waiting} waiting</span>
              )}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" style={{ padding: "16px 18px 18px" }}>
        {tab === "play" && (
          <>
            {cls.in_progress && <p style={note}>You stopped in the middle of {gameLabel(cls.selected_game)}.</p>}
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginBottom: "16px" }}>
              {cls.in_progress && (
                <button type="button" onClick={onResume} style={{ ...mainButton, background: `linear-gradient(135deg,${theme.cta[0]},${theme.cta[1]})` }}>
                  <Icon name="play" size={15} /> Resume {gameLabel(cls.selected_game)}
                </button>
              )}
              <button type="button" onClick={onStart} style={cls.in_progress ? { ...mainButton, background: "white", color: theme.accentSolid, border: `2px solid ${theme.accentSolid}`, padding: "11px 18px" } : { ...mainButton, background: `linear-gradient(135deg,${theme.accent[0]},${theme.accent[1]})` }}>
                <Icon name="controller" size={16} /> Start a new game
              </button>
            </div>
            {activeTeams.length === 0 && otherTeams.length === 0 ? (
              <p style={{ ...note, margin: 0 }}>No teams yet. You name them when you start a game, and they're kept here with their points.</p>
            ) : (
              <>
                {activeTeams.length > 0 && (
                  <>
                    <h4 style={heading}>Teams and points</h4>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "7px" }}>
                      {activeTeams.map(t => (
                        <span key={t.id} style={{ ...chip, background: t.color?.light ?? TEAM_COLORS[0].light, color: t.color?.dark ?? TEAM_COLORS[0].dark }}>
                          <TeamIcon team={t} /> {t.name}: {t.score}
                        </span>
                      ))}
                    </div>
                  </>
                )}
                {otherTeams.length > 0 && (
                  <>
                    <h4 style={{ ...heading, marginTop: activeTeams.length > 0 ? "14px" : 0 }}>Saved teams that didn't play last time</h4>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "7px" }}>
                      {otherTeams.map(r => (
                        <span key={r.id} style={{ ...chip, background: "white", color: "#374151", border: "1px solid #94A3B8" }}>
                          <TeamIcon team={r} /> {r.name}
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </>
            )}
          </>
        )}

        {tab === "students" && (
          <>
            <ClassStudentsPanel classId={cls.id} theme={theme} alwaysOpen onWaiting={setWaiting} />
            <h4 style={{ ...heading, marginTop: "20px" }}>Suggest topics to review at home</h4>
            <ClassSuggestions classId={cls.id} accentColor={theme.accentSolid} alwaysOpen />
            <button type="button" onClick={onPreview} style={{ ...plainButton, marginTop: "16px" }}>
              <Icon name="eye" size={15} /> See what students see
            </button>
          </>
        )}

        {tab === "progress" && (
          <>
            <h4 style={heading}>Topics this class has covered</h4>
            <p style={note}>Topics are added by themselves when you play a game or teach a lesson with this class.</p>
            <ClassCoverageSummary classId={cls.id} accentColor={theme.accentSolid} alwaysOpen />
          </>
        )}
      </div>
    </section>
  );
}
