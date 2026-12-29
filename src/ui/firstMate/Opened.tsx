// What the Owner opened in the middle, read whole: a request or a conversation, with what they do in it.

import type { HostClient } from "pomade-kit/sdk";
import { type Dispatch, type ReactElement, type SetStateAction, useState } from "react";

import type { FirstMateAnswer } from "../../firstMate/api";
import { dropDraft, makeDraft, sendDraft } from "./calls";
import { ConversationView, type DraftEdit, RequestView, Unread } from "./Middle";
import type { OpenGroup } from "./Side";
import { type Kind, numberOf } from "./standing";
import { useWhole } from "./useFirstMate";
import type { Outgoing } from "./useSends";
import type { Sure } from "./useStopsWork";

export type OpenedProps = {
  host: HostClient;
  kind: Kind;
  id: string;
  data: FirstMateAnswer;
  outgoing: readonly Outgoing[];
  /** What the Owner changed in drafts, by the draft's id. */
  drafts: Readonly<Record<string, DraftEdit>>;
  onDrafts: Dispatch<SetStateAction<Readonly<Record<string, DraftEdit>>>>;
  act: { sure: Sure | undefined; busy: boolean };
  onClose: () => void;
  onTrouble: (reason: string | undefined) => void;
  /** Something was done, and all is to be read again. */
  onChanged: () => void;
  onMention: (number: string) => void;
  onCallBack: (id: string) => void;
  onElsewhere: (id: string, groupId: string) => void;
  /** The conversation is a request after all. */
  onSwitch: (id: string) => void;
  onGroup: OpenGroup;
  /** The keyboard goes back to the field. */
  onBack: () => void;
};

export function Opened({ host, kind, id, data: { on, groups, requests, conversations }, outgoing, drafts, onDrafts, act, onClose, onTrouble, onChanged, onMention, onCallBack, onElsewhere, onSwitch, onGroup, onBack }: OpenedProps): ReactElement {
  const { whole, reload } = useWhole(host, kind, id);
  const [busy, setBusy] = useState(false);
  const sure = act.sure?.id === id ? act.sure : undefined;
  if (whole?.kind === "request" && whole.request !== "missing") {
    const { request } = whole;
    return (
      <RequestView
        request={request}
        groups={groups}
        fromTitle={conversations.find((each) => each.id === request.from?.id)?.title}
        sure={sure}
        busy={act.busy}
        onClose={onClose}
        onMention={() => onMention(numberOf("request", request))}
        onCallBack={() => onCallBack(id)}
        onElsewhere={on ? (groupId) => onElsewhere(id, groupId) : undefined}
        onGroup={onGroup}
      />
    );
  }
  if (whole?.kind !== "conversation" || whole.conversation === "missing") return <Unread kind={kind} missing={whole !== undefined} onClose={onClose} />;

  const { conversation } = whole;
  const draft = conversation.draft;
  const edit = (draft && drafts[draft.id]) ?? {};
  const change = (next: DraftEdit | undefined) => {
    if (!draft) return;
    onDrafts((all) => {
      const { [draft.id]: _gone, ...rest } = all;
      return next ? { ...rest, [draft.id]: next } : rest;
    });
  };
  const settled = () => {
    setBusy(false);
    reload();
    onChanged();
  };
  const run = async (ask: Promise<{ status: "done" } | { status: "refused"; reason: string }>, onDone?: () => void) => {
    setBusy(true);
    onTrouble(undefined);
    const answer = await ask;
    if (answer.status === "refused") onTrouble(answer.reason);
    else onDone?.();
    settled();
  };
  return (
    <ConversationView
      conversation={conversation}
      outgoing={outgoing}
      groups={groups}
      requests={requests}
      busy={busy || act.busy}
      off={!on}
      onClose={onClose}
      onSwitch={() => onSwitch(id)}
      onDraft={() => void run(makeDraft(host, id))}
      draft={{
        edit,
        busy: busy || !on,
        onChange: change,
        onDrop: () =>
          void run(dropDraft(host, id), () => {
            change(undefined);
            onBack();
          }),
        onSend: (text, groupId) => {
          if (!draft) return;
          const files = edit.left && (draft.files ?? []).filter((file) => !edit.left?.includes(file.id)).map((file) => file.id);
          setBusy(true);
          void sendDraft(host, { conversation: id, draft: draft.id, text: text.trim(), groupId, ...(files ? { files } : {}) }).then((answer) => {
            if (answer.status === "done") {
              change(undefined);
              onBack();
            } else change({ ...edit, refusal: answer.status === "missing" ? "This group is gone. Choose another one." : answer.reason });
            settled();
          });
        },
      }}
    />
  );
}
