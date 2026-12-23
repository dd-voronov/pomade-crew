import { type ReactElement, type ReactNode, useId, useState } from "react";

import type { AccountState } from "../../engine/api";
import { Button } from "../core/Button";
import { useNow } from "../core/useNow";
import { limitWords, planWords, stopWords } from "./accountWords";
import crew from "./Crewmates.module.css";
import page from "./SettingsPage.module.css";
import styles from "./SignIn.module.css";
import type { Account } from "./useAccount";

/** The one Claude account every group's crew works on: who is signed in, and the way in and out. */
export function SignIn({ account }: { account: Account }): ReactElement {
  const heading = useId();
  return (
    <section className={page.setting} aria-labelledby={heading}>
      <h2 id={heading}>The crew’s sign-in</h2>
      <p className={crew.hint}>The first mates and crewmates of all groups run on this Claude account.</p>
      <div className={crew.block}>{account.state ? <State account={account} state={account.state} /> : <Line words="Asking Claude Code who is signed in…" />}</div>
    </section>
  );
}

function State({ account: { act, look, open }, state }: { account: Account; state: AccountState }): ReactElement {
  /** The code this screen sent last, which a failed sign-in shows again. */
  const [sent, setSent] = useState("");
  const [asks, setAsks] = useState(false);
  const now = useNow();
  const { login, signingIn, signInAgain, limits, crewmates, problem } = state;

  const signIn = async (opens = false): Promise<void> => {
    setSent("");
    const link = (await act("signIn"))?.signingIn?.link;
    if (opens && link) open(link);
  };
  const failed = signingIn === null && problem !== null && sent !== "";
  if (signingIn || failed)
    return (
      <Steps
        link={signingIn?.link ?? undefined}
        sent={sent}
        refused={failed ? problem : undefined}
        isSigningIn={signingIn?.codeSent ?? false}
        onOpen={open}
        onCode={(code) => {
          setSent(code);
          void act("code", { code });
        }}
        onNewCode={() => void signIn(true)}
        onCancel={() => {
          setSent("");
          void act("cancel");
        }}
      />
    );

  const trouble = problem === null ? undefined : <p role="alert">{problem}</p>;
  const enter = (
    <Button look="primary" onPress={() => void signIn()}>
      Sign in
    </Button>
  );
  if (login.status === "unknown")
    return (
      <Line words={<b>Nobody can tell who is signed in</b>} below={trouble}>
        <Button onPress={look}>Try again</Button>
        {enter}
      </Line>
    );
  if (login.status === "signed-out")
    return (
      <Line words={<b className={styles.bad}>Not signed in</b>} below={trouble ?? "The crew waits until you sign in."}>
        {enter}
      </Line>
    );

  if (asks)
    return (
      <Line words={<b>Sign out?</b>} below={stopWords(crewmates)}>
        <Button onPress={() => setAsks(false)}>Cancel</Button>
        <Button
          look="stop"
          onPress={() => {
            setAsks(false);
            setSent("");
            void act("signOut");
          }}
        >
          Sign out
        </Button>
      </Line>
    );
  const signOut = (
    <Button
      onPress={() => {
        // How many are at work may be another number by now.
        look();
        setAsks(true);
      }}
    >
      Sign out
    </Button>
  );
  if (signInAgain)
    return (
      <Line words={<b className={styles.bad}>Sign in again</b>} below={trouble ?? `Claude no longer takes the sign-in${login.email === undefined ? "" : ` of ${login.email}`}. The crew waits until you sign in.`}>
        {signOut}
        {enter}
      </Line>
    );
  return (
    <Line
      words={login.email === undefined ? "Signed in" : <>Signed in as <b>{login.email}</b></>}
      below={
        <>
          {planWords(login)}
          {limitWords(limits, now).map(({ text, used }) => (
            <div key={text} className={used ? styles.bad : undefined}>
              {text}
            </div>
          ))}
          {trouble}
        </>
      }
    >
      {signOut}
    </Line>
  );
}

const Line = ({ words, below, children }: { words: ReactNode; below?: ReactNode; children?: ReactNode }): ReactElement => (
  <div className={styles.line}>
    <div>
      {words}
      {below !== undefined && <div className={styles.below}>{below}</div>}
    </div>
    {children !== undefined && <span className={styles.right}>{children}</span>}
  </div>
);

type StepsProps = {
  /** Undefined until Claude Code gave it. */
  link: string | undefined;
  /** The code this screen sent last, or none. */
  sent: string;
  /** The sign-in is over without a login: Claude Code's own words. */
  refused: string | undefined;
  isSigningIn: boolean;
  onOpen: (url: string) => void;
  onCode: (code: string) => void;
  onNewCode: () => void;
  onCancel: () => void;
};

/** The way in: Claude's page, then the code it ends with. */
function Steps({ link, sent, refused, isSigningIn, onOpen, onCode, onNewCode, onCancel }: StepsProps): ReactElement {
  const [code, setCode] = useState("");
  const alert = useId();
  const typed = code.trim();
  const isReady = typed !== "" && link !== undefined && !isSigningIn && refused === undefined;
  const send = () => {
    if (!isReady) return;
    setCode("");
    onCode(typed);
  };
  return (
    <>
      <div className={styles.step}>
        <i aria-hidden="true">1</i>
        <span>Sign in on Claude’s page. It ends with a code.</span>
        {refused !== undefined ? (
          <Button look="primary" onPress={onNewCode}>
            Get a new code
          </Button>
        ) : (
          <Button onPress={link === undefined || isSigningIn ? undefined : () => onOpen(link)}>Open the page</Button>
        )}
      </div>
      <div className={styles.step}>
        <i aria-hidden="true">2</i>
        <span>Paste the code here.</span>
        <Button look="ghost" onPress={onCancel}>
          Cancel
        </Button>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <input
            aria-label="The code"
            placeholder="Code"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={refused === undefined ? undefined : true}
            aria-describedby={refused === undefined ? undefined : alert}
            value={isSigningIn || refused !== undefined ? sent : code}
            readOnly={isSigningIn || refused !== undefined}
            onChange={(event) => setCode(event.target.value)}
          />
          <Button look="primary" onPress={isReady ? send : undefined}>
            {isSigningIn ? "Signing in…" : "Sign in"}
          </Button>
        </form>
        {refused !== undefined && (
          <p role="alert" id={alert}>
            Claude did not take this code. A code works once, for a few minutes.
            <small>Claude Code says: {refused}</small>
          </p>
        )}
      </div>
    </>
  );
}
