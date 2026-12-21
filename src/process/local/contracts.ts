// Crew's stand-in for the types the ported files read from upstream
// `src/shared/personal/contracts.ts`. The values they type are ported where an agent reads them
// (`SQL_VIEWS` in ported `shared/sql.ts`), so a type here only needs to admit them.

export type SqlViewName = string;
