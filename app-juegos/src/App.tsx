import { useEffect, useRef, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import LessonGamesGenerator from './LessonGamesGenerator';
import { AuthScreen, hasPendingLinkProblem } from './components/shared/AuthScreen';
import { AuthPromptModal } from './components/shared/AuthPromptModal';
import { ResetPasswordScreen } from './components/shared/ResetPasswordScreen';
import { PhoneJoinScreen } from './components/phone/PhoneJoinScreen';
import { ClassJoinScreen } from './components/shared/ClassJoinScreen';
import { JoinGameScreen } from './components/shared/JoinGameScreen';
import { useAuth } from './hooks/useAuth';
import { capturePendingJoinCode, clearPendingJoinCode } from './lib/pendingJoin';
import { forgetStudentSide, hadStudentAccount, logOutStudent, rememberStudentSide } from './lib/studentSide';
import { supabase, isSupabaseConfigured } from './lib/supabaseClient';
import { getProfile, setMarketingOptIn, takePendingMarketingOptIn, takePendingSignupRole, chooseRole, updateProfile } from './lib/profile';
import { getSubscription, FREE_SUBSCRIPTION } from './lib/subscription';
import { DEFAULT_THEME, getTheme, type Theme } from './data/themes';
import { PlanIntroScreen } from './components/shared/PlanIntroScreen';
import { WelcomeIntroScreen } from './components/shared/WelcomeIntroScreen';
import { PrivacyPolicyScreen } from './components/shared/PrivacyPolicyScreen';
import { TermsOfServiceScreen } from './components/shared/TermsOfServiceScreen';
import { OurStoryScreen } from './components/shared/OurStoryScreen';
import { PublicLearnIndexScreen } from './components/shared/PublicLearnIndexScreen';
import { WorksheetsScreen } from './components/shared/WorksheetsScreen';
import { PublicLearnLessonScreen } from './components/shared/PublicLearnLessonScreen';
import { PracticeScreen } from './components/shared/PracticeScreen';
import { SoloScreen } from './components/solo/SoloScreen';
import { RoleChooserScreen } from './components/shared/RoleChooserScreen';
import { StudentHome } from './components/student/StudentHome';
import { StudentLanding } from './components/student/StudentLanding';
import { PhoneFrontDoor } from './components/shared/PhoneFrontDoor';
import { TeacherPhoneHome } from './components/teacher/TeacherPhoneHome';
import { AdminScreen } from './components/shared/AdminScreen';
import { StudentAccountsPausedScreen } from './components/shared/StudentAccountsPausedScreen';
import { FREE_LAUNCH_ALL_PREMIUM, STUDENT_ACCOUNTS_PAUSED } from './data/constants';
import { Icon } from './components/shared/Icon';
import { isMusicEnabled, setMusicEnabled, onMusicEnabledChange, stopMusic } from './lib/music';

// Width-based, not user-agent sniffing (fragile/spoofable, and already has one narrow legitimate
// use elsewhere for a different purpose — see AuthScreen.tsx's isInAppBrowser) — same ~768px
// phone/tablet boundary used for responsive layout throughout the app. This decides which
// EXPERIENCE someone gets once, not a live-resizing layout concern, so it doesn't track resizes.
//
// Width alone isn't enough, though: a teacher running two windows side by side on a normal
// desktop monitor can easily end up under 768px in one of them, and got wrongly shown the
// phone-paused screen as a result. Requiring a coarse (touch) primary pointer alongside the width
// check filters that out — a mouse/trackpad-driven window reports "fine" regardless of how narrow
// it is, while an actual phone or tablet reports "coarse". Still not user-agent sniffing; this is
// a real hardware-capability media feature, not a spoofable string.
function isPhoneWidth(): boolean {
  return window.innerWidth < 768 && window.matchMedia("(pointer: coarse)").matches;
}

function ConfigErrorScreen() {
  return (
    <div style={{ minHeight: '100vh', background: '#1E1B4B', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '32px 20px', fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      <div style={{ maxWidth: '440px', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '20px', padding: '28px 24px', color: 'white' }}>
        <Icon name="warning" size={32} color="#FCD34D" style={{ marginBottom: '10px' }} />
        <h2 style={{ margin: '0 0 10px', fontSize: '18px', fontWeight: 900 }}>Missing configuration</h2>
        <p style={{ fontSize: '14px', lineHeight: 1.6, color: '#C4B5FD', margin: 0 }}>
          This deployment is missing <code style={{ background: 'rgba(0,0,0,0.3)', padding: '2px 5px', borderRadius: '4px' }}>VITE_SUPABASE_URL</code> and/or{' '}
          <code style={{ background: 'rgba(0,0,0,0.3)', padding: '2px 5px', borderRadius: '4px' }}>VITE_SUPABASE_ANON_KEY</code>.
          Add them in your hosting provider's environment variable settings, then redeploy — adding
          them alone isn't enough, since these values are baked in at build time.
        </p>
      </div>
    </div>
  );
}

// Deliberately NOT position:fixed — an earlier version floated this over everything, which
// meant it sat on top of (and blocked) LessonGamesGenerator's own top-right button row (Save
// Progress/Fullscreen/End Game) whenever a game was in progress. A plain top strip in normal
// document flow just pushes the rest of the page down instead, so it can never overlap anything
// regardless of which screen is showing.
function StatusBadge({ children, action, onAction, theme, isAdmin, hideMusicButton }: { children: React.ReactNode; action: string; onAction: () => void; theme: Theme; isAdmin?: boolean; hideMusicButton?: boolean }) {
  // The one spot rendered on every logged-in screen, so it's the only place a persistent
  // background-music mute control can live — the per-game sound toggle in LessonGamesGenerator's
  // game header only covers the actual game screen, but music now plays everywhere. During actual
  // gameplay LessonGamesGenerator's own top bar shows its own Music button right next to Sound
  // Effects, so hideMusicButton suppresses this one then — otherwise two Music buttons would be
  // on screen (stacked, not side by side) at once, controlling the exact same toggle.
  const [musicOn, setMusicOnState] = useState(isMusicEnabled);
  useEffect(() => onMusicEnabledChange(setMusicOnState), []);

  return (
    <div
      // "learn-no-print" is a global class defined in LearnScreen.tsx's injected print
      // stylesheet — hides this bar (and anything else tagged with it) whenever a Learn
      // lesson is printed, since it's chrome, not part of the handout.
      className="learn-no-print"
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px',
        background: theme.heroBg[0], padding: '6px 14px',
        fontFamily: "'Segoe UI',system-ui,sans-serif",
      }}
    >
      <span style={{ color: 'white', fontSize: '12px', fontWeight: 700, fontFamily: theme.headingFont }}>{children}</span>
      {isAdmin && (
        <button
          onClick={() => { window.location.pathname = '/admin'; }}
          title="Admin panel"
          style={{
            background: 'rgba(255,255,255,0.15)', color: 'white', border: 'none',
            borderRadius: '14px', padding: '6px 12px', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
            fontFamily: theme.headingFont,
          }}
        >
          Admin
        </button>
      )}
      {!hideMusicButton && (
        <button
          onClick={() => setMusicEnabled(!musicOn)}
          title={musicOn ? 'Music is on — click to mute background music' : 'Music is off — click to play background music'}
          style={{
            background: musicOn ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.15)', color: 'white', border: 'none',
            borderRadius: '14px', padding: '6px 12px', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
            display: 'inline-flex', alignItems: 'center', gap: '5px', fontFamily: theme.headingFont,
          }}
        >
          <Icon name={musicOn ? 'musicOn' : 'musicOff'} size={13} /> Music
        </button>
      )}
      <button
        onClick={onAction}
        style={{
          background: 'rgba(255,255,255,0.15)', color: 'white', border: 'none',
          borderRadius: '14px', padding: '6px 12px', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
          fontFamily: theme.headingFont,
        }}
      >
        {action}
      </button>
    </div>
  );
}

