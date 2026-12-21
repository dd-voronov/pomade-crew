// Crew's stand-in for the `zod` package, which a ported list of words is declared with upstream
// (`z.enum([...])`). It keeps the words as data, as the enum's `options`, and validates nothing.

/** A fixed set of words, as `z.enum` holds them. */
export type ZodEnum<T extends readonly string[]> = { readonly options: T };

export const z = {
  enum<const T extends readonly string[]>(values: T): ZodEnum<T> {
    return { options: values };
  },
};

// Upstream reads an enum's word type as `z.infer<typeof schema>`, in zod's namespace.
export declare namespace z {
  type infer<S> = S extends ZodEnum<infer T> ? T[number] : never;
}
