# H144 — The host's own connection stays out of every child

**What:** `hostEnv` hands on none of the variables whose names begin with `POMADE_`. So no program the engine starts has them: an agent's Claude Code and each command in its shell, a job, a heavy run, git, a hook.

**Why:** Pomade starts Crew's backend with its socket, the app's id and the file of the app's key, and the engine runs in that process. A test a crewmate ran took these and reached the running Pomade as Crew. The backend's own process keeps them, since it connects again by them and finds `pomade-git` by `POMADE_HOME`.

**Infinitary's files it changes:** `src/core/hostEnv.ts`.

**Its test:** a case of `src/core/hostEnv.test.ts`.