// The anonymous-explore counterpart to StatusBadge above — someone who wants to log in right
// away rather than explore first previously had no direct way to: the only path in was hitting an
// account-gated action first (Start a Game, My Classes, ...) to trigger requireAuth indirectly.
// Same non-fixed positioning reasoning as StatusBadge (never overlaps a game's own top bar).
function AnonymousTopBar({ theme, onLogIn }: { theme: Theme; onLogIn: () => void }) {
  return (
    <div
      className="learn-no-print"
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        background: theme.heroBg[0], padding: '6px 14px',
        fontFamily: "'Segoe UI',system-ui,sans-serif",
      }}
    >
      {/* Students have their own front page (/students); this is the way there from the teacher site. */}
      {/* The GitHub Pages copy lives under a subpath with no page fallback, so /students only works on the main site. */}
      {import.meta.env.BASE_URL === '/' && (
        <a href="/students" style={{ color: 'rgba(255,255,255,0.85)', fontSize: '12px', fontWeight: 700, textDecoration: 'none' }}>
          Student? Start here
        </a>
      )}
      <button
        onClick={onLogIn}
        style={{
          background: 'rgba(255,255,255,0.15)', color: 'white', border: 'none',
          borderRadius: '14px', padding: '6px 12px', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
          fontFamily: theme.headingFont,
        }}
      >
        Log In
      </button>
    </div>
  );
}

