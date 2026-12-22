// A group's session asked for over the socket. The kit's fake host puts every socket call that names no project in the
// Workspace project, a call with `groupId` too, and then refuses it for naming both. Pomade does not, so such a call
// is made here from a frame in a tab, which gets no project put in.

import { CHANNEL } from "pomade-kit/protocol";
import type { FakeHost } from "pomade-kit/fake-host";
import { connect } from "pomade-kit/sdk";

type Call = { type?: string; id?: unknown; method?: string; params?: { groupId?: unknown } };

export function withGroupSessions(fake: FakeHost): FakeHost {
  const attach = fake.attach.bind(fake);
  fake.attach = (post, open) => {
    const frame = attach(post, open);
    if (open?.surface !== "backend") return frame;
    const receive = frame.receive.bind(frame);
    const inTab = async ({ id, method, params }: Call): Promise<void> => {
      const asking = await connect({ transport: fake.createTransport({ surface: "tab" }) });
      if (asking.status !== "connected") throw new Error(asking.status);
      const { agentTabs } = asking.host;
      const answer = (rest: object): void => post({ channel: CHANNEL, type: "result", id, ...rest } as Parameters<typeof post>[0]);
      try {
        answer({ ok: true, value: method === "agentTabs.launch" ? await agentTabs.launch(params as never) : await agentTabs.resume(params as never) });
      } catch (error) {
        const { code, message } = error as { code: string; message: string };
        answer({ ok: false, error: { code, message } });
      }
      asking.host.close();
    };
    return Object.assign(frame, {
      receive(data: unknown) {
        const call = data as Call;
        if (call.type === "call" && (call.method === "agentTabs.launch" || call.method === "agentTabs.resume") && call.params?.groupId !== undefined) void inTab(call);
        else receive(data);
      },
    });
  };
  return fake;
}
