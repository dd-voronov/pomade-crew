// The picture reference type of upstream `src/shared/attachments.ts`, which upstream derives from a zod
// schema: the shape of the kit's own schema of what a choice carried.

import type { ChoiceCarriedRecord } from "pomade-kit/cards";

export type AttachmentRef = NonNullable<ChoiceCarriedRecord["pictures"]>[number];
