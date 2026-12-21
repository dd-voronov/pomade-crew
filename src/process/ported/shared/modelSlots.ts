import { z } from "../../local/zod.ts";

export const reasoningChoiceSchema = z.enum(["low", "medium", "high", "xhigh", "max"]);
