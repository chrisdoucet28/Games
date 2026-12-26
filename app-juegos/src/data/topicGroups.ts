import { FOCUS_ORDER, LESSON_TOPICS, type LearnTopic } from "./learnTopics";

// Small groups inside Grammar, Vocabulary and Themes, so a student never faces a wall of 27 topics.
// Only used for showing the list. A topic that isn't here still shows, under "More" (run
// scripts/check-topic-groups.ts after adding a topic).
export const TOPIC_GROUPS: Record<string, { label: string; topics: string[] }[]> = {
  grammar: [
    { label: "Present tenses", topics: ["to_be", "present_simple", "auxiliary_verbs_be_do", "present_continuous_a1", "there_is_are", "present_simple_vs_continuous", "present_continuous_a2"] },
    { label: "Past and perfect tenses", topics: ["past_simple", "irregular_verbs", "used_to_past", "present_perfect_vs_past_simple", "present_perfect", "past_continuous", "past_perfect", "get_used_to", "present_perfect_continuous"] },
    { label: "The future", topics: ["present_continuous_plans", "future_will_going_to", "future_continuous", "future_perfect", "future_in_past", "predictions_impressions"] },
    { label: "Modals and conditionals", topics: ["can_cant", "modals_obligation", "modals_possibility", "zero_conditional", "first_conditional", "modal_verbs", "second_conditional", "past_modals_deduction", "third_conditional", "wish_if_only", "mixed_conditionals"] },
    { label: "Questions and word order", topics: ["basic_word_order", "making_questions", "question_tags", "subject_object_questions", "so_neither", "embedded_questions", "inversion", "cleft_sentences"] },
    { label: "Passive and reported speech", topics: ["reported_speech", "passive_simple", "passive_complex", "passive_reporting_structures"] },
    { label: "Verb patterns", topics: ["understanding_get", "phrasal_verbs", "prefer_rather", "dependent_prepositions", "gerunds", "gerunds_infinitives", "causative_verbs"] },
    { label: "Joining ideas", topics: ["conjunctions", "relative_clauses", "clauses_of_reason", "clauses_of_purpose", "clauses_of_contrast"] },
    { label: "Adjectives, adverbs and comparing", topics: ["comparatives", "superlatives", "comparatives_superlatives", "equatives_non_equatives", "double_comparatives", "ed_ing_adjectives", "adverbs", "intensifiers_so_such_enough"] },
    { label: "Nouns, articles and quantity", topics: ["possessive_adjectives_pronouns", "possessive_s", "too_much_many", "quantifiers", "articles", "indefinite_pronouns"] },
    { label: "Time and place", topics: ["days_dates_prepositions_time", "what_time_is_it", "prepositions_place"] },
  ],
  vocabulary: [
    { label: "People", topics: ["introducing_others", "family_members", "appearance", "clothes", "personality", "feelings"] },
    { label: "Everyday life", topics: ["numbers_and_colours", "what_do_you_do", "likes_dislikes", "hobbies", "sports_do_go_play", "weather_temperature_seasons", "house_objects_rooms_there_is_are", "giving_directions", "ordering_food", "health_and_body", "describing_locations"] },
    { label: "Useful phrases", topics: ["greetings_introductions", "telling_stories", "invitations", "making_suggestions", "making_excuses", "giving_opinions", "agreeing_disagreeing", "asking_for_clarification", "persuading_disagreeing_advanced"] },
    { label: "Words and idioms", topics: ["common_idioms", "extreme_adjectives", "prefixes_suffixes_adjectives", "advanced_idioms_expressions", "advanced_vocabulary"] },
    { label: "Work and data", topics: ["workplace_professional_vocabulary", "describing_trends_data", "business_professional_vocabulary"] },
  ],
  theme: [
    { label: "Daily life and free time", topics: ["daily_routines_frequency", "daily_life_a2", "free_time_a2", "my_town_city", "food_and_eating", "money_and_shopping", "free_time_hobbies", "travel_and_holidays", "sport_and_fitness", "reading", "city_vs_country", "arts_and_entertainment"] },
    { label: "People and relationships", topics: ["friends_and_family", "relationships_and_socialising", "cultural_differences", "relationships_modern_life", "memory_mind_psychology"] },
    { label: "Work and study", topics: ["school_and_study", "learning_language", "career_choices", "working_from_home", "time_management", "work_life_balance", "success_motivation", "education_systems", "future_of_work"] },
    { label: "The world today", topics: ["social_media", "technology_daily_life", "money_and_economy", "crime_and_law", "climate_change", "media_misinformation", "health_healthcare_systems", "crime_and_justice"] },
  ],
};

export const focusOf = (t: LearnTopic) => t.meta.focus ?? "grammar";

// The topics of one level and focus in their groups, in teaching order, without empty groups.
export function groupTopics(level: string, focus: string): { label: string; topics: LearnTopic[] }[] {
  const all = LESSON_TOPICS.filter(t => t.meta.level === level && focusOf(t) === focus).sort((a, b) => (a.meta.order ?? 999) - (b.meta.order ?? 999));
  const groups = (TOPIC_GROUPS[focus] ?? []).map(g => ({ label: g.label, topics: all.filter(t => g.topics.includes(t.id)) }));
  const placed = new Set(groups.flatMap(g => g.topics));
  return [...groups, { label: "More", topics: all.filter(t => !placed.has(t)) }].filter(g => g.topics.length > 0);
}
export const focusesOf = (level: string) => FOCUS_ORDER.filter(f => LESSON_TOPICS.some(t => t.meta.level === level && focusOf(t) === f));
