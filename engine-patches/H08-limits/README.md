# H08 — An account shared by several cores

**What:** `HostCapabilities.account` (`src/core/accounts/hostAccount.ts`): the host hears each limit and each cut-off a session of this core was told of, and tells the core what another core heard, which is not told back. The core then raises no card that speaks of the account and of no work: the one to sign in again and the one to keep going on credits. `AccountVault.loginReplaced` ends what stood on a login once the host replaced it. With nothing given, the account is this core's alone, as in Infinitary.

**Why:** Crew runs a core for each group, each with a database of its own, on one account. Without this each core would learn of a used-up limit by running into it, and each would show the same card.

**Infinitary's files it changes:** in `src/core/`: `host.ts`, `services.ts`, `pi/accountVault.ts`. New: `src/core/accounts/hostAccount.ts`.

**Its test:** `src/core/accounts/hostAccount.test.ts`.