function App() {
  // Public, static, no-auth-required legal pages — linked from the Google OAuth consent screen
  // (and generally required for a public app to have). No client-side router exists in this app
  // (every other screen is state-driven, not URL-driven), so this is a plain pathname check ahead
  // of everything else, same spirit as the ?join= check below but for a real path instead of a
  // query param. Vercel's vercel.json rewrites every path to "/", so these two components are what
  // actually make "/privacy" and "/terms" resolve to real content rather than the app shell.
  if (window.location.pathname === '/privacy') return <PrivacyPolicyScreen />;
  if (window.location.pathname === '/terms') return <TermsOfServiceScreen />;
  if (window.location.pathname === '/about') return <OurStoryScreen />;
  // Public, no-login Learn pages — same pathname-check pattern as the two above, so they render
  // (and are Google-indexable) with no dependency on Supabase/auth state. /learn/<id> is a prefix
  // match (not exact) so it can carry the topic id as the rest of the path; an id that doesn't
  // resolve to a real lesson is handled inside PublicLearnLessonScreen itself (a real "not found"
  // page, not a silent redirect).
  if (window.location.pathname === '/worksheets') return <><WorksheetsScreen /><Analytics /></>;
  if (window.location.pathname === '/learn') return <PublicLearnIndexScreen />;
  if (window.location.pathname.startsWith('/learn/')) {
    return <PublicLearnLessonScreen topicId={window.location.pathname.slice('/learn/'.length)} />;
  }
  // Public, no-login solo practice quiz — same pathname-check pattern as /learn above, so it needs
  // no Supabase/auth state either. A single screen (no /practice/<id> sub-routes) since a practice
  // session isn't standalone shareable content the way a /learn/<id> lesson page is.
  if (window.location.pathname === '/practice') return <PracticeScreen />;
  // Solo versions of the classroom games, also open to everyone.
  if (window.location.pathname === '/play') return <><SoloScreen /><Analytics /></>;
  // Where a student types the game code when they can't scan it (PhoneJoinPanel sends them here).
  if (window.location.pathname === '/join') return <><JoinGameScreen /><Analytics /></>;
  if (!isSupabaseConfigured) return <ConfigErrorScreen />;
  const searchParams = new URLSearchParams(window.location.search);
  // A separate param (not `join=&game=class`) deliberately — `gameParam` below has a silent
  // fallback-to-Auction default for any unrecognized value (kept for old shared Auction links with
  // no `game` param at all), and a class-join shouldn't inherit that footgun. ClassJoinScreen also
  // has to dynamically swap which per-game channel it's driving over its lifetime, something
  // PhoneJoinScreen is architecturally locked against — a fundamentally different render target,
  // not just another value in that same ternary chain.
  const classJoinCode = searchParams.get('classJoin');
  if (classJoinCode) {
    return (
      <>
        <ClassJoinScreen code={classJoinCode} />
        <Analytics />
      </>
    );
  }
  // Students joining a phone-controlled game (see AuctionGame.tsx / SpyAmongUsGame.tsx /
  // WordWhackGame.tsx / HotSeatGame.tsx's "Play on Phones" mode) have no teacher account — this
  // has to branch *before* AuthenticatedApp/useAuth ever runs, unlike the Stripe checkout-redirect
  // param below (which intentionally runs inside the authenticated tree). Deliberately not
  // scrubbed from the URL the way that one is: PhoneJoinScreen re-reads it on every mount, and it
  // needs to survive a phone-side refresh to auto-rejoin. `game` defaults to 'auction' so existing/
  // already-shared Auction join links (from before this param existed) keep working unchanged.
  const joinCode = searchParams.get('join');
  const gameParam = searchParams.get('game');
  const joinGame = gameParam === 'spy' ? 'spy' : gameParam === 'whack' ? 'whack' : gameParam === 'hotseat' ? 'hotseat' : gameParam === 'orderup' ? 'orderup' : gameParam === 'racetrack' ? 'racetrack' : gameParam === 'hill' ? 'hill' : gameParam === 'bounty' ? 'bounty' : gameParam === 'relay' ? 'relay' : gameParam === 'rocket' ? 'rocket' : 'auction';
  if (joinCode) {
    return (
      <>
        <PhoneJoinScreen code={joinCode} game={joinGame} />
        <Analytics />
      </>
    );
  }
  return (
    <>
      <AuthenticatedApp />
      <Analytics />
    </>
  );
}

