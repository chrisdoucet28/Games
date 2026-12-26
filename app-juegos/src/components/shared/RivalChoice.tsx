import type { ComponentProps } from "react";
import { GameChoice } from "./GameStart";
import type { SoloLevel } from "../../lib/soloGames";

// One team only: how strong the two computer players are.
export function RivalChoice({ value, onChange, colors }: { value: SoloLevel; onChange: (level: SoloLevel) => void; colors: ComponentProps<typeof GameChoice>["colors"] }) {
  return (
    <GameChoice
      question="How good are the computer players?" colors={colors} helpId="start-difficulty"
      value={value} onChange={onChange}
      choices={[
        { id: "easy", title: "Easy", body: "They make a lot of mistakes." },
        { id: "medium", title: "Medium", body: "They make some mistakes." },
        { id: "hard", title: "Hard", body: "They make few mistakes." },
      ]}
    />
  );
}
