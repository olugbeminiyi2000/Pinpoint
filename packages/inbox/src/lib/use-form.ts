import { useState } from "react";
import type * as z from "zod/mini";

type Values = Record<string, string>;
export type FieldErrors<V> = Partial<Record<keyof V & string, string>>;

function errorsOf<V extends Values>(schema: z.ZodMiniType, values: V): FieldErrors<V> {
  const result = schema.safeParse(values);
  if (result.success) return {};
  const errors: FieldErrors<V> = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (typeof field === "string" && !(field in errors)) errors[field as keyof V & string] = sentence(issue.message);
  }
  return errors;
}

export function sentence(message: string): string {
  const text = message.charAt(0).toUpperCase() + message.slice(1);
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

export function useForm<S extends z.ZodMiniType, V extends Values>(schema: S, initial: V) {
  const [values, setValues] = useState<V>(initial);
  const [checked, setChecked] = useState<Partial<Record<keyof V, boolean>>>({});
  const all = errorsOf(schema, values);

  const field = (name: keyof V & string) => ({
    name,
    value: values[name] ?? "",
    error: checked[name] ? all[name] : undefined,
    onChange: (event: { target: { value: string } }) => setValues((v) => ({ ...v, [name]: event.target.value })),
    onBlur: () => setChecked((c) => ({ ...c, [name]: true })),
  });

  const submit = (): z.infer<S> | null => {
    setChecked(Object.fromEntries(Object.keys(values).map((k) => [k, true])) as Partial<Record<keyof V, boolean>>);
    const result = schema.safeParse(values);
    return result.success ? result.data : null;
  };

  const firstWrong = (): (keyof V & string) | undefined => (Object.keys(values) as (keyof V & string)[]).find((k) => all[k]);

  return { values, field, submit, firstWrong };
}
