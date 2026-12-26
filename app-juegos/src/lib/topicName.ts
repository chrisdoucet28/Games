import { TOPIC_OPTIONS } from "../data/topicOptions";

const NAMES = new Map(TOPIC_OPTIONS.map(t => [t.value, t.label]));
export const topicName = (id: string | undefined): string => NAMES.get(id ?? "") ?? "";
