# H47 — Nothing asked of the internet for the engine itself

**What:** a host with `asksNobody` gets no published starting levels, no news of releases and no reading of an account's allowance: those three readers' requests end before they leave. An allowance is then what the account's own sessions say of it.

**Why:** Crew ships the engine itself, and the choice of models is the Agents app's. An absent Keychain does not stop the reading of allowances: a login kept in a file of the account's folder would be sent all the same. Everything else Crew leaves out has a switch of Infinitary's own: a capability the host doesn't give, or a key of the managed policy (`H50-crew-host`).

**Infinitary's files it changes:** `src/core/host.ts`, `src/core/accounts/ownAccounts.ts`, `src/core/homeAccountStartup.ts`, `src/core/quota/homeQuota.ts`, `src/core/services.ts`, `src/core/update/homeUpdateChecker.ts`.

**Its test:** `src/core/asksNobody.test.ts`, and the round trip (`npm run engine:roundtrip`), which lists every connection tried.
