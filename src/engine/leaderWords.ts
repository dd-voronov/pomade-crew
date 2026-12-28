// The process and the engine are Infinitary's and call a group's leader "the first mate". Agents read it so; the Owner
// reads "Group Leader". This gives a text of theirs in the Owner's words. Capitals tell the workspace's First Mate
// apart, and a name in code has no space, so both stay.

export const inOwnersWords = (text: string): string => text.replace(/FIRST MATE/g, "GROUP LEADER").replace(/\b(?:first|First)[ -]mate(s?)\b/g, "Group Leader$1");
