// A text an agent was given, laid out as the document it is.

import { createContext, memo, type ReactElement, type ReactNode, useContext, useMemo } from "react";

import { type Block, blocksOf, directionsIn, spansOf } from "./documentBlocks";
import styles from "./DocumentText.module.css";

/** How the plain words of a text are drawn, for a page that finds something of its own in them. */
export const PlainWords = createContext<(words: string) => ReactNode>((words) => words);

const Plain = ({ words }: { words: string }): ReactElement => <>{useContext(PlainWords)(words)}</>;

const Words = ({ words }: { words: string }): ReactElement => (
  <>
    {spansOf(words).map((span, at) => {
      if (span.kind === "code") return <code key={at}>{span.text}</code>;
      if (span.kind === "strong")
        return (
          <strong key={at}>
            <Words words={span.text} />
          </strong>
        );
      if (span.kind === "soft") return <em key={at}>{span.text}</em>;
      if (span.kind === "link")
        return (
          <span key={at} className={styles.link} title={span.url}>
            <Words words={span.text} />
          </span>
        );
      return <Plain key={at} words={span.text} />;
    })}
  </>
);

function Drawn({ block }: { block: Block }): ReactElement {
  switch (block.kind) {
    case "heading":
      return (
        <div role="heading" aria-level={Math.min(6, block.level + 3)} className={styles.heading} data-level={Math.min(4, block.level)}>
          <Words words={block.words} />
        </div>
      );
    case "words":
      return (
        <p>
          <Words words={block.words} />
        </p>
      );
    case "quote":
      return (
        <blockquote>
          <Words words={block.words} />
        </blockquote>
      );
    case "code":
      return <pre>{block.text}</pre>;
    case "line":
      return <hr />;
    case "list":
      return (
        <ul>
          {block.items.map((item, at) => (
            <li key={at} style={{ marginLeft: `${Math.min(item.depth, 5) * 18}px` }}>
              <span className={styles.mark}>{item.mark}</span>
              <span className={styles.item}>
                <Words words={item.words} />
              </span>
            </li>
          ))}
        </ul>
      );
    case "table":
      return (
        <div className={styles.table} tabIndex={0} role="group" aria-label="Table">
          <table>
            <thead>
              <tr>
                {block.head.map((cell, at) => (
                  <th key={at}>
                    <Words words={cell} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, at) => (
                <tr key={at}>
                  {row.map((cell, column) => (
                    <td key={column}>
                      <Words words={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

/** `wrapped`: the ends of its lines are its editor's, not its writer's. */
export const DocumentText = memo(({ text, wrapped }: { text: string; wrapped: boolean }): ReactElement => {
  const blocks = useMemo(() => blocksOf(text, wrapped), [text, wrapped]);
  return (
    <div className={styles.document}>
      {blocks.map((block, at) => (
        <Drawn key={at} block={block} />
      ))}
    </div>
  );
});

export const DirectionsText = memo(({ text }: { text: string }): ReactElement => (
  <div className={styles.document}>
    {directionsIn(text).map((each, at) =>
      typeof each === "string" ? (
        each.trim() !== "" && <p key={at}>{each}</p>
      ) : (
        <div key={at} className={styles.direction}>
          <p>{each.text}</p>
          {each.about !== "" && <small>{each.about}</small>}
        </div>
      ),
    )}
  </div>
));
