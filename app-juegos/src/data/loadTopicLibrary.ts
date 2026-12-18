// The one way the app loads TOPIC_LIBRARY (the ~5MB question bank in topics.ts). It stays a dynamic
// import() so the bank is only downloaded when a game or practice round actually starts.
//
// Why this wrapper exists: when that download fails (a slow or dropped phone connection, or a tab
// left open across a deploy), Vite fires "vite:preloadError" and main.tsx's listener calls
// event.preventDefault() and reloads the page. Once the default is prevented, Vite's import helper
// does not throw: the import() resolves to undefined instead of the module. Destructuring that
// ("const { TOPIC_LIBRARY } = await import(...)") then threw "Cannot destructure property
// 'TOPIC_LIBRARY' ... as it is undefined", seen live in Sentry on /practice (Android Chrome,
// Dec 18 2026) a split second before the reload. Here an undefined module means the page is already
// reloading, so we wait for that instead of throwing.
export async function loadTopicLibrary() {
  const mod = (await import("./topics")) as typeof import("./topics") | undefined;
  if (!mod) return new Promise<never>(() => {});
  return mod.TOPIC_LIBRARY;
}