function AuthenticatedApp() {
  const { session, loading, passwordRecovery, clearPasswordRecovery } = useAuth();
  // The single source of truth for the teacher's chosen accent theme — fetched here (not inside
  // LessonGamesGenerator) so the top status bar can use it too, not just the screens below it.
  const [theme, setTheme] = useState<Theme>(DEFAULT_THEME);
  // Same pattern for billing state — defaults to the free tier until the real row loads (or
  // forever, for a teacher who's never subscribed), so every screen can read it immediately
  // without null-checking.
  const [subscription, setSubscription] = useState(FREE_SUBSCRIPTION);
  // Optimistic default of "already seen" so returning teachers keep the app's instant-load feel
  // (no blocking wait on the profile fetch below) — only a brand-new signup, whose real profile
  // row was just created with the column's false default, ever flips this to false and sees
  // PlanIntroScreen. One-time flash of the welcome screen for that case is an acceptable tradeoff.
  const [planIntroSeen, setPlanIntroSeen] = useState(true);
  // Set only when the welcome screen's "Explore Learn" button is used — passed through to
  // LessonGamesGenerator as a one-time initial-screen override, same idea as checkoutRedirect
  // below (both only ever matter on the very first render after this gate clears).
  const [initialScreen, setInitialScreen] = useState<'learn' | null>(null);
  // True only while LessonGamesGenerator's own internal screen state is "game" — lets StatusBadge
  // hide its Music button during gameplay, since the game's own top bar has its own Music button
  // right next to Sound Effects there. Keeps exactly one Music button on screen at any given time.
  const [inGameScreen, setInGameScreen] = useState(false);
  // A teacher's shared class link ("/?joinClass=CODE"): parked in sessionStorage and stripped from the
  // address before any screen renders, so the code survives logging in or signing up and then
  // prefills the student home's "Join a class" form (see lib/pendingJoin.ts). Teachers ignore it.
  // The return value only matters for deciding (just below) whether a signed-out visitor sees
  // AuthScreen's own "you're joining a class" notice instead of the anonymous-explore flow.
  const [pendingJoinCode] = useState(() => capturePendingJoinCode());
  // Stripe's checkout success/cancel URLs redirect back to "/?checkout=success|cancel" — read
  // that once on load, then strip it from the URL so a refresh doesn't re-trigger it.
  const [checkoutRedirect] = useState<'success' | 'cancel' | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const value = params.get('checkout');
    if (value === 'success' || value === 'cancel') {
      window.history.replaceState({}, '', window.location.pathname);
      return value;
    }
    return null;
  });

  // Whether this account is a teacher or a student, and whether it has answered that question yet.
  // null = the profile hasn't loaded, so nothing role-specific renders (a student never gets a
  // flash of the teacher app). Keyed on the user id, not the session object, so a token refresh
  // doesn't put the loading splash back up. A profile with no role columns at all (a database
  // without the student_accounts migration) falls back to today's behavior: an already-decided
  // teacher. A genuinely FAILED fetch (bad connection, server error) is different and does NOT get
  // that same fallback — silently guessing "teacher" there would drop a student with a flaky
  // connection into the full teacher app with no indication anything went wrong. See roleLoadError.
  const userId = session?.user.id ?? null;
  const [roleInfo, setRoleInfo] = useState<{ role: 'teacher' | 'student'; chosen: boolean } | null>(null);
  // Gates the hidden /admin panel — true only for the app owner's own account (see the
  // admin_access migration). Fetched in the same getProfile() call as role/chosen above rather
  // than a second request; defaults to false on a database that doesn't have the column yet, or
  // while roleLoadError is true.
  const [isAdmin, setIsAdmin] = useState(false);
  // True only when the profile fetch itself failed — drives a real retry screen instead of a
  // silent role guess. Bumping roleReloadKey re-runs the effect below for the "Try again" button.
  const [roleLoadError, setRoleLoadError] = useState(false);
  const [roleReloadKey, setRoleReloadKey] = useState(0);
  useEffect(() => {
    if (!userId) { setRoleInfo(null); setIsAdmin(false); setRoleLoadError(false); return; }
    let cancelled = false;
    setRoleLoadError(false);
    getProfile()
      .then(p => {
        if (cancelled) return;
        // A student who signed up from a student page already said what they are: record it now and
        // go straight to their home, never showing the teacher/student question.
        if (p.role_chosen === false && !cameFromAnonymousExplore && takePendingSignupRole() === 'student') {
          chooseRole('student')
            .then(() => { if (!cancelled) { setRoleInfo({ role: 'student', chosen: true }); setIsAdmin(p.is_admin ?? false); } })
            .catch(() => { if (!cancelled) { setRoleInfo({ role: p.role ?? 'teacher', chosen: false }); setIsAdmin(p.is_admin ?? false); } });
          return;
        }
        setRoleInfo({ role: p.role ?? 'teacher', chosen: p.role_chosen ?? true });
        setIsAdmin(p.is_admin ?? false);
        // The real fetch landed — hand off from the optimistic "treat as an already-set-up
        // teacher" override (see cameFromAnonymousExplore below) to whatever this account
        // actually is, same as any other login. For a genuinely BRAND NEW signup (the only
        // case `role_chosen`/`has_completed_plan_intro` are ever false) reached through that
        // flow, persist the same override server-side too — they already got a real tour of
        // the app by exploring it, not the canned one, so the role-chooser/welcome-intro
        // screens must never show up on a LATER visit just because this session's one-time
        // override has already cleared by then.
        if (cameFromAnonymousExplore) {
          if (!p.role_chosen) chooseRole('teacher').catch(() => {});
          if (!p.has_completed_plan_intro) updateProfile({ hasCompletedPlanIntro: true }).catch(() => {});
        }
        setCameFromAnonymousExplore(false);
      })
      .catch(() => { if (!cancelled) setRoleLoadError(true); });
    return () => { cancelled = true; };
  }, [userId, roleReloadKey]);

  // The login moment for someone who was exploring ClassCade with no account yet (see the `!session`
  // branch below and LessonGamesGenerator's own isAnonymous/onRequireAuth props) — set the instant
  // they hit something that actually needs an account (starting a real game, My Classes, etc.), and
  // cleared once either: they sign in and the real roleInfo fetch above lands, or they close the
  // modal without finishing. `resume` is the action that was waiting on it (e.g. "now actually call
  // startGame(mode)") — run once, right after `session` appears, then discarded.
  const [authPromptReason, setAuthPromptReason] = useState<string | null>(null);
  const authPromptResumeRef = useRef<(() => void) | null>(null);
  const [cameFromAnonymousExplore, setCameFromAnonymousExplore] = useState(false);
  // Logged-out student front door (see the `!session` branch below): `showStudentAuth` is its
  // Log in / Sign up page, `teacherSiteOnPhone` is a teacher choosing the full site on a phone.
  const [showStudentAuth, setShowStudentAuth] = useState(false);
  const [teacherSiteOnPhone, setTeacherSiteOnPhone] = useState(false);
  // On a phone the first screen asks "teacher or student?" instead of guessing from the device.
  const [phoneStudentChosen, setPhoneStudentChosen] = useState(false);
  // A teacher on a phone gets the stripped-down TeacherPhoneHome; "Use the full site" turns that off
  // for the rest of this browser tab.
  const [fullSiteOnPhone, setFullSiteOnPhone] = useState(() => { try { return sessionStorage.getItem('classcade.fullSiteOnPhone') === '1'; } catch { return false; } });
  const useFullSiteOnPhone = () => { try { sessionStorage.setItem('classcade.fullSiteOnPhone', '1'); } catch { /* private mode */ } setFullSiteOnPhone(true); };
  // Someone already signed in who opens /students just gets their own home at "/".
  useEffect(() => {
    if (session && window.location.pathname === '/students') window.history.replaceState(null, '', '/');
  }, [session]);
  // The shared pages (Learn, quiz, games) go "back" to the side someone came from (see lib/studentSide).
  useEffect(() => {
    if (roleInfo?.chosen) { if (roleInfo.role === 'student') rememberStudentSide('account'); else forgetStudentSide(); }
    else if (!loading && !session && window.location.pathname === '/join') rememberStudentSide();
    else if (!loading && !session && window.location.pathname === '/' && !isPhoneWidth() && !hadStudentAccount()) forgetStudentSide();
  }, [roleInfo, loading, session]);
  const requireAuth = (reason: string, resume: () => void) => {
    authPromptResumeRef.current = resume;
    setCameFromAnonymousExplore(true);
    setAuthPromptReason(reason);
  };
  useEffect(() => {
    if (!session || !authPromptResumeRef.current) return;
    const resume = authPromptResumeRef.current;
    authPromptResumeRef.current = null;
    setAuthPromptReason(null);
    resume();
  }, [session]);

  useEffect(() => {
    if (!session) {
      // Nothing else ever silences the music on its own here — the AuthScreen/MarketingLanding
      // shown below never calls into lib/music at all, so without this, music started while
      // logged in would just keep looping straight through a Log Out (or a session expiring).
      stopMusic();
      return;
    }
    getProfile().then(p => {
      setTheme(getTheme(p.theme_id));
      setPlanIntroSeen(p.has_completed_plan_intro);
      // Every teacher is on the monthly-update list by default (owner, 2026-11-15): an account that
      // has never been set (a brand-new sign-up, Google included) is added here once. Unsubscribing
      // (email link or My Profile) sets marketing_prompt_seen too, so it is never re-added.
      takePendingMarketingOptIn();
      if (p.marketing_prompt_seen === false && p.role !== "student") setMarketingOptIn(true).catch(() => {});
    }).catch(() => {});
    getSubscription().then(setSubscription).catch(() => {});
  }, [session]);

  // STUDENT_ACCOUNTS_PAUSED: see its own comment in data/constants.ts. Checked before `loading`/
  // `session` even resolve (window.innerWidth is available synchronously, no fetch needed) so a
  // phone visitor never sees a flash of AuthScreen or the real app first — this applies regardless
  // of login state or role, including the owner's own teacher account on their own phone.
  if (STUDENT_ACCOUNTS_PAUSED && isPhoneWidth()) {
    return <StudentAccountsPausedScreen />;
  }

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', background: '#1E1B4B', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: 'white', fontFamily: "'Segoe UI',system-ui,sans-serif", fontSize: '16px' }}>Loading…</div>
      </div>
    );
  }

  if (!session) {
    // Two circumstances need AuthScreen's own full-page treatment, not a games menu: someone who
    // followed a dead/expired confirmation link (they need that explanation before anything else),
    // and someone following a teacher's "/?joinClass=CODE" link (they need to be told to log in/
    // sign up with a STUDENT account to continue — a teacher-facing games menu would just confuse
    // that moment). Everyone else gets the real explore-before-login flow below.
    if (hasPendingLinkProblem()) return <AuthScreen studentMode={pendingJoinCode !== null} />;
    // studentMode: whoever opens a class link is a student, so they sign up as one (no teacher emails,
    // no teacher/student question).
    if (pendingJoinCode !== null) {
      return <AuthScreen studentMode onBack={() => { clearPendingJoinCode(); window.location.assign('/students'); }} />;
    }
    // Students have their own front page: it IS the home page on a phone, and lives at /students on
    // any device (the teacher site links to it). Teachers get the games homepage instead, on a phone
    // too, through the link at the bottom of the student page.
    if (showStudentAuth) {
      return <AuthScreen studentMode onBack={() => setShowStudentAuth(false)} />;
    }
    if (window.location.pathname !== '/students' && isPhoneWidth() && !teacherSiteOnPhone && !phoneStudentChosen) {
      return (
        <>
          <PhoneFrontDoor
            onTeacher={() => { forgetStudentSide(); setTeacherSiteOnPhone(true); }}
            onStudent={() => { window.history.replaceState(null, '', '/students'); setPhoneStudentChosen(true); }}
          />
          <Analytics />
        </>
      );
    }
    // A student whose login has run out opens the home page: their own front page, not the teacher one.
    const studentCameBack = window.location.pathname === '/' && window.location.search === '' && !teacherSiteOnPhone && hadStudentAccount();
    if (window.location.pathname === '/students' || studentCameBack || (isPhoneWidth() && !teacherSiteOnPhone)) {
      return (
        <>
          <StudentLanding
            onAuth={() => setShowStudentAuth(true)}
            onTeacherSite={() => { forgetStudentSide(); window.history.replaceState(null, '', '/'); setTeacherSiteOnPhone(true); }}
          />
          <Analytics />
        </>
      );
    }
    if (teacherSiteOnPhone && isPhoneWidth() && !fullSiteOnPhone) {
      return (
        <div>
          <TeacherPhoneHome
            email={null} theme={DEFAULT_THEME} onThemeChange={() => {}}
            subscription={FREE_SUBSCRIPTION} onSubscriptionChange={() => {}}
            onLogin={() => requireAuth("to your account", () => {})} onLogout={() => {}} onFullSite={useFullSiteOnPhone}
          />
          {authPromptReason && <AuthPromptModal reason={authPromptReason} onClose={() => { authPromptResumeRef.current = null; setAuthPromptReason(null); }} />}
          <Analytics />
        </div>
      );
    }
    // The real app, not a marketing mockup — welcome/topic-select/team-setup/game-select all work
    // with no account at all (see LessonGamesGenerator's isAnonymous prop); requireAuth is the one
    // choke point that turns "exploring" into "needs an account" (starting a real game, My Classes,
    // My Profile, Billing, saving/resuming a class — see its own call sites in that file). Someone
    // who wants to log in directly rather than explore first can do that two ways: the AnonymousTopBar
    // "Log In" button right above (the direct path), or clicking any account-only nav button further
    // down, which opens the exact same modal indirectly, on the way to whatever they actually clicked.
    return (
      <div>
        <AnonymousTopBar theme={DEFAULT_THEME} onLogIn={() => requireAuth("to your account", () => {})} />
        <LessonGamesGenerator
          key="lgg"
          theme={DEFAULT_THEME} onThemeChange={() => {}}
          subscription={FREE_SUBSCRIPTION} onSubscriptionChange={() => {}}
          checkoutRedirect={null}
          initialScreen={null}
          role="teacher"
          isAnonymous
          onRequireAuth={requireAuth}
          onGameScreenChange={setInGameScreen}
        />
        {authPromptReason && <AuthPromptModal reason={authPromptReason} onClose={() => { authPromptResumeRef.current = null; setAuthPromptReason(null); }} />}
      </div>
    );
  }

  // A recovery-link session — parked here before role/plan/app state matters at all, since the
  // point of this session is only to let them set a new password, not to use the app yet.
  if (passwordRecovery) {
    return <ResetPasswordScreen onDone={clearPasswordRecovery} />;
  }

  // Optimistic stand-in while `cameFromAnonymousExplore` is still true (see its own declaration) —
  // lets every gate below this fall straight through into the real app on the SAME render `session`
  // first appears, instead of one or more renders of Loading/RoleChooser/PlanIntro in between, each
  // of which would unmount the LessonGamesGenerator instance above and lose the game/topic/teams
  // state it was already holding onto.
  const effectiveRoleInfo = cameFromAnonymousExplore ? { role: 'teacher' as const, chosen: true } : roleInfo;
  const effectivePlanIntroSeen = cameFromAnonymousExplore || planIntroSeen;

  if (!effectiveRoleInfo) {
    return (
      <div style={{ minHeight: '100vh', background: '#1E1B4B', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '14px', padding: '20px', textAlign: 'center' }}>
        <div style={{ color: 'white', fontFamily: "'Segoe UI',system-ui,sans-serif", fontSize: '16px' }}>
          {roleLoadError ? "Couldn't load your account — check your connection." : "Loading…"}
        </div>
        {roleLoadError && (
          <button
            onClick={() => setRoleReloadKey(k => k + 1)}
            style={{ background: 'white', color: '#1E1B4B', border: 'none', borderRadius: '10px', padding: '10px 20px', fontWeight: 800, cursor: 'pointer', fontFamily: "'Segoe UI',system-ui,sans-serif", fontSize: '14px' }}
          >
            Try again
          </button>
        )}
      </div>
    );
  }

  // A hidden, non-linked route — falls through silently (no hint the route exists) for anyone
  // whose profile isn't flagged is_admin, same "just don't render it" gate as everywhere else here.
  if (window.location.pathname === '/admin' && isAdmin) {
    return <AdminScreen userEmail={session.user.email ?? null} onExit={() => { window.location.pathname = '/'; }} />;
  }

  // STUDENT_ACCOUNTS_PAUSED, the computer-side half (the phone-width check above already caught
  // every phone visitor regardless of role). While paused, every account — brand new, existing
  // teacher, or existing student — just falls straight through to the normal teacher app below,
  // no matter what `roleInfo` says. Deliberately does NOT write anything to `profiles.role`: an
  // existing student-role account stays 'student' in the database untouched (per the owner's
  // explicit instruction — "they can stay student"), it just isn't acted on while paused. Flipping
  // the flag back to false instantly restores the real chooser/StudentHome branch below with no
  // further changes needed here — BUT: the owner wants every account re-asked for its role one
  // more time when that happens ("we can ask every account again one more time"), not just
  // resumed silently. This flip alone does NOT do that — it only skips the chooser for accounts
  // that already have `role_chosen=true`. Raise this with the owner before actually flipping the
  // flag back; a real fix needs a separate re-prompt step (e.g. a `role_reconfirmed_at` column, or
  // resetting `role_chosen=false` for every account) rather than guessing at one here.
  if (!STUDENT_ACCOUNTS_PAUSED && (!effectiveRoleInfo.chosen || effectiveRoleInfo.role === 'student')) {
    return (
      <div>
        <StatusBadge action="Log Out" onAction={() => (effectiveRoleInfo.chosen ? logOutStudent() : void supabase.auth.signOut())} theme={theme} isAdmin={isAdmin}>
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#22C55E', display: 'inline-block', marginRight: '6px' }} />
          Logged in as {session.user.email}
        </StatusBadge>
        {!effectiveRoleInfo.chosen ? (
          <RoleChooserScreen onChosen={role => setRoleInfo({ role, chosen: true })} />
        ) : (
          <StudentHome onSwitchToTeacher={() => window.location.reload()} />
        )}
      </div>
    );
  }

  // See FREE_LAUNCH_ALL_PREMIUM's comment in data/constants.ts — while it's on, this same
  // has_completed_plan_intro gate shows a lightweight "how this works" welcome screen instead of
  // the real plan-choice screen, since there's no billing decision to make right now. Swaps back
  // to PlanIntroScreen automatically once billing is turned on — no change needed here then.
  if (!effectivePlanIntroSeen) {
    return (
      <div>
        <StatusBadge action="Log Out" onAction={() => supabase.auth.signOut()} theme={theme} isAdmin={isAdmin}>
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#22C55E', display: 'inline-block', marginRight: '6px' }} />
          Logged in as {session.user.email}
        </StatusBadge>
        {FREE_LAUNCH_ALL_PREMIUM ? (
          <WelcomeIntroScreen theme={theme} onDismiss={goTo => { setInitialScreen(goTo ?? null); setPlanIntroSeen(true); }} />
        ) : (
          <PlanIntroScreen theme={theme} onSubscriptionChange={setSubscription} onDismiss={() => setPlanIntroSeen(true)} />
        )}
      </div>
    );
  }

  // A logged-in teacher on a phone gets the stripped-down home (unless they chose the full site, or
  // are mid-way through a checkout return / a deep link into a specific screen).
  if (effectiveRoleInfo.role === 'teacher' && isPhoneWidth() && !fullSiteOnPhone && !initialScreen) {
    return (
      <div>
        <TeacherPhoneHome
          email={session.user.email ?? ''} theme={theme} onThemeChange={setTheme}
          subscription={subscription} onSubscriptionChange={setSubscription}
          checkoutReturn={checkoutRedirect}
          onLogin={() => {}} onLogout={() => supabase.auth.signOut()} onFullSite={useFullSiteOnPhone}
        />
      </div>
    );
  }

  return (
    <div>
      <StatusBadge action="Log Out" onAction={() => supabase.auth.signOut()} theme={theme} isAdmin={isAdmin} hideMusicButton={inGameScreen}>
        <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#22C55E', display: 'inline-block', marginRight: '6px' }} />
        Logged in as {session.user.email}
      </StatusBadge>
      <LessonGamesGenerator
        key="lgg"
        theme={theme} onThemeChange={setTheme}
        subscription={subscription} onSubscriptionChange={setSubscription}
        checkoutRedirect={checkoutRedirect}
        initialScreen={initialScreen}
        role={effectiveRoleInfo.role}
        user={session.user}
        onGameScreenChange={setInGameScreen}
      />
    </div>
  );
}

export default App;