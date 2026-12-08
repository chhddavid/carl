import { z } from "zod";

const none = z.object({});

/** Tool definitions as the provider receives them, for reservation estimates and size checks. */
export function toolsEstimate(
  descriptions: Readonly<Record<string, string>>,
  inputs: Readonly<Record<string, z.ZodType>>,
) {
  return JSON.stringify(
    Object.entries(descriptions).map(([name, description]) => {
      const input = Object.entries(inputs).find(([key]) => key === name)?.[1] ?? none;
      // The options the AI SDK uses when it converts a zod schema for a provider.
      const inputSchema = z.toJSONSchema(input, { target: "draft-7", io: "input" });
      return { name, description, inputSchema };
    }),
  );
}
