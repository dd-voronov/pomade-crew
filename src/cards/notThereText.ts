/** What an agent is told of the paths it wrote on a card, or under one, that no file has. The card stays as it is. */
export function notThereText(paths: readonly string[]): string {
  const [one] = paths;
  const which = paths.length === 1 ? `No file is at ${one}, so it is plain text there and no link.` : `No file is at any of these, so they are plain text there and no links: ${paths.join(", ")}.`;
  return `${which} If a file should be there, send it again with its path from the workspace's folder.`;
}
